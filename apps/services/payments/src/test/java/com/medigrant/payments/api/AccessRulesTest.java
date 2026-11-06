package com.medigrant.payments.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.medigrant.payments.access.AccessConsumer;
import com.medigrant.payments.auth.AccessStore;
import com.medigrant.payments.billing.PaymentStore;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

// The rules for who may use the payments service: a valid session, the right role, a live hospital, and access not removed.
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:postgresql://localhost:5432/medigrant_payments_test",
        "spring.datasource.username=medigrant_payments",
        "spring.datasource.password=medigrant_payments_dev",
        "payments.stripe.secret-key=sk_test_unused",
        "payments.stripe.webhook-secret=" + FakeStripe.WEBHOOK_SECRET,
        "payments.stripe.pro-price-id=price_test",
        "payments.internal-key=internal-test-key",
        "payments.jwt-secret=" + AccessRulesTest.SECRET,
        "payments.outbox-poll-ms=3600000",
        "payments.expiry.initial-delay-ms=3600000",
        "payments.expiry.interval-ms=3600000",
})
@AutoConfigureMockMvc
@Import(FakeStripeConfig.class)
class AccessRulesTest {

    static final String SECRET = "test-jwt-secret-for-session-checks";

    @Autowired
    private MockMvc mvc;
    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private FakeStripe stripe;
    @Autowired
    private AccessStore access;
    @Autowired
    private AccessConsumer consumer;
    @Autowired
    private SubscriptionStore subscriptions;
    @Autowired
    private PaymentStore payments;

    // Empties the tables and the fake Stripe before each test.
    @BeforeEach
    void clean() {
        jdbc.sql("TRUNCATE outbox, webhook_events, payment_history, payments, subscription_history, subscriptions,"
                + " staff_access, hospital_status RESTART IDENTITY CASCADE").update();
        stripe.reset();
        subscriptions.ensureExists("h1");
        subscriptions.ensureExists("h2");
    }

    // A hospital admin can read their own subscription.
    @Test
    void aHospitalAdminSeesTheirOwnSubscription() throws Exception {
        mvc.perform(get("/api/payments/hospital/subscription").cookie(session("s1", "hospital_admin", "h1", now())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("free"));
    }

    // A front desk officer gets 403 on an admin-only route.
    @Test
    void aRoleThatIsNotAllowedIsForbidden() throws Exception {
        mvc.perform(get("/api/payments/hospital/subscription").cookie(session("s2", "front_desk", "h1", now())))
                .andExpect(status().isForbidden());
    }

    // A request with no session gets 401.
    @Test
    void noSessionIsUnauthorized() throws Exception {
        mvc.perform(get("/api/payments/hospital/subscription")).andExpect(status().isUnauthorized());
    }

    // A token with a forged signature gets 401.
    @Test
    void aForgedSignatureIsUnauthorized() throws Exception {
        String token = session("s1", "hospital_admin", "h1", now()).getValue();
        String forged = token.substring(0, token.lastIndexOf('.') + 1) + "AAAA";
        mvc.perform(get("/api/payments/hospital/subscription").cookie(new jakarta.servlet.http.Cookie("access_token", forged)))
                .andExpect(status().isUnauthorized());
    }

    // An expired session gets 401.
    @Test
    void anExpiredSessionIsUnauthorized() throws Exception {
        long now = now();
        String expired = token("{\"sub\":\"s1\",\"role\":\"hospital_admin\",\"hospitalId\":\"h1\",\"iat\":" + (now - 7200)
                + ",\"exp\":" + (now - 3600) + "}");
        mvc.perform(get("/api/payments/hospital/subscription").cookie(new jakarta.servlet.http.Cookie("access_token", expired)))
                .andExpect(status().isUnauthorized());
    }

    // After staff are removed, older sessions are refused and newer ones still work.
    @Test
    void removedStaffAreRefusedForSessionsIssuedBeforeTheRemoval() throws Exception {
        long now = now();
        // The removal happened 50 seconds ago. A session issued 100 seconds ago predates it; one issued now does not.
        apply("{\"id\":\"e1\",\"type\":\"access.revoke_staff\",\"staffId\":\"s1\",\"at\":\"" + Instant.ofEpochSecond(now - 50) + "\"}");

        mvc.perform(get("/api/payments/hospital/subscription").cookie(session("s1", "hospital_admin", "h1", now - 100)))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/payments/hospital/subscription").cookie(session("s1", "hospital_admin", "h1", now)))
                .andExpect(status().isOk());
    }

    // Suspending a hospital locks out its staff.
    @Test
    void aSuspendedHospitalLocksItsStaffOut() throws Exception {
        long now = now();
        apply("{\"id\":\"e2\",\"type\":\"access.hospital_status\",\"hospitalId\":\"h1\",\"status\":\"suspended\",\"at\":\""
                + Instant.ofEpochSecond(now - 10) + "\"}");
        mvc.perform(get("/api/payments/hospital/subscription").cookie(session("s1", "hospital_admin", "h1", now)))
                .andExpect(status().isUnauthorized());

        apply("{\"id\":\"e3\",\"type\":\"access.hospital_status\",\"hospitalId\":\"h1\",\"status\":\"active\",\"at\":\""
                + Instant.ofEpochSecond(now) + "\"}");
        mvc.perform(get("/api/payments/hospital/subscription").cookie(session("s1", "hospital_admin", "h1", now)))
                .andExpect(status().isOk());
    }

    // A late message with an older time does not replace a newer hospital status.
    @Test
    void anOlderStatusMessageDoesNotOverrideANewerOne() throws Exception {
        long now = now();
        apply("{\"id\":\"e4\",\"type\":\"access.hospital_status\",\"hospitalId\":\"h1\",\"status\":\"active\",\"at\":\""
                + Instant.ofEpochSecond(now) + "\"}");
        apply("{\"id\":\"e5\",\"type\":\"access.hospital_status\",\"hospitalId\":\"h1\",\"status\":\"suspended\",\"at\":\""
                + Instant.ofEpochSecond(now - 100) + "\"}");
        assertThat(access.hospitalStatus("h1")).contains("active");
    }

    // Owner routes refuse a hospital admin and allow the owner.
    @Test
    void theOwnerRoutesNeedTheOwnerRole() throws Exception {
        mvc.perform(get("/api/payments/platform/revenue").cookie(session("s1", "hospital_admin", "h1", now())))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/payments/platform/revenue").cookie(session("o1", "owner", null, now())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("usd"));
    }

    // A hospital cannot open another hospital's receipt.
    @Test
    void aHospitalCannotOpenAnotherHospitalsReceipt() throws Exception {
        payments.upsert(new PaymentStore.PaymentRecord("in_h2", "h2", "paid", 2900, "aud", Instant.now(), 0),
                null, "evt_x", "stripe:webhook");

        mvc.perform(get("/api/payments/hospital/payments/in_h2/receipt").cookie(session("s1", "hospital_admin", "h1", now())))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/payments/hospital/payments/in_h2/receipt").cookie(session("s3", "hospital_admin", "h2", now())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value("https://pdf.test/in_h2"));
    }

    // The sign-up checkout accepts a setup token.
    @Test
    void signUpCheckoutNeedsTheSetupToken() throws Exception {
        String setup = token("{\"purpose\":\"hospital-setup\",\"hospitalId\":\"h1\",\"adminEmail\":\"admin@example.test\","
                + "\"staffId\":\"s1\",\"iat\":" + now() + ",\"exp\":" + (now() + 3600) + "}");
        mvc.perform(post("/api/payments/signup/checkout").contentType("application/json")
                        .content("{\"setupToken\":\"" + setup + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value("https://checkout.test/h1"));

        String session = session("s1", "hospital_admin", "h1", now()).getValue();
        mvc.perform(post("/api/payments/signup/checkout").contentType("application/json")
                        .content("{\"setupToken\":\"" + session + "\"}"))
                .andExpect(status().isUnauthorized());
    }

    // ---- helpers ----

    // Passes an access message to the consumer, as if it came from the queue.
    private void apply(String json) {
        consumer.apply(json);
    }

    // The current time, in seconds.
    private static long now() {
        return Instant.now().getEpochSecond();
    }

    // The sign-up message creates a subscription, and a repeated message does not overwrite it.
    @Test
    void aNewHospitalGetsItsSubscriptionFromTheSignUpMessage() throws Exception {
        consumer.apply("{\"type\":\"access.hospital_registered\",\"hospitalId\":\"h9\",\"adminEmail\":\"admin@h9.test\","
                + "\"at\":\"2026-11-04T00:00:00Z\"}");
        consumer.apply("{\"type\":\"access.hospital_registered\",\"hospitalId\":\"h9\",\"adminEmail\":\"other@h9.test\","
                + "\"at\":\"2026-11-04T00:00:01Z\"}");
        assertThat(jdbc.sql("SELECT admin_email FROM subscriptions WHERE hospital_id = 'h9'").query(String.class).single())
                .isEqualTo("admin@h9.test");
        assertThat(jdbc.sql("SELECT plan || '/' || status FROM subscriptions WHERE hospital_id = 'h9'").query(String.class).single())
                .isEqualTo("free/active");
    }

    // Builds a session cookie for the given person and issue time.
    private static jakarta.servlet.http.Cookie session(String sub, String role, String hospitalId, long iat) {
        String hospital = hospitalId == null ? "null" : "\"" + hospitalId + "\"";
        return new jakarta.servlet.http.Cookie("access_token", token("{\"sub\":\"" + sub + "\",\"role\":\"" + role
                + "\",\"hospitalId\":" + hospital + ",\"iat\":" + iat + ",\"exp\":" + (iat + 28800) + "}"));
    }

    // An HS256 token signed the way the API signs its sessions.
    static String token(String payloadJson) {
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
}
