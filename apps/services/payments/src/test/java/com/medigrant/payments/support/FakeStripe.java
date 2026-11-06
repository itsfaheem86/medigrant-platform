package com.medigrant.payments.support;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.medigrant.payments.config.PaymentsProperties;
import com.medigrant.payments.stripe.StripeFailure;
import com.medigrant.payments.stripe.StripeGateway;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

// Stands in for Stripe in tests. It answers from the subscriptions a test registers, and records the calls that would
// have changed something at Stripe.
public class FakeStripe extends StripeGateway {

    public static final String WEBHOOK_SECRET = "whsec_test";

    public final Map<String, JsonNode> subscriptions = new HashMap<>();
    public final List<String> detachedCustomers = new ArrayList<>();
    public final List<String> cancelUpdates = new ArrayList<>();

    // Passes the settings to the real gateway, whose Stripe calls are replaced below.
    public FakeStripe(PaymentsProperties props, ObjectMapper mapper) {
        super(props, mapper);
    }

    // Clears everything recorded, between tests.
    public void reset() {
        subscriptions.clear();
        detachedCustomers.clear();
        cancelUpdates.clear();
    }

    // A fixed secret, so tests can sign their own webhooks.
    @Override
    public String webhookSecret() {
        return WEBHOOK_SECRET;
    }

    // Returns the subscription a test stored, or fails like Stripe would.
    @Override
    public JsonNode retrieveSubscription(String subscriptionId) {
        JsonNode node = subscriptions.get(subscriptionId);
        if (node == null) throw new StripeFailure(new IllegalStateException("No such subscription " + subscriptionId));
        return node;
    }

    // Records the customer instead of removing any cards.
    @Override
    public void detachCardsIfNoLiveSubscription(String customerId) {
        detachedCustomers.add(customerId);
    }

    // Records the change instead of calling Stripe.
    @Override
    public void setCancelAtPeriodEnd(String subscriptionId, boolean cancel) {
        cancelUpdates.add(subscriptionId + "=" + cancel);
    }

    // Fixed for tests: the owner's revenue view needs a price, and no test should call Stripe.
    @Override
    public ProPrice proPrice() {
        return new ProPrice(2900L, "usd");
    }

    // Returns a fake checkout link.
    @Override
    public String proCheckoutUrl(String hospitalId, String adminEmail, String stripeCustomerId) {
        return "https://checkout.test/" + hospitalId;
    }

    // Returns a fake PDF link.
    @Override
    public String invoicePdfUrl(String invoiceId) {
        return "https://pdf.test/" + invoiceId;
    }

    // Returns a fake card page link.
    @Override
    public String paymentMethodPortalUrl(String customerId, String returnUrl) {
        return "https://portal.test/" + customerId;
    }

    // ---- Booking payments ----

    public final Map<String, JsonNode> accounts = new HashMap<>();
    public final List<BookingCheckout> checkouts = new ArrayList<>();
    public final List<String> feeInvoices = new ArrayList<>();
    private final ObjectMapper json = new ObjectMapper();

    // Clears the stored booking data, between tests.
    public void resetBookings() {
        accounts.clear();
        sessions.clear();
        checkouts.clear();
        feeInvoices.clear();
    }

    // Stores a new account that cannot take payments yet.
    @Override
    public String createConnectAccount(String hospitalId, String email) {
        String id = "acct_" + hospitalId;
        accounts.putIfAbsent(id, json.readTree("{\"id\":\"" + id + "\",\"charges_enabled\":false,\"details_submitted\":false}"));
        return id;
    }

    // Returns a fake onboarding link.
    @Override
    public String connectOnboardingUrl(String accountId, String refreshUrl, String returnUrl) {
        return "https://connect.test/" + accountId;
    }

    public final Map<String, JsonNode> sessions = new HashMap<>();

    // Returns the session a test stored, or fails like Stripe would.
    @Override
    public JsonNode retrieveCheckoutSession(String sessionId) {
        JsonNode node = sessions.get(sessionId);
        if (node == null) throw new StripeFailure(new IllegalStateException("No such session " + sessionId));
        return node;
    }

    // Returns the account a test stored, or fails like Stripe would.
    @Override
    public JsonNode retrieveAccount(String accountId) {
        JsonNode node = accounts.get(accountId);
        if (node == null) throw new StripeFailure(new IllegalStateException("No such account " + accountId));
        return node;
    }

    // Records the checkout, and returns a fake session.
    @Override
    public CheckoutLink bookingCheckout(BookingCheckout c) {
        checkouts.add(c);
        String id = "cs_" + c.bookingId() + "_" + checkouts.size();
        return new CheckoutLink(id, "https://checkout.test/" + id, c.expiresAt());
    }

    // Returns a fake customer ID for the hospital.
    @Override
    public String createCustomer(String hospitalId, String email) {
        return "cus_fee_" + hospitalId;
    }

    @Override
    public String invoicePlatformFees(String customerId, String hospitalId, String period, String currency,
                                      int amountCents, int bookingCount) {
        String id = "in_fee_" + hospitalId + "_" + period + "_" + currency;
        feeInvoices.add(id + ":" + customerId + ":" + amountCents + ":" + bookingCount);
        return id;
    }
}
