package com.medigrant.payments.bookings;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.medigrant.payments.billing.SubscriptionStore;
import com.medigrant.payments.support.FakeStripe;
import com.medigrant.payments.support.FakeStripeConfig;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

// Patients paying for bookings: the platform's fee per plan, card checkout through the hospital's own Stripe account,
// cash at the desk, the copies sent to the API, and the monthly invoice for fees on cash bookings.
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:postgresql://localhost:5432/medigrant_payments_test",
        "spring.datasource.username=medigrant_payments",
        "spring.datasource.password=medigrant_payments_dev",
        "payments.stripe.secret-key=sk_test_unused",
        "payments.stripe.webhook-secret=" + FakeStripe.WEBHOOK_SECRET,
        "payments.stripe.pro-price-id=price_test",
        "payments.jwt-secret=" + BookingPaymentsTest.SECRET,
        "payments.fees.free-bps=500",
        "payments.fees.free-fixed-cents=30",
        "payments.fees.pro-bps=200",
        "payments.fees.pro-fixed-cents=30",
        "payments.outbox-poll-ms=3600000",
        "payments.expiry.initial-delay-ms=3600000",
        "payments.expiry.interval-ms=3600000",
        "payments.fee-invoices.initial-delay-ms=3600000",
})
@AutoConfigureMockMvc
@Import(FakeStripeConfig.class)
class BookingPaymentsTest {

    static final String SECRET = "test-jwt-secret-for-booking-payments";

    @Autowired
    private MockMvc mvc;
    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private FakeStripe stripe;
    @Autowired
    private SubscriptionStore subscriptions;
    @Autowired
    private CashFeeInvoiceJob feeInvoices;
    @Autowired
    private ObjectMapper mapper;

    // Empties the tables and the fake Stripe before each test.
    @BeforeEach
    void clean() {
        jdbc.sql("TRUNCATE outbox, webhook_events, booking_payments, fee_invoices, connect_accounts, payment_history,"
                + " payments, subscription_history, subscriptions, staff_access, hospital_status RESTART IDENTITY CASCADE")
                .update();
        stripe.reset();
        stripe.resetBookings();
        subscriptions.ensureExists("h1");
        subscriptions.ensureExists("h2");
        jdbc.sql("UPDATE subscriptions SET admin_email = 'admin@h1.test' WHERE hospital_id = 'h1'").update();
    }

    // The fee is a percentage plus a fixed amount, and never more than the payment.
    @Test
    void theFeeIsAPercentagePlusAFixedAmountAndNeverMoreThanThePayment() {
        var free = new FeeSchedule.Rate("free", 500, 30);
        assertThat(FeeSchedule.feeFor(free, 5000)).isEqualTo(280);
        assertThat(FeeSchedule.feeFor(free, 20)).isEqualTo(20);
        var pro = new FeeSchedule.Rate("pro", 200, 30);
        assertThat(FeeSchedule.feeFor(pro, 5000)).isEqualTo(130);
    }

    // A hospital without card payments cannot open a checkout.
    @Test
    void aHospitalWithoutCardPaymentsCannotOpenACheckout() throws Exception {
        checkout(paymentToken("b1", "h1", 5000, true)).andExpect(status().isConflict());
        assertThat(stripe.checkouts).isEmpty();
    }

    // Onboarding creates the account once, and the card flag reaches the API.
    @Test
    void onboardingCreatesTheAccountOnceAndTheCardFlagReachesTheApi() throws Exception {
        mvc.perform(post("/api/payments/hospital/connect/onboard").cookie(session("s1", "hospital_admin", "h1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value("https://connect.test/acct_h1"));
        mvc.perform(post("/api/payments/hospital/connect/onboard").cookie(session("s1", "hospital_admin", "h1")))
                .andExpect(status().isOk());
        assertThat(one("SELECT COUNT(*)::text FROM connect_accounts")).isEqualTo("1");

        // Stripe finishes onboarding. The billing page asks again and sees it.
        stripe.accounts.put("acct_h1", mapper.readTree("{\"id\":\"acct_h1\",\"charges_enabled\":true,\"details_submitted\":true}"));
        mvc.perform(get("/api/payments/hospital/connect").cookie(session("s1", "hospital_admin", "h1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chargesEnabled").value(true))
                .andExpect(jsonPath("$.feeBps").value(500));
        JsonNode flag = billingMessages().getLast();
        assertThat(flag.path("type").asText()).isEqualTo("hospital.card_payments");
        assertThat(flag.path("enabled").asBoolean()).isTrue();
        assertThat(flag.path("version").asLong()).isEqualTo(2);
    }

    // Only an admin can connect the hospital's Stripe account.
    @Test
    void onlyAnAdminCanConnectTheHospitalsStripeAccount() throws Exception {
        mvc.perform(post("/api/payments/hospital/connect/onboard").cookie(session("s2", "front_desk", "h1")))
                .andExpect(status().isForbidden());
    }

    // A card checkout goes to the hospital's account with its plan's fee, and is reused.
    @Test
    void aCardCheckoutGoesToTheHospitalsAccountWithThePlansFeeAndIsReused() throws Exception {
        enableCards("h1");
        checkout(paymentToken("b1", "h1", 5000, true))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value("https://checkout.test/cs_b1_1"));
        var c = stripe.checkouts.getFirst();
        assertThat(c.connectedAccountId()).isEqualTo("acct_h1");
        assertThat(c.platformFeeCents()).isEqualTo(280);
        assertThat(c.amountCents()).isEqualTo(5000);

        // A second click opens the same page, not a second payment.
        checkout(paymentToken("b1", "h1", 5000, true)).andExpect(jsonPath("$.url").value("https://checkout.test/cs_b1_1"));
        assertThat(stripe.checkouts).hasSize(1);
    }

    // A Pro hospital pays the lower fee.
    @Test
    void aProHospitalPaysTheLowerFee() throws Exception {
        enableCards("h1");
        jdbc.sql("UPDATE subscriptions SET plan = 'pro', status = 'active' WHERE hospital_id = 'h1'").update();
        checkout(paymentToken("b1", "h1", 5000, true)).andExpect(status().isOk());
        assertThat(stripe.checkouts.getFirst().platformFeeCents()).isEqualTo(130);
    }

    // The webhook marks the booking paid once, and tells the API.
    @Test
    void theStripeWebhookMarksTheBookingPaidOnceAndTellsTheApi() throws Exception {
        enableCards("h1");
        checkout(paymentToken("b1", "h1", 5000, true)).andExpect(status().isOk());
        String event = event("evt_1", "checkout.session.completed", """
                {"id":"cs_b1_1","payment_status":"paid","payment_intent":"pi_1",
                 "metadata":{"kind":"booking","bookingId":"b1","hospitalId":"h1"}}""");
        postEvent(event).andExpect(status().isOk());
        postEvent(event).andExpect(status().isOk());

        assertThat(one("SELECT status FROM booking_payments WHERE booking_id = 'b1'")).isEqualTo("paid");
        var paid = billingMessages().stream().filter(m -> m.path("type").asText().equals("booking.paid")).toList();
        assertThat(paid).hasSize(1);
        assertThat(paid.getFirst().path("method").asText()).isEqualTo("card");
        assertThat(paid.getFirst().path("bookingId").asText()).isEqualTo("b1");
    }

    // The return from Stripe confirms the payment without waiting for the webhook.
    @Test
    void theReturnFromStripeConfirmsThePaymentWithoutWaitingForTheWebhook() throws Exception {
        enableCards("h1");
        checkout(paymentToken("b1", "h1", 5000, true)).andExpect(status().isOk());
        String paidSession = """
                {"id":"cs_b1_1","payment_status":"paid","payment_intent":"pi_1",
                 "metadata":{"kind":"booking","bookingId":"b1","hospitalId":"h1"}}""";
        stripe.sessions.put("cs_b1_1", mapper.readTree(paidSession));

        confirm("cs_b1_1").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("paid"));
        confirm("cs_b1_1").andExpect(status().isOk());
        // The webhook arrives later and changes nothing.
        postEvent(event("evt_1", "checkout.session.completed", paidSession)).andExpect(status().isOk());

        assertThat(one("SELECT status FROM booking_payments WHERE booking_id = 'b1'")).isEqualTo("paid");
        assertThat(billingMessages().stream().filter(m -> m.path("type").asText().equals("booking.paid")).count()).isEqualTo(1);
    }

    // A return before the payment settles records nothing.
    @Test
    void aReturnBeforeThePaymentSettlesRecordsNothing() throws Exception {
        enableCards("h1");
        checkout(paymentToken("b1", "h1", 5000, true)).andExpect(status().isOk());
        stripe.sessions.put("cs_b1_1", mapper.readTree("""
                {"id":"cs_b1_1","payment_status":"unpaid","metadata":{"kind":"booking","bookingId":"b1","hospitalId":"h1"}}"""));
        confirm("cs_b1_1").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("pending"));
        assertThat(one("SELECT status FROM booking_payments WHERE booking_id = 'b1'")).isEqualTo("pending");
    }

    // Only booking sessions this service created can be confirmed.
    @Test
    void onlyBookingSessionsThisServiceCreatedCanBeConfirmed() throws Exception {
        stripe.sessions.put("cs_sub_1", mapper.readTree("{\"id\":\"cs_sub_1\",\"payment_status\":\"paid\",\"metadata\":{\"hospitalId\":\"h1\"}}"));
        confirm("cs_sub_1").andExpect(status().isNotFound());
        confirm("cs_unknown").andExpect(status().isNotFound());
        confirm("not-a-session").andExpect(status().isBadRequest());
    }

    // A refund in Stripe reaches the API.
    @Test
    void aRefundInStripeReachesTheApi() throws Exception {
        enableCards("h1");
        checkout(paymentToken("b1", "h1", 5000, true));
        postEvent(event("evt_1", "checkout.session.completed", """
                {"id":"cs_b1_1","payment_status":"paid","payment_intent":"pi_1",
                 "metadata":{"kind":"booking","bookingId":"b1","hospitalId":"h1"}}""")).andExpect(status().isOk());
        postEvent(event("evt_2", "charge.refunded", "{\"id\":\"ch_1\",\"payment_intent\":\"pi_1\",\"refunded\":true}"))
                .andExpect(status().isOk());
        assertThat(one("SELECT status FROM booking_payments WHERE booking_id = 'b1'")).isEqualTo("refunded");
        assertThat(billingMessages().getLast().path("type").asText()).isEqualTo("booking.refunded");
    }

    // Front desk records cash once, and only for their own hospital.
    @Test
    void frontDeskRecordsCashOnceAndOnlyForTheirOwnHospital() throws Exception {
        String token = paymentToken("b2", "h1", 4000, false);
        mvc.perform(post("/api/payments/hospital/bookings/cash").cookie(session("s9", "front_desk", "h2"))
                        .contentType("application/json").content(body(token)))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/payments/hospital/bookings/cash").cookie(session("s2", "front_desk", "h1"))
                        .contentType("application/json").content(body(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.platformFeeCents").value(230));
        mvc.perform(post("/api/payments/hospital/bookings/cash").cookie(session("s2", "front_desk", "h1"))
                        .contentType("application/json").content(body(token)))
                .andExpect(status().isConflict());
        assertThat(one("SELECT recorded_by FROM booking_payments WHERE booking_id = 'b2'")).isEqualTo("s2");
        assertThat(billingMessages().getLast().path("method").asText()).isEqualTo("cash");
    }

    // A doctor cannot take payments.
    @Test
    void aDoctorCannotTakePayments() throws Exception {
        mvc.perform(post("/api/payments/hospital/bookings/cash").cookie(session("d1", "doctor", "h1"))
                        .contentType("application/json").content(body(paymentToken("b2", "h1", 4000, false))))
                .andExpect(status().isForbidden());
    }

    // An expired or forged payment token is refused.
    @Test
    void anExpiredOrForgedPaymentTokenIsRefused() throws Exception {
        String expired = token("{\"purpose\":\"booking-payment\",\"bookingId\":\"b1\",\"hospitalId\":\"h1\","
                + "\"amountCents\":5000,\"currency\":\"usd\",\"hold\":true,\"exp\":" + (now() - 10) + "}");
        checkout(expired).andExpect(status().isGone());
        String session = token("{\"sub\":\"s1\",\"role\":\"hospital_admin\",\"hospitalId\":\"h1\",\"exp\":" + (now() + 600) + "}");
        checkout(session).andExpect(status().isUnauthorized());
    }

    // Cash fees are invoiced once per hospital and month.
    @Test
    void cashFeesAreInvoicedOncePerHospitalAndMonth() throws Exception {
        for (String b : new String[] {"c1", "c2"}) {
            mvc.perform(post("/api/payments/hospital/bookings/cash").cookie(session("s2", "front_desk", "h1"))
                            .contentType("application/json").content(body(paymentToken(b, "h1", 5000, false))))
                    .andExpect(status().isOk());
        }
        var first = feeInvoices.run(Instant.now().plusSeconds(60));
        assertThat(first.get("invoices")).isEqualTo(1);
        assertThat(stripe.feeInvoices).hasSize(1);
        assertThat(stripe.feeInvoices.getFirst()).endsWith(":cus_fee_h1:560:2");
        assertThat(one("SELECT COUNT(*)::text FROM booking_payments WHERE fee_invoice_id IS NOT NULL")).isEqualTo("2");

        var second = feeInvoices.run(Instant.now().plusSeconds(60));
        assertThat(second.get("invoices")).isEqualTo(0);
        assertThat(one("SELECT stripe_customer_id FROM subscriptions WHERE hospital_id = 'h1'")).isEqualTo("cus_fee_h1");
    }

    // The owner sees fee totals per hospital.
    @Test
    void theOwnerSeesFeeTotalsPerHospital() throws Exception {
        mvc.perform(post("/api/payments/hospital/bookings/cash").cookie(session("s2", "front_desk", "h1"))
                        .contentType("application/json").content(body(paymentToken("c1", "h1", 5000, false))))
                .andExpect(status().isOk());
        mvc.perform(get("/api/payments/platform/booking-fees").cookie(session("o1", "owner", null)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].hospitalId").value("h1"))
                .andExpect(jsonPath("$[0].cashFeesOwedCents").value(280));
        mvc.perform(get("/api/payments/platform/booking-fees").cookie(session("s1", "hospital_admin", "h1")))
                .andExpect(status().isForbidden());
    }

    // ---- helpers ----

    // Gives a hospital a connected account that can take cards.
    private void enableCards(String hospitalId) {
        jdbc.sql("INSERT INTO connect_accounts (hospital_id, stripe_account_id, charges_enabled, details_submitted)"
                + " VALUES (:h, :a, true, true)").param("h", hospitalId).param("a", "acct_" + hospitalId).update();
    }

    // Asks for a patient checkout with this token.
    private ResultActions checkout(String token) throws Exception {
        return mvc.perform(post("/api/payments/bookings/checkout").contentType("application/json").content(body(token)));
    }

    // Sends the return-from-Stripe check for a session.
    private ResultActions confirm(String sessionId) throws Exception {
        return mvc.perform(post("/api/payments/bookings/confirm").contentType("application/json")
                .content("{\"sessionId\":\"" + sessionId + "\"}"));
    }

    // Builds the JSON body that carries a payment token.
    private static String body(String token) {
        return "{\"paymentToken\":\"" + token + "\"}";
    }

    // Builds a signed booking payment token.
    private static String paymentToken(String bookingId, String hospitalId, int amount, boolean hold) {
        return token(("{\"purpose\":\"booking-payment\",\"bookingId\":\"%s\",\"hospitalId\":\"%s\",\"amountCents\":%d,"
                + "\"currency\":\"usd\",\"description\":\"Consultation\",\"patientEmail\":\"p@example.test\","
                + "\"successUrl\":\"https://patient.test/ok\",\"cancelUrl\":\"https://patient.test/no\",\"hold\":%s,"
                + "\"exp\":%d}").formatted(bookingId, hospitalId, amount, hold, now() + 1800));
    }

    // Builds a session cookie for the given person.
    private static jakarta.servlet.http.Cookie session(String sub, String role, String hospitalId) {
        String hospital = hospitalId == null ? "null" : "\"" + hospitalId + "\"";
        long iat = now();
        return new jakarta.servlet.http.Cookie("access_token", token("{\"sub\":\"" + sub + "\",\"role\":\"" + role
                + "\",\"hospitalId\":" + hospital + ",\"iat\":" + iat + ",\"exp\":" + (iat + 28800) + "}"));
    }

    // The current time, in seconds.
    private static long now() {
        return Instant.now().getEpochSecond();
    }

    // Signs a JSON payload into a JWT with the test secret.
    private static String token(String payloadJson) {
        try {
            Base64.Encoder enc = Base64.getUrlEncoder().withoutPadding();
            String header = enc.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
            String payload = enc.encodeToString(payloadJson.getBytes(StandardCharsets.UTF_8));
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String signature = enc.encodeToString(mac.doFinal((header + "." + payload).getBytes(StandardCharsets.UTF_8)));
            return header + "." + payload + "." + signature;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    // Posts a signed event to the webhook route.
    private ResultActions postEvent(String event) throws Exception {
        return mvc.perform(post("/api/billing/webhook").contentType("application/json").content(event)
                .header("Stripe-Signature", sign(event)));
    }

    // Wraps an object in Stripe's event format.
    private static String event(String id, String type, String object) {
        return "{\"id\":\"%s\",\"type\":\"%s\",\"data\":{\"object\":%s}}".formatted(id, type, object);
    }

    // Builds the Stripe-Signature header for a payload.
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

    // Runs a query that returns one text value.
    private String one(String sql) {
        return jdbc.sql(sql).query(String.class).single();
    }

    // The messages queued for the API's billing queue, oldest first.
    private java.util.List<JsonNode> billingMessages() {
        return jdbc.sql("SELECT body::text FROM outbox WHERE destination = 'billing' ORDER BY created_at, id")
                .query(String.class)
                .list()
                .stream()
                .map(mapper::readTree)
                .toList();
    }
}
