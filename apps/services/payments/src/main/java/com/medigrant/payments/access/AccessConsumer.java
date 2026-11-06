package com.medigrant.payments.access;

import com.medigrant.payments.auth.AccessStore;
import com.medigrant.payments.billing.SubscriptionStore;
import com.medigrant.payments.config.PaymentsProperties;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.sqs.SqsClient;
import software.amazon.awssdk.services.sqs.model.DeleteMessageRequest;
import software.amazon.awssdk.services.sqs.model.Message;
import software.amazon.awssdk.services.sqs.model.ReceiveMessageRequest;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

// Reads the access queue the API publishes to. A message is deleted only once it has been applied, so a failure leaves it to
// be tried again. A message that cannot be read is dropped, because it can never succeed.
@Component
public class AccessConsumer {

    private static final Logger log = LoggerFactory.getLogger(AccessConsumer.class);

    private final SqsClient sqs;
    private final AccessStore access;
    private final SubscriptionStore subscriptions;
    private final ObjectMapper mapper;
    private final String queueUrl;
    private volatile boolean running;

    public AccessConsumer(SqsClient sqs, AccessStore access, SubscriptionStore subscriptions, ObjectMapper mapper,
                          PaymentsProperties props) {
        this.sqs = sqs;
        this.access = access;
        this.subscriptions = subscriptions;
        this.mapper = mapper;
        this.queueUrl = props.sqs().accessQueueUrl();
    }

    // Starts the background reader, unless no access queue is configured.
    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        if (queueUrl == null || queueUrl.isBlank()) {
            log.warn("ACCESS_QUEUE_URL is not set. Revoked staff and suspended hospitals are not being applied here.");
            return;
        }
        running = true;
        Thread thread = new Thread(this::loop, "access-consumer");
        thread.setDaemon(true);
        thread.start();
    }

    // Tells the reader to stop when the service shuts down.
    public void stop() {
        running = false;
    }

    // Reads the access queue until the service stops, and handles each message it receives.
    private void loop() {
        log.info("Reading {}", queueUrl);
        while (running) {
            try {
                var response = sqs.receiveMessage(ReceiveMessageRequest.builder()
                        .queueUrl(queueUrl)
                        .maxNumberOfMessages(10)
                        .waitTimeSeconds(20)
                        .visibilityTimeout(60)
                        .build());
                for (Message message : response.messages()) {
                    handle(message);
                }
            } catch (RuntimeException e) {
                if (!running) return;
                log.error("Receive failed: {}", e.getMessage());
                sleep(5000);
            }
        }
    }

    // Applies one message. A message that cannot be read is logged and dropped, since retrying would not help.
    private void handle(Message message) {
        try {
            apply(message.body());
        } catch (IllegalArgumentException e) {
            log.error("Dropped an access message that cannot be read: {}", e.getMessage());
        } catch (RuntimeException e) {
            log.warn("Access message not applied yet, will retry: {}", e.getMessage());
            return;
        }
        sqs.deleteMessage(DeleteMessageRequest.builder().queueUrl(queueUrl).receiptHandle(message.receiptHandle()).build());
    }

    // Applies one message. Exposed for the tests.
    public void apply(String body) {
        JsonNode m;
        try {
            m = mapper.readTree(body);
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("not JSON");
        }
        String type = m.path("type").asText();
        Instant at = parseInstant(m.path("at").asText(null));
        switch (type) {
            case "access.revoke_staff" -> {
                String staffId = text(m, "staffId");
                access.revokeSessionsBefore(staffId, at, text(m, "id"));
            }
            case "access.hospital_registered" -> {
                String hospitalId = text(m, "hospitalId");
                subscriptions.registerHospital(hospitalId, text(m, "adminEmail"));
            }
            case "access.hospital_status" -> {
                String hospitalId = text(m, "hospitalId");
                access.setHospitalStatus(hospitalId, text(m, "status"), at);
            }
            default -> throw new IllegalArgumentException("unknown type " + type);
        }
    }

    // Reads a required text field from a message, and rejects the message if it is missing.
    private static String text(JsonNode m, String field) {
        String value = m.path(field).asText(null);
        if (value == null || value.isBlank()) throw new IllegalArgumentException("missing " + field);
        return value;
    }

    // Reads the message's time, and rejects the message if it is missing or not valid.
    private static Instant parseInstant(String value) {
        if (value == null) throw new IllegalArgumentException("missing at");
        try {
            return Instant.parse(value);
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("bad at");
        }
    }

    // Waits between reads, and keeps the thread's interrupted flag if the wait is interrupted.
    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
