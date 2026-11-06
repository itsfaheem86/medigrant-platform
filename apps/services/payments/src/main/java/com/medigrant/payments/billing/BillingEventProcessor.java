package com.medigrant.payments.billing;

import tools.jackson.databind.JsonNode;
import com.medigrant.payments.bookings.BookingPaymentService;
import com.medigrant.payments.outbox.Outbox;
import com.medigrant.payments.stripe.StripeGateway;
import com.medigrant.payments.stripe.StripeJson;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import org.springframework.stereotype.Component;

// Applies one verified Stripe event. Call it inside a transaction: every row it writes, and every message it queues,
// commits or rolls back together. Handlers are safe to run twice. Returns "applied" or "ignored".
//
// Port of the API's apply-stripe-event.ts, with the same rules. Throwing means Stripe should send the event again.
@Component
public class BillingEventProcessor {

    static final String UPDATED_BY = "stripe:webhook";

    private final SubscriptionStore subscriptions;
    private final PaymentStore payments;
    private final Outbox outbox;
    private final StripeGateway stripe;
    private final BookingPaymentService bookingPayments;

    public BillingEventProcessor(SubscriptionStore subscriptions, PaymentStore payments, Outbox outbox, StripeGateway stripe,
                                 BookingPaymentService bookingPayments) {
        this.subscriptions = subscriptions;
        this.payments = payments;
        this.outbox = outbox;
        this.stripe = stripe;
        this.bookingPayments = bookingPayments;
    }

    // Applies one Stripe event by its type, and returns the outcome, such as "ignored" for a type this service skips.
    public String apply(JsonNode event) {
        String eventId = event.path("id").asText();
        String type = event.path("type").asText();
        JsonNode object = event.path("data").path("object");

        // Booking checkouts carry kind=booking. Everything else here is about the hospital's subscription.
        boolean booking = "booking".equals(object.path("metadata").path("kind").asText());
        return switch (type) {
            case "checkout.session.completed" ->
                    booking ? bookingPayments.checkoutCompleted(object, eventId) : checkoutCompleted(object, eventId);
            case "checkout.session.async_payment_succeeded" ->
                    booking ? bookingPayments.checkoutCompleted(object, eventId) : "ignored";
            case "checkout.session.expired" -> booking ? bookingPayments.checkoutExpired(object) : "ignored";
            case "customer.subscription.updated", "customer.subscription.deleted" -> subscriptionChanged(type, object, eventId);
            case "invoice.paid", "invoice.payment_failed" -> invoiceSettled(type, object, eventId);
            case "charge.refunded" -> StripeJson.invoiceOfCharge(object) == null
                    ? bookingPayments.chargeRefunded(object, eventId)
                    : chargeRefunded(object, eventId);
            case "account.updated" -> bookingPayments.accountUpdated(object);
            default -> "ignored";
        };
    }

    // A Pro checkout finished. Finds the hospital from the session. Without a hospital, the event is ignored.
    private String checkoutCompleted(JsonNode session, String eventId) {
        String hospitalId = firstPresent(session.path("metadata").path("hospitalId").asText(null),
                session.path("client_reference_id").asText(null));
        if (hospitalId == null) return "ignored";

        var row = subscriptions.findByHospitalForUpdate(hospitalId).orElse(null);
        if (row == null) return "ignored";

        String stripeSubscriptionId = StripeJson.idOf(session.get("subscription"));
        if (stripeSubscriptionId != null) assertCanLink(row, stripeSubscriptionId);

        row.setPlan("pro");
        row.setStatus("active");
        String customer = StripeJson.idOf(session.get("customer"));
        if (customer != null) row.setStripeCustomerId(customer);
        if (stripeSubscriptionId != null) row.setStripeSubscriptionId(stripeSubscriptionId);
        // The checkout event has no period end, so ask Stripe for it.
        if (stripeSubscriptionId != null) {
            row.setCurrentPeriodEnd(StripeJson.periodEndOf(stripe.retrieveSubscription(stripeSubscriptionId)));
        }
        save(row, eventId, true);
        return "applied";
    }

    // A subscription changed or ended. Updates the matching hospital's row. Without a match, the event is ignored.
    private String subscriptionChanged(String type, JsonNode sub, String eventId) {
        var existing = findOrLink(sub.path("id").asText(), eventId);
        if (existing.isEmpty()) return "ignored";
        var row = existing.get();

        if (type.equals("customer.subscription.deleted")) {
            // Cancelled Pro falls back to Free. The hospital stays active.
            row.setPlan("free");
            row.setStatus("canceled");
            row.setCancelAtPeriodEnd(false);
            save(row, eventId, false);
            String customer = StripeJson.idOf(sub.get("customer"));
            if (customer == null) customer = row.stripeCustomerId();
            if (customer != null) stripe.detachCardsIfNoLiveSubscription(customer);
            return "applied";
        }

        // Skip the write when nothing changed, so the history only holds real changes.
        String status = StripeJson.mapSubscriptionStatus(sub.path("status").asText(null));
        boolean cancelAtPeriodEnd = sub.path("cancel_at_period_end").asBoolean(false);
        Instant periodEnd = StripeJson.periodEndOf(sub);
        boolean changed = !status.equals(row.status())
                || cancelAtPeriodEnd != row.cancelAtPeriodEnd()
                || !Objects.equals(periodEnd, row.currentPeriodEnd());
        if (changed) {
            row.setStatus(status);
            row.setCancelAtPeriodEnd(cancelAtPeriodEnd);
            row.setCurrentPeriodEnd(periodEnd);
            save(row, eventId, false);
        }
        return "applied";
    }

    // An invoice was paid or failed. Invoices with no subscription are ignored.
    private String invoiceSettled(String type, JsonNode invoice, String eventId) {
        String stripeSubscriptionId = StripeJson.subscriptionOfInvoice(invoice);
        // One-off invoices have no subscription, so there is nothing to link them to.
        if (stripeSubscriptionId == null) return "ignored";

        var subscription = findOrLink(stripeSubscriptionId, eventId).orElseThrow(() ->
                new IllegalStateException("No subscription " + stripeSubscriptionId + " for invoice "
                        + invoice.path("id").asText() + " yet"));

        boolean paid = type.equals("invoice.paid");
        Instant paidAt = null;
        if (paid) {
            JsonNode transitions = invoice.path("status_transitions").path("paid_at");
            paidAt = transitions.isNumber() ? Instant.ofEpochSecond(transitions.asLong()) : Instant.now();
        }
        long amount = paid ? invoice.path("amount_paid").asLong() : invoice.path("amount_due").asLong();
        var record = new PaymentStore.PaymentRecord(
                invoice.path("id").asText(),
                subscription.hospitalId(),
                paid ? "paid" : "failed",
                (int) amount,
                invoice.path("currency").asText(),
                paidAt,
                0);
        payments.upsert(record, StripeJson.paymentIntentOfInvoice(invoice), eventId, UPDATED_BY);
        return "applied";
    }

    // A charge was refunded. Charges with no invoice are ignored.
    private String chargeRefunded(JsonNode charge, String eventId) {
        String invoiceId = StripeJson.invoiceOfCharge(charge);
        if (invoiceId == null) return "ignored";

        // The payment may not be recorded yet, so Stripe sends the event again later.
        var payment = payments.find(invoiceId).orElseThrow(() ->
                new IllegalStateException("No payment for invoice " + invoiceId + " yet, refund " + charge.path("id").asText()));
        if (!payment.status().equals("refunded")) {
            payments.markRefunded(payment, eventId, UPDATED_BY);
        }
        return "applied";
    }

    // The subscription for a Stripe subscription id. If the checkout event has not been applied yet, asks Stripe which
    // hospital the subscription belongs to (we set that when we created it) and links it now.
    Optional<SubscriptionRecord> findOrLink(String stripeSubscriptionId, String eventId) {
        var linked = subscriptions.findByStripeSubscriptionForUpdate(stripeSubscriptionId);
        if (linked.isPresent()) return linked;

        JsonNode remote = stripe.retrieveSubscription(stripeSubscriptionId);
        String hospitalId = firstPresent(remote.path("metadata").path("hospitalId").asText(null));
        if (hospitalId == null) return Optional.empty();

        var row = subscriptions.findByHospitalForUpdate(hospitalId).orElse(null);
        if (row == null) return Optional.empty();
        // Another event may have linked it while this one waited for the lock. Nothing is left to save.
        if (stripeSubscriptionId.equals(row.stripeSubscriptionId())) return Optional.of(row);
        assertCanLink(row, stripeSubscriptionId);

        row.setStripeSubscriptionId(stripeSubscriptionId);
        String customer = StripeJson.idOf(remote.get("customer"));
        if (customer != null) row.setStripeCustomerId(customer);
        save(row, eventId, false);
        return Optional.of(row);
    }

    // A hospital already on a live subscription must not be linked to a second one. The event is held for a person to decide.
    static void assertCanLink(SubscriptionRecord row, String incomingSubscriptionId) {
        if (row.isLive() && row.stripeSubscriptionId() != null && !row.stripeSubscriptionId().equals(incomingSubscriptionId)) {
            throw new DuplicateSubscriptionException(row.hospitalId(), row.stripeSubscriptionId(), incomingSubscriptionId);
        }
    }

    // Saves a subscription change made by a Stripe event.
    private void save(SubscriptionRecord row, String eventId, boolean activate) {
        saveChange(row, eventId, UPDATED_BY, activate);
    }

    // Saves a subscription change and queues its copy for the API, in the caller's transaction. Used by the webhook
    // handlers and by the staff actions (cancel and resume), so both leave the same trail.
    public void saveChange(SubscriptionRecord row, String eventId, String updatedBy, boolean activate) {
        subscriptions.save(row, eventId, updatedBy);
        queueSubscription(row, eventId, activate);
    }

    // The API's read copy. activate tells it to move a pending hospital to active, when its checkout completes.
    private void queueSubscription(SubscriptionRecord row, String eventId, boolean activate) {
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("type", "subscription.updated");
        message.put("hospitalId", row.hospitalId());
        message.put("version", row.version());
        message.put("plan", row.plan());
        message.put("status", row.status());
        message.put("cancelAtPeriodEnd", row.cancelAtPeriodEnd());
        message.put("currentPeriodEnd", row.currentPeriodEnd() == null ? null : row.currentPeriodEnd().toString());
        message.put("stripeCustomerId", row.stripeCustomerId());
        message.put("stripeSubscriptionId", row.stripeSubscriptionId());
        message.put("activate", activate);
        message.put("eventId", eventId);
        message.put("updatedBy", UPDATED_BY);
        outbox.enqueue(Outbox.Destination.BILLING, message);
    }

    // The first value that is not empty, or null if none is.
    private static String firstPresent(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank() && !value.equals("null")) return value;
        }
        return null;
    }
}
