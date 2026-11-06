package com.medigrant.payments.webhook;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.medigrant.payments.billing.BillingEventProcessor;
import com.medigrant.payments.billing.DuplicateSubscriptionException;
import com.medigrant.payments.billing.WebhookEventStore;
import com.medigrant.payments.config.PaymentsProperties;
import com.medigrant.payments.outbox.Outbox;
import com.medigrant.payments.stripe.StripeGateway;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.net.Webhook;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

// Receives a Stripe webhook. The signature is checked first. Each step (claim, apply, record the outcome) commits on its
// own, so a failed change never leaves a half-recorded event behind. A failure is thrown back, so Stripe sends the event
// again.
@Service
public class StripeWebhookService {

    private static final Logger log = LoggerFactory.getLogger(StripeWebhookService.class);

    private final StripeGateway stripe;
    private final WebhookEventStore events;
    private final BillingEventProcessor processor;
    private final Outbox outbox;
    private final TransactionTemplate tx;
    private final ObjectMapper mapper;
    private final PaymentsProperties props;

    public StripeWebhookService(StripeGateway stripe, WebhookEventStore events, BillingEventProcessor processor,
                                Outbox outbox, TransactionTemplate tx, ObjectMapper mapper, PaymentsProperties props) {
        this.stripe = stripe;
        this.events = events;
        this.processor = processor;
        this.outbox = outbox;
        this.tx = tx;
        this.mapper = mapper;
        this.props = props;
    }

    // Returns the outcome: applied, ignored, duplicate, or review. Throws InvalidSignatureException for a bad signature,
    // and any other RuntimeException when the event should be sent again.
    public String receive(String payload, String signature) {
        String secret = stripe.webhookSecret();
        try {
            Webhook.constructEvent(payload, signature, secret);
        } catch (SignatureVerificationException e) {
            throw new InvalidSignatureException();
        }

        JsonNode event = read(payload);
        String eventId = event.path("id").asText();
        String type = event.path("type").asText();

        String claimed = tx.execute(s -> events.claim(eventId, type, payload));
        if ("duplicate".equals(claimed)) return "duplicate";
        return apply(event, eventId, type);
    }

    // Runs a stored event again from its payload, for when the cause has been fixed. Returns the event's record afterwards.
    // A failure is recorded on the event and does not throw, so the owner sees it on the events page.
    public Map<String, Object> retry(String eventId) {
        var stored = events.find(eventId).orElseThrow(() ->
                new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.NOT_FOUND, "Webhook event not found"));
        String payload = (String) stored.get("payload");
        JsonNode event = read(payload);
        String eventId2 = event.path("id").asText();
        String type = event.path("type").asText();
        String claimed = tx.execute(s -> events.claim(eventId2, type, payload));
        if (!"duplicate".equals(claimed)) {
            try {
                apply(event, eventId2, type);
            } catch (RuntimeException ignored) {
                // Recorded as a failure on the event.
            }
        }
        return events.find(eventId2).orElseThrow();
    }

    // Applies a verified event and records what happened. Returns the outcome. A failure is recorded, then thrown, so that
    // Stripe sends the event again.
    private String apply(JsonNode event, String eventId, String type) {
        String result;
        try {
            result = tx.execute(s -> processor.apply(event));
        } catch (DuplicateSubscriptionException e) {
            // A person decides this one, so Stripe is told it was received. Sending it again would not change the answer.
            tx.executeWithoutResult(s -> {
                events.markOutcome(eventId, "review", e.getMessage());
                queueAlert(eventId, type, "review", e.getMessage());
            });
            return "review";
        } catch (RuntimeException e) {
            log.error("Stripe event {} ({}) failed: {}", eventId, type, e.getMessage());
            tx.executeWithoutResult(s -> {
                int count = events.markFailed(eventId, e.getMessage());
                // Stripe retries a failed event many times. Only the first failure queues an alert.
                if (count == 1) queueAlert(eventId, type, "failed", e.getMessage());
            });
            throw e;
        }

        try {
            tx.executeWithoutResult(s -> events.markOutcome(eventId, result, null));
        } catch (RuntimeException e) {
            // The change is already saved. Stripe may send the event again, and that is safe.
            log.error("Could not record the outcome of {}: {}", eventId, e.getMessage());
        }
        return result;
    }

    // The owner resolves an event that needs no more action. It leaves the attention list but stays on record.
    public void resolve(String eventId, String resolvedBy) {
        events.find(eventId).orElseThrow(() ->
                new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.NOT_FOUND, "Webhook event not found"));
        tx.executeWithoutResult(s -> events.resolve(eventId, resolvedBy));
    }

    // The events the owner's page should show.
    public java.util.List<Map<String, Object>> needingAttention() {
        return events.needingAttention();
    }

    // Queues an email to the operator, if OPS_ALERT_EMAIL is set. Runs inside the caller's transaction.
    private void queueAlert(String eventId, String eventType, String status, String error) {
        String to = props.opsAlertEmail();
        if (to == null || to.isBlank()) return;
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("eventId", eventId);
        data.put("eventType", eventType);
        data.put("status", status);
        data.put("error", error == null ? "" : error);
        data.put("dashboardUrl", props.appPublicUrl() + "/platform/webhooks");
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("type", "webhook_alert");
        message.put("to", to);
        message.put("data", data);
        outbox.enqueue(Outbox.Destination.NOTIFICATIONS, message);
    }

    // Parses the webhook body as JSON.
    private JsonNode read(String payload) {
        try {
            return mapper.readTree(payload);
        } catch (Exception e) {
            throw new InvalidSignatureException();
        }
    }

    // Thrown when a webhook's signature does not match.
    public static class InvalidSignatureException extends RuntimeException {
        // Creates the exception with a fixed message.
        public InvalidSignatureException() {
            super("Invalid Stripe signature");
        }
    }
}
