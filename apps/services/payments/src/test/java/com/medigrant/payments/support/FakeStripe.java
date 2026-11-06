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

    public FakeStripe(PaymentsProperties props, ObjectMapper mapper) {
        super(props, mapper);
    }

    public void reset() {
        subscriptions.clear();
        detachedCustomers.clear();
        cancelUpdates.clear();
    }

    @Override
    public String webhookSecret() {
        return WEBHOOK_SECRET;
    }

    @Override
    public JsonNode retrieveSubscription(String subscriptionId) {
        JsonNode node = subscriptions.get(subscriptionId);
        if (node == null) throw new StripeFailure(new IllegalStateException("No such subscription " + subscriptionId));
        return node;
    }

    @Override
    public void detachCardsIfNoLiveSubscription(String customerId) {
        detachedCustomers.add(customerId);
    }

    @Override
    public void setCancelAtPeriodEnd(String subscriptionId, boolean cancel) {
        cancelUpdates.add(subscriptionId + "=" + cancel);
    }

    // Fixed for tests: the owner's revenue view needs a price, and no test should call Stripe.
    @Override
    public ProPrice proPrice() {
        return new ProPrice(2900L, "usd");
    }

    @Override
    public String proCheckoutUrl(String hospitalId, String adminEmail, String stripeCustomerId) {
        return "https://checkout.test/" + hospitalId;
    }

    @Override
    public String invoicePdfUrl(String invoiceId) {
        return "https://pdf.test/" + invoiceId;
    }

    @Override
    public String paymentMethodPortalUrl(String customerId, String returnUrl) {
        return "https://portal.test/" + customerId;
    }

    // ---- Booking payments ----

    public final Map<String, JsonNode> accounts = new HashMap<>();
    public final List<BookingCheckout> checkouts = new ArrayList<>();
    public final List<String> feeInvoices = new ArrayList<>();
    private final ObjectMapper json = new ObjectMapper();

    public void resetBookings() {
        accounts.clear();
        sessions.clear();
        checkouts.clear();
        feeInvoices.clear();
    }

    @Override
    public String createConnectAccount(String hospitalId, String email) {
        String id = "acct_" + hospitalId;
        accounts.putIfAbsent(id, json.readTree("{\"id\":\"" + id + "\",\"charges_enabled\":false,\"details_submitted\":false}"));
        return id;
    }

    @Override
    public String connectOnboardingUrl(String accountId, String refreshUrl, String returnUrl) {
        return "https://connect.test/" + accountId;
    }

    public final Map<String, JsonNode> sessions = new HashMap<>();

    @Override
    public JsonNode retrieveCheckoutSession(String sessionId) {
        JsonNode node = sessions.get(sessionId);
        if (node == null) throw new StripeFailure(new IllegalStateException("No such session " + sessionId));
        return node;
    }

    @Override
    public JsonNode retrieveAccount(String accountId) {
        JsonNode node = accounts.get(accountId);
        if (node == null) throw new StripeFailure(new IllegalStateException("No such account " + accountId));
        return node;
    }

    @Override
    public CheckoutLink bookingCheckout(BookingCheckout c) {
        checkouts.add(c);
        String id = "cs_" + c.bookingId() + "_" + checkouts.size();
        return new CheckoutLink(id, "https://checkout.test/" + id, c.expiresAt());
    }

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
