package com.medigrant.payments.bookings;

import com.medigrant.payments.auth.StaffAuth.BookingPaymentClaims;
import com.medigrant.payments.auth.StaffAuth.Principal;
import com.medigrant.payments.billing.PaymentQueries;
import com.medigrant.payments.billing.SubscriptionStore;
import com.medigrant.payments.outbox.Outbox;
import com.medigrant.payments.stripe.StripeGateway;
import com.medigrant.payments.stripe.StripeJson;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

// Patients paying for bookings. Card payments go through Stripe Checkout as destination charges to the hospital's own
// Stripe account, with the platform's fee taken on the way. Cash is recorded by staff at the desk. Every payment is
// copied to the API through the billing queue, in the same transaction that records it.
@Service
public class BookingPaymentService {

    static final String WEBHOOK = "stripe:webhook";
    // Stripe's checkout page must stay open at least 30 minutes. A held booking is released by the API five minutes
    // after its hold ends; a payment that still arrives later is matched back or marked for refund by the API.
    private static final Duration CHECKOUT_LIFETIME = Duration.ofMinutes(31);
    // A front desk card link lasts as long as Stripe allows.
    private static final Duration LINK_LIFETIME = Duration.ofHours(23);
    // Below this, a held booking is too close to release to start paying for.
    private static final Duration MIN_HOLD_LEFT = Duration.ofMinutes(2);

    private final BookingPaymentStore payments;
    private final ConnectAccountStore accounts;
    private final SubscriptionStore subscriptions;
    private final PaymentQueries queries;
    private final FeeSchedule fees;
    private final StripeGateway stripe;
    private final Outbox outbox;
    private final TransactionTemplate tx;
    private final JdbcClient jdbc;

    public BookingPaymentService(BookingPaymentStore payments, ConnectAccountStore accounts, SubscriptionStore subscriptions,
                                 PaymentQueries queries, FeeSchedule fees, StripeGateway stripe, Outbox outbox,
                                 TransactionTemplate tx, JdbcClient jdbc) {
        this.payments = payments;
        this.accounts = accounts;
        this.subscriptions = subscriptions;
        this.queries = queries;
        this.fees = fees;
        this.stripe = stripe;
        this.outbox = outbox;
        this.tx = tx;
        this.jdbc = jdbc;
    }

    // ---- Card checkout ----

    // The checkout page for a booking, for the patient (a held booking) or from a front desk link (a booking that stands).
    // An open page for the same booking is reused, so a second click does not open a second payment.
    public Map<String, Object> checkout(BookingPaymentClaims claims) {
        if (claims.hold() && claims.expiresAt().isBefore(Instant.now().plus(MIN_HOLD_LEFT))) {
            throw new ResponseStatusException(HttpStatus.GONE, "The time to pay for this booking has run out. Please book again.");
        }
        // One transaction for the whole check-and-create. The advisory lock is per booking, so two requests for the same
        // booking take turns: the second one waits, then finds the link the first one saved and returns it. Stripe's
        // idempotency keys are not used here, because Stripe only replays a saved answer when the parameters match, and
        // expires_at is computed from the current time.
        return tx.execute(s -> {
            jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended(:b, 0))").param("b", claims.bookingId())
                    .query(Object.class).list();

            var existing = payments.find(claims.bookingId());
            if (existing.isPresent()) {
                var row = existing.get();
                if ("paid".equals(row.status())) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "This booking is already paid");
                }
                if ("pending".equals(row.status()) && row.checkoutUrl() != null && row.checkoutExpiresAt() != null
                        && row.checkoutExpiresAt().isAfter(Instant.now().plus(Duration.ofMinutes(1)))) {
                    return Map.of("url", row.checkoutUrl());
                }
            }

            var account = accounts.findByHospital(claims.hospitalId())
                    .filter(ConnectAccountStore.ConnectAccount::chargesEnabled)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                            "Card payments are not turned on for this hospital yet. A hospital admin can connect Stripe under Billing, Patient payments. Until then, pay at the hospital."));
            String plan = planOf(claims.hospitalId());
            int fee = fees.feeFor(plan, claims.amountCents());
            Instant expiresAt = Instant.now().plus(claims.hold() ? CHECKOUT_LIFETIME : LINK_LIFETIME);

            var link = stripe.bookingCheckout(new StripeGateway.BookingCheckout(
                    claims.bookingId(), claims.hospitalId(), account.stripeAccountId(), claims.amountCents(), claims.currency(),
                    fee, claims.description(), claims.patientEmail(), claims.successUrl(), claims.cancelUrl(), expiresAt));
            payments.savePendingCard(claims.bookingId(), claims.hospitalId(), claims.amountCents(),
                    claims.currency(), fee, plan, link.sessionId(), link.url(), link.expiresAt());
            return Map.of("url", link.url());
        });
    }

    // Stripe says the checkout finished. Paid now for cards; some methods settle later and send async_payment_succeeded.
    public String checkoutCompleted(JsonNode session, String eventId) {
        if (!"paid".equals(session.path("payment_status").asText())) return "ignored";
        String bookingId = session.path("metadata").path("bookingId").asText(null);
        String hospitalId = session.path("metadata").path("hospitalId").asText(null);
        if (bookingId == null || hospitalId == null) return "ignored";

        var row = payments.findForUpdate(bookingId).orElseThrow(() ->
                new IllegalStateException("No booking payment " + bookingId + " yet"));
        String paymentIntent = StripeJson.idOf(session.get("payment_intent"));
        Instant paidAt = Instant.now();
        if (!payments.markCardPaid(bookingId, paymentIntent, paidAt, eventId)) return "applied";
        queuePaid(row.bookingId(), row.hospitalId(), "card", paidAt, row.amountCents(), row.currency(), eventId);
        return "applied";
    }

    // The patient is back from Stripe's page with the session id. Stripe is asked directly, so the booking is confirmed
    // even when the webhook is late or lost. Only sessions this service created for a booking count, and the outcome is
    // the same as the webhook's: whichever arrives second changes nothing.
    public Map<String, Object> confirmReturn(String sessionId) {
        if (sessionId == null || !sessionId.matches("cs_[A-Za-z0-9_]{1,250}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Not a checkout session");
        }
        JsonNode session;
        try {
            session = stripe.retrieveCheckoutSession(sessionId);
        } catch (com.medigrant.payments.stripe.StripeFailure e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Checkout session not found");
        }
        JsonNode metadata = session.path("metadata");
        String bookingId = metadata.path("bookingId").asText(null);
        if (!"booking".equals(metadata.path("kind").asText()) || bookingId == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Checkout session not found");
        }
        boolean paid = "paid".equals(session.path("payment_status").asText());
        if (paid) tx.execute(s -> checkoutCompleted(session, null));
        return Map.of("bookingId", bookingId, "status", paid ? "paid" : "pending");
    }

    // Stripe's checkout session ran out, so the pending payment is marked expired.
    public String checkoutExpired(JsonNode session) {
        payments.markExpired(session.path("id").asText());
        return "applied";
    }

    // A refund on a booking's card payment, made in Stripe.
    public String chargeRefunded(JsonNode charge, String eventId) {
        String paymentIntent = StripeJson.idOf(charge.get("payment_intent"));
        if (paymentIntent == null) return "ignored";
        var row = payments.findByPaymentIntent(paymentIntent);
        if (row.isEmpty()) return "ignored";
        if (!charge.path("refunded").asBoolean(false)) return "ignored";
        if (payments.markRefunded(row.get().bookingId(), eventId)) {
            Map<String, Object> message = new LinkedHashMap<>();
            message.put("type", "booking.refunded");
            message.put("bookingId", row.get().bookingId());
            message.put("hospitalId", row.get().hospitalId());
            message.put("eventId", eventId);
            outbox.enqueue(Outbox.Destination.BILLING, message);
        }
        return "applied";
    }

    // ---- Front desk ----

    // Cash taken at the desk. The fee owed on it is billed to the hospital with the month's invoice.
    public Map<String, Object> recordCash(BookingPaymentClaims claims, Principal staff) {
        assertSameHospital(claims, staff);
        String plan = planOf(claims.hospitalId());
        int fee = fees.feeFor(plan, claims.amountCents());
        Instant paidAt = Instant.now();
        Boolean recorded = tx.execute(s -> {
            if (!payments.recordCash(claims.bookingId(), claims.hospitalId(), claims.amountCents(), claims.currency(),
                    fee, plan, staff.staffId())) {
                return false;
            }
            queuePaid(claims.bookingId(), claims.hospitalId(), "cash", paidAt, claims.amountCents(), claims.currency(), null);
            return true;
        });
        if (!Boolean.TRUE.equals(recorded)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This booking is already paid");
        }
        return Map.of("status", "paid", "method", "cash", "platformFeeCents", fee);
    }

    // A card link the front desk gives the patient, for a booking that is already confirmed.
    public Map<String, Object> cardLink(BookingPaymentClaims claims, Principal staff) {
        assertSameHospital(claims, staff);
        if (claims.hold()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use the patient's own checkout");
        return checkout(claims);
    }

    // Refuses staff acting on a booking from another hospital.
    private static void assertSameHospital(BookingPaymentClaims claims, Principal staff) {
        if (!claims.hospitalId().equals(staff.hospitalId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "That booking is not at your hospital");
        }
    }

    // ---- The hospital's Stripe account ----

    // Whether the hospital's Stripe account is connected and able to take card payments.
    public Map<String, Object> connectStatus(String hospitalId) {
        var account = accounts.findByHospital(hospitalId);
        // Stripe is asked again on each visit until the account can take payments, so the page shows the result of an
        // onboarding that just finished even before Stripe's webhook arrives.
        if (account.isPresent() && !account.get().chargesEnabled()) {
            try {
                refreshAccount(account.get().stripeAccountId());
                account = accounts.findByHospital(hospitalId);
            } catch (RuntimeException ignored) {
                // Stripe could not be reached. The stored state is shown.
            }
        }
        var rate = fees.rateFor(planOf(hospitalId));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("connected", account.isPresent());
        out.put("chargesEnabled", account.map(ConnectAccountStore.ConnectAccount::chargesEnabled).orElse(false));
        out.put("detailsSubmitted", account.map(ConnectAccountStore.ConnectAccount::detailsSubmitted).orElse(false));
        out.put("plan", rate.plan());
        out.put("feeBps", rate.bps());
        out.put("feeFixedCents", rate.fixedCents());
        return out;
    }

    // Stripe's onboarding page for the hospital's account. The account is created on the first click.
    public Map<String, String> onboardingLink(String hospitalId, String returnBase) {
        var account = accounts.findByHospital(hospitalId);
        String accountId;
        if (account.isPresent()) {
            accountId = account.get().stripeAccountId();
        } else {
            String email = queries.adminEmail(hospitalId).orElse(null);
            accountId = stripe.createConnectAccount(hospitalId, email);
            tx.executeWithoutResult(s -> accounts.insert(hospitalId, accountId));
        }
        String url = stripe.connectOnboardingUrl(accountId, returnBase + "/billing?tab=patients&connect=refresh",
                returnBase + "/billing?tab=patients&connect=return");
        return Map.of("url", url);
    }

    // Stripe's account.updated event, or a refresh from the billing page.
    public String accountUpdated(JsonNode account) {
        String accountId = account.path("id").asText(null);
        if (accountId == null || accounts.findByStripeAccount(accountId).isEmpty()) return "ignored";
        applyAccount(accountId, account);
        return "applied";
    }

    // Fetches the account from Stripe, and saves what it says.
    private void refreshAccount(String accountId) {
        JsonNode remote = stripe.retrieveAccount(accountId);
        tx.executeWithoutResult(s -> applyAccount(accountId, remote));
    }

    // Saves the account's state and, when it changed, tells the API whether the hospital takes cards now.
    private void applyAccount(String accountId, JsonNode account) {
        var changed = accounts.updateStatus(accountId, account.path("charges_enabled").asBoolean(false),
                account.path("details_submitted").asBoolean(false));
        changed.ifPresent(row -> {
            Map<String, Object> message = new LinkedHashMap<>();
            message.put("type", "hospital.card_payments");
            message.put("hospitalId", row.hospitalId());
            message.put("version", row.version());
            message.put("enabled", row.chargesEnabled());
            outbox.enqueue(Outbox.Destination.BILLING, message);
        });
    }

    // ---- Shared ----

    // The plan that sets the hospital's fee. Falls back to Free unless the subscription is active or past due.
    private String planOf(String hospitalId) {
        return subscriptions.findByHospital(hospitalId)
                .filter(row -> "active".equals(row.status()) || "past_due".equals(row.status()))
                .map(row -> row.plan())
                .orElse("free");
    }

    private void queuePaid(String bookingId, String hospitalId, String method, Instant paidAt, int amountCents,
                           String currency, String eventId) {
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("type", "booking.paid");
        message.put("bookingId", bookingId);
        message.put("hospitalId", hospitalId);
        message.put("method", method);
        message.put("paidAt", paidAt.toString());
        message.put("amountCents", amountCents);
        message.put("currency", currency);
        message.put("eventId", eventId);
        outbox.enqueue(Outbox.Destination.BILLING, message);
    }

    // Saves the customer that platform fees are billed to, for a hospital that had none.
    void rememberCustomer(String hospitalId, String customerId) {
        jdbc.sql("UPDATE subscriptions SET stripe_customer_id = :c WHERE hospital_id = :h AND stripe_customer_id IS NULL")
                .param("c", customerId)
                .param("h", hospitalId)
                .update();
    }
}
