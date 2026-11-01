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
}
