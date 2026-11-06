package com.medigrant.payments.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.medigrant.payments.support.FakeStripe;
import com.medigrant.payments.support.FakeStripeConfig;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

// The webhook, the internal API, and the lapsed-subscription check, run against the test database with Stripe faked.
// Each case mirrors one from the API's billing tests, so the rules are the same after the split.
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:postgresql://localhost:5432/medigrant_payments_test",
        "spring.datasource.username=medigrant_payments",
        "spring.datasource.password=medigrant_payments_dev",
        "payments.stripe.secret-key=sk_test_unused",
        "payments.stripe.webhook-secret=" + FakeStripe.WEBHOOK_SECRET,
        "payments.stripe.pro-price-id=price_test",
        "payments.ops-alert-email=ops@example.test",
        "payments.sqs.notifications-queue-url=http://localhost:9324/000000000000/medigrant-notifications",
        "payments.sqs.billing-queue-url=http://localhost:9324/000000000000/medigrant-billing",
        // Keep the background jobs out of the way: the tests run them by calling them directly.
        "payments.outbox-poll-ms=3600000",
        "payments.expiry.initial-delay-ms=3600000",
        "payments.expiry.interval-ms=3600000",
})
@AutoConfigureMockMvc
@Import(FakeStripeConfig.class)
class BillingFlowsTest {

    private static final String INTERNAL = "internal-test-key";

    @Autowired
    private MockMvc mvc;
    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private FakeStripe stripe;
    @Autowired
    private ObjectMapper mapper;
    @Autowired
    private SubscriptionStore subscriptions;
    @Autowired
    private SubscriptionExpiryJob expiry;
    @Autowired
    private BillingOperations operations;

    // Empties the tables and the fake Stripe before each test.
    @BeforeEach
    void clean() {
        jdbc.sql("TRUNCATE outbox, webhook_events, payment_history, payments, subscription_history, subscriptions RESTART IDENTITY CASCADE")
                .update();
        stripe.reset();
    }

    // A completed checkout makes the hospital Pro, and queues the change for the API.
    @Test
    void checkoutActivatesProAndQueuesTheCopyForTheApi() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));

        postEvent(checkoutCompleted("evt_checkout_1", "h1", "sub_1", "cus_1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.result").value("applied"));

        assertThat(one("SELECT plan || '|' || status || '|' || stripe_subscription_id FROM subscriptions WHERE hospital_id = 'h1'"))
                .isEqualTo("pro|active|sub_1");
        var message = billingMessages().get(0);
        assertThat(message.path("type").asText()).isEqualTo("subscription.updated");
        assertThat(message.path("activate").asBoolean()).isTrue();
        assertThat(message.path("hospitalId").asText()).isEqualTo("h1");
    }

    // The same event delivered twice only takes effect once.
    @Test
    void aRedeliveredEventDoesNothingTheSecondTime() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        String event = checkoutCompleted("evt_dup", "h1", "sub_1", "cus_1");

        postEvent(event).andExpect(jsonPath("$.result").value("applied"));
        int before = billingMessages().size();
        postEvent(event).andExpect(jsonPath("$.result").value("duplicate"));

        assertThat(billingMessages()).hasSize(before);
    }

    // A subscription that goes past due is marked, and the change is queued.
    @Test
    void aPastDueSubscriptionIsMarkedAndTheChangeIsQueued() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        postEvent(checkoutCompleted("evt_c", "h1", "sub_1", "cus_1")).andExpect(status().isOk());

        postEvent(subscriptionEvent("evt_u", "customer.subscription.updated", "sub_1", "past_due", false, 2000000000L))
                .andExpect(jsonPath("$.result").value("applied"));

        assertThat(one("SELECT status FROM subscriptions WHERE hospital_id = 'h1'")).isEqualTo("past_due");
        assertThat(billingMessages()).hasSize(2);
    }

    // A deleted subscription falls back to Free, and removes the saved cards.
    @Test
    void deletedSubscriptionFallsBackToFreeAndRemovesTheCards() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        postEvent(checkoutCompleted("evt_c", "h1", "sub_1", "cus_1")).andExpect(status().isOk());

        postEvent(subscriptionEvent("evt_d", "customer.subscription.deleted", "sub_1", "canceled", false, 2000000000L))
                .andExpect(jsonPath("$.result").value("applied"));

        assertThat(one("SELECT plan || '|' || status FROM subscriptions WHERE hospital_id = 'h1'")).isEqualTo("free|canceled");
        assertThat(stripe.detachedCustomers).containsExactly("cus_1");
    }

    // A second live subscription is held for review, and alerts operations.
    @Test
    void aSecondLiveSubscriptionIsHeldForReviewAndAlertsOps() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        postEvent(checkoutCompleted("evt_c1", "h1", "sub_1", "cus_1")).andExpect(status().isOk());
        stripe.subscriptions.put("sub_2", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));

        postEvent(checkoutCompleted("evt_c2", "h1", "sub_2", "cus_2"))
                .andExpect(jsonPath("$.result").value("review"));

        assertThat(one("SELECT stripe_subscription_id FROM subscriptions WHERE hospital_id = 'h1'")).isEqualTo("sub_1");
        assertThat(one("SELECT status FROM webhook_events WHERE stripe_event_id = 'evt_c2'")).isEqualTo("review");
        assertThat(notificationMessages()).anySatisfy(m -> {
            assertThat(m.path("type").asText()).isEqualTo("webhook_alert");
            assertThat(m.path("to").asText()).isEqualTo("ops@example.test");
        });
    }

    // A paid invoice is recorded, and a later refund updates it.
    @Test
    void paidInvoiceIsRecordedAndALaterRefundUpdatesIt() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        postEvent(checkoutCompleted("evt_c", "h1", "sub_1", "cus_1")).andExpect(status().isOk());

        postEvent(invoiceEvent("evt_paid", "invoice.paid", "in_1", "sub_1", 2900, 2900))
                .andExpect(jsonPath("$.result").value("applied"));
        assertThat(one("SELECT status || '|' || amount_cents FROM payments WHERE stripe_invoice_id = 'in_1'")).isEqualTo("paid|2900");

        postEvent(chargeRefunded("evt_refund", "ch_1", "in_1")).andExpect(jsonPath("$.result").value("applied"));
        assertThat(one("SELECT status FROM payments WHERE stripe_invoice_id = 'in_1'")).isEqualTo("refunded");
    }

    // A failed payment is recorded without sending an alert.
    @Test
    void aFailedPaymentIsRecordedWithoutAnAlert() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        postEvent(checkoutCompleted("evt_c", "h1", "sub_1", "cus_1")).andExpect(status().isOk());
        int alerts = notificationMessages().size();

        postEvent(invoiceEvent("evt_failed", "invoice.payment_failed", "in_2", "sub_1", 0, 2900))
                .andExpect(jsonPath("$.result").value("applied"));

        assertThat(one("SELECT status || '|' || amount_cents FROM payments WHERE stripe_invoice_id = 'in_2'")).isEqualTo("failed|2900");
        assertThat(notificationMessages()).hasSize(alerts);
    }

    // An invoice for an unknown subscription fails, so Stripe sends it again.
    @Test
    void anInvoiceForAnUnknownSubscriptionFailsSoStripeSendsItAgain() throws Exception {
        // Any non-2xx answer makes Stripe send the event again, so a 502 is enough to get the retry.
        postEvent(invoiceEvent("evt_unknown", "invoice.paid", "in_9", "sub_missing", 100, 100))
                .andExpect(status().isBadGateway());

        assertThat(one("SELECT status || '|' || attempts FROM webhook_events WHERE stripe_event_id = 'evt_unknown'"))
                .isEqualTo("failed|1");
        assertThat(notificationMessages()).anySatisfy(m -> assertThat(m.path("data").path("status").asText()).isEqualTo("failed"));
    }

    // An event with a bad signature is rejected.
    @Test
    void aBadSignatureIsRejected() throws Exception {
        String event = checkoutCompleted("evt_forged", "h1", "sub_1", "cus_1");
        mvc.perform(post("/api/billing/webhook").contentType("application/json").content(event)
                        .header("Stripe-Signature", "t=1,v1=00"))
                .andExpect(status().isBadRequest());
    }

    // An event type the service does not handle is ignored.
    @Test
    void anEventTypeWeDoNotHandleIsIgnored() throws Exception {
        postEvent(event("evt_other", "customer.created", "{\"id\":\"cus_x\"}"))
                .andExpect(jsonPath("$.result").value("ignored"));
    }

    // Cancel and resume call Stripe, and record who asked.
    @Test
    void cancelAndResumeRecordTheStaffMemberWhoAskedAndCallStripe() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        postEvent(checkoutCompleted("evt_c", "h1", "sub_1", "cus_1")).andExpect(status().isOk());

        assertThat(operations.requestCancel("h1", "user-42")).isTrue();
        assertThat(stripe.cancelUpdates).containsExactly("sub_1=true");
        assertThat(one("SELECT cancel_at_period_end || '|' || updated_by FROM subscriptions WHERE hospital_id = 'h1'"))
                .isEqualTo("true|staff:user-42");

        assertThat(operations.requestResume("h1", "user-42")).isFalse();
        assertThat(stripe.cancelUpdates).containsExactly("sub_1=true", "sub_1=false");
    }

    // A lapsed subscription is corrected to what Stripe says.
    @Test
    void aLapsedSubscriptionIsCorrectedToWhatStripeSays() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        postEvent(checkoutCompleted("evt_c", "h1", "sub_1", "cus_1")).andExpect(status().isOk());
        jdbc.sql("UPDATE subscriptions SET cancel_at_period_end = true, current_period_end = now() - interval '3 days' WHERE hospital_id = 'h1'")
                .update();
        stripe.subscriptions.put("sub_1", json("{\"status\":\"canceled\",\"cancel_at_period_end\":true}"));

        assertThat(expiry.reconcile(Instant.now())).isEqualTo(1);
        assertThat(one("SELECT plan || '|' || status || '|' || updated_by FROM subscriptions WHERE hospital_id = 'h1'"))
                .isEqualTo("free|canceled|system:expiry-check");
    }

    // The history table holds every change.
    @Test
    void theHistoryHoldsEveryChange() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        postEvent(checkoutCompleted("evt_c", "h1", "sub_1", "cus_1")).andExpect(status().isOk());
        postEvent(subscriptionEvent("evt_u", "customer.subscription.updated", "sub_1", "past_due", false, 2000000000L));

        assertThat(one("SELECT COUNT(*)::text FROM subscription_history WHERE hospital_id = 'h1'")).isEqualTo("2");
    }

    // The stored version goes up with each change.
    @Test
    void theStoredVersionGoesUpWithEachChange() throws Exception {
        subscriptions.ensureExists("h1");
        stripe.subscriptions.put("sub_1", json("{\"status\":\"active\",\"current_period_end\":2000000000}"));
        postEvent(checkoutCompleted("evt_c", "h1", "sub_1", "cus_1")).andExpect(status().isOk());

        // Created at version 1, then the checkout is the second change.
        assertThat(one("SELECT version::text FROM subscriptions WHERE hospital_id = 'h1'")).isEqualTo("2");
    }

    // ---- helpers ----

    // Stripe sends these two events within the same second. Whichever is handled first, the hospital must end on Pro.
    @Test
    void checkoutAndInvoiceArrivingTogetherLeaveTheHospitalOnPro() throws Exception {
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < 40; i++) {
                String hospital = "race" + i;
                String subscription = "sub_race" + i;
                subscriptions.ensureExists(hospital);
                stripe.subscriptions.put(subscription, json("""
                        {"status":"active","current_period_end":2000000000,"customer":"cus_%s","metadata":{"hospitalId":"%s"}}"""
                        .formatted(hospital, hospital)));
                String checkout = checkoutCompleted("evt_c" + i, hospital, subscription, "cus_" + hospital);
                String invoice = invoiceEvent("evt_i" + i, "invoice.paid", "in_" + i, subscription, 3400, 3400);

                var start = new java.util.concurrent.CountDownLatch(1);
                var first = pool.submit(() -> {
                    start.await();
                    return postEvent(checkout).andReturn().getResponse().getStatus();
                });
                var second = pool.submit(() -> {
                    start.await();
                    return postEvent(invoice).andReturn().getResponse().getStatus();
                });
                start.countDown();
                assertThat(first.get()).isEqualTo(200);
                assertThat(second.get()).isEqualTo(200);

                assertThat(one("SELECT plan || ':' || (current_period_end IS NOT NULL)::text FROM subscriptions"
                        + " WHERE hospital_id = '" + hospital + "'")).isEqualTo("pro:true");
            }
        } finally {
            pool.shutdownNow();
        }
    }

    // Posts a signed event to the webhook route.
    private ResultActions postEvent(String event) throws Exception {
        return mvc.perform(post("/api/billing/webhook").contentType("application/json").content(event)
                .header("Stripe-Signature", sign(event)));
    }

    // Builds a checkout.session.completed event.
    private String checkoutCompleted(String eventId, String hospitalId, String subscriptionId, String customerId) {
        return event(eventId, "checkout.session.completed", """
                {"client_reference_id":"%s","metadata":{"hospitalId":"%s"},"subscription":"%s","customer":"%s"}"""
                .formatted(hospitalId, hospitalId, subscriptionId, customerId));
    }

    private String subscriptionEvent(String eventId, String type, String subscriptionId, String status,
                                     boolean cancelAtPeriodEnd, long periodEnd) {
        return event(eventId, type, """
                {"id":"%s","status":"%s","cancel_at_period_end":%s,"current_period_end":%d,"customer":"cus_1"}"""
                .formatted(subscriptionId, status, cancelAtPeriodEnd, periodEnd));
    }

    // Builds an invoice event.
    private String invoiceEvent(String eventId, String type, String invoiceId, String subscriptionId, long paid, long due) {
        return event(eventId, type, """
                {"id":"%s","subscription":"%s","amount_paid":%d,"amount_due":%d,"currency":"aud","payment_intent":"pi_%s",
                 "status_transitions":{"paid_at":1900000000}}"""
                .formatted(invoiceId, subscriptionId, paid, due, invoiceId));
    }

    // Builds a charge.refunded event.
    private String chargeRefunded(String eventId, String chargeId, String invoiceId) {
        return event(eventId, "charge.refunded", "{\"id\":\"%s\",\"invoice\":\"%s\"}".formatted(chargeId, invoiceId));
    }

    // Wraps an object in Stripe's event format.
    private static String event(String id, String type, String object) {
        return "{\"id\":\"%s\",\"type\":\"%s\",\"data\":{\"object\":%s}}".formatted(id, type, object);
    }

    // Stripe's signature: HMAC-SHA256 over "timestamp.payload", with the webhook secret as the key.
    private static String sign(String payload) {
        try {
            long timestamp = Instant.now().getEpochSecond();
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(FakeStripe.WEBHOOK_SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] digest = mac.doFinal((timestamp + "." + payload).getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (byte b : digest) hex.append(String.format("%02x", b));
            return "t=" + timestamp + ",v1=" + hex;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    // Parses JSON text.
    private tools.jackson.databind.JsonNode json(String text) {
        return mapper.readTree(text);
    }

    // Runs a query that returns one text value.
    private String one(String sql) {
        return jdbc.sql(sql).query(String.class).single();
    }

    // The messages queued for the API's billing queue.
    private java.util.List<tools.jackson.databind.JsonNode> billingMessages() {
        return messages("billing");
    }

    // The messages queued for the notifications queue.
    private java.util.List<tools.jackson.databind.JsonNode> notificationMessages() {
        return messages("notifications");
    }

    // The outbox messages for one destination, oldest first.
    private java.util.List<tools.jackson.databind.JsonNode> messages(String destination) {
        return jdbc.sql("SELECT body::text FROM outbox WHERE destination = :d ORDER BY created_at")
                .param("d", destination)
                .query(String.class)
                .list()
                .stream()
                .map(mapper::readTree)
                .toList();
    }
}
