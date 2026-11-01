package com.medigrant.payments.stripe;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.medigrant.payments.config.PaymentsProperties;
import com.stripe.StripeClient;
import com.stripe.exception.StripeException;
import com.stripe.model.PaymentMethod;
import com.stripe.model.StripeCollection;
import com.stripe.model.StripeObject;
import com.stripe.model.Subscription;
import com.stripe.model.billingportal.Configuration;
import com.stripe.param.PaymentMethodListParams;
import com.stripe.param.SubscriptionListParams;
import com.stripe.param.SubscriptionUpdateParams;
import com.stripe.param.billingportal.ConfigurationCreateParams;
import com.stripe.param.billingportal.ConfigurationListParams;
import com.stripe.param.billingportal.SessionCreateParams;
import com.stripe.param.checkout.SessionCreateParams.LineItem;
import com.stripe.param.checkout.SessionCreateParams.Mode;
import com.stripe.param.checkout.SessionCreateParams.SubscriptionData;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

// Every call to Stripe goes through here. It is the only class that holds the key, and it refuses to run until the key
// and the Pro price are set, so no signup can create a hospital that cannot pay. A Stripe error is thrown as an unchecked
// StripeFailure, so the caller decides whether to answer with a 502 or to let Stripe send the webhook again.
@Component
public class StripeGateway {

    private final PaymentsProperties props;
    private final ObjectMapper mapper;
    private final AtomicReference<String> portalConfigurationId = new AtomicReference<>();

    public StripeGateway(PaymentsProperties props, ObjectMapper mapper) {
        this.props = props;
        this.mapper = mapper;
    }

    public String webhookSecret() {
        String secret = props.stripe().webhookSecret();
        if (blank(secret)) throw unavailable("Stripe webhooks are not configured");
        return secret;
    }

    public String appUrl() {
        return props.appPublicUrl();
    }

    // Checkout link for the Pro plan. The hospital is activated later, by the webhook.
    public String proCheckoutUrl(String hospitalId, String adminEmail, String stripeCustomerId) {
        var client = client();
        var builder = com.stripe.param.checkout.SessionCreateParams.builder()
                .setMode(Mode.SUBSCRIPTION)
                .addLineItem(LineItem.builder().setPrice(props.stripe().proPriceId()).setQuantity(1L).build())
                .setClientReferenceId(hospitalId)
                .putMetadata("hospitalId", hospitalId)
                .setSubscriptionData(SubscriptionData.builder().putMetadata("hospitalId", hospitalId).build())
                // The billing page reads the plan from the API, so it shows the new plan once the webhook lands.
                .setSuccessUrl(appUrl() + "/billing?checkout=success")
                .setCancelUrl(appUrl() + "/billing?checkout=cancelled");
        if (stripeCustomerId != null) {
            builder.setCustomer(stripeCustomerId);
        } else {
            builder.setCustomerEmail(adminEmail);
        }
        var session = call(() -> client.v1().checkout().sessions().create(builder.build()));
        if (session.getUrl() == null) throw unavailable("Stripe did not return a checkout link");
        return session.getUrl();
    }

    public JsonNode retrieveSubscription(String subscriptionId) {
        var client = client();
        return toJson(call(() -> client.v1().subscriptions().retrieve(subscriptionId)));
    }

    public void setCancelAtPeriodEnd(String subscriptionId, boolean cancel) {
        var client = client();
        call(() -> client.v1().subscriptions().update(subscriptionId,
                SubscriptionUpdateParams.builder().setCancelAtPeriodEnd(cancel).build()));
    }

    public String invoicePdfUrl(String invoiceId) {
        var client = client();
        var invoice = call(() -> client.v1().invoices().retrieve(invoiceId));
        if (invoice.getInvoicePdf() == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Stripe has no PDF for this invoice yet");
        }
        return invoice.getInvoicePdf();
    }

    // Stripe's customer portal, opened on the card form. Stripe hosts the form, so card details never reach this service.
    public String paymentMethodPortalUrl(String customerId, String returnUrl) {
        var client = client();
        var configuration = portalConfiguration(client);
        var session = call(() -> client.v1().billingPortal().sessions().create(SessionCreateParams.builder()
                .setCustomer(customerId)
                .setReturnUrl(returnUrl)
                .setConfiguration(configuration)
                .setFlowData(SessionCreateParams.FlowData.builder()
                        .setType(SessionCreateParams.FlowData.Type.PAYMENT_METHOD_UPDATE)
                        .build())
                .build()));
        return session.getUrl();
    }

    // Our portal settings: update the card and see invoices, nothing else. Created once in Stripe, then reused.
    private String portalConfiguration(StripeClient client) {
        String cached = portalConfigurationId.get();
        if (cached != null) return cached;
        Configuration ours = null;
        var existing = call(() -> client.v1().billingPortal().configurations().list(
                ConfigurationListParams.builder().setActive(true).setLimit(100L).build()));
        for (Configuration c : existing.getData()) {
            if (c.getMetadata() != null && "medigrant".equals(c.getMetadata().get("app"))) {
                ours = c;
                break;
            }
        }
        if (ours == null) {
            ours = call(() -> client.v1().billingPortal().configurations().create(ConfigurationCreateParams.builder()
                    .putMetadata("app", "medigrant")
                    .setFeatures(ConfigurationCreateParams.Features.builder()
                            .setPaymentMethodUpdate(ConfigurationCreateParams.Features.PaymentMethodUpdate.builder()
                                    .setEnabled(true).build())
                            .setInvoiceHistory(ConfigurationCreateParams.Features.InvoiceHistory.builder()
                                    .setEnabled(true).build())
                            .build())
                    .build()));
        }
        portalConfigurationId.set(ours.getId());
        return ours.getId();
    }

    // Removes saved cards once the customer has no live subscription. The customer stays, because past invoices belong to
    // it. Skipped while another subscription is live. A failure never undoes a downgrade.
    public void detachCardsIfNoLiveSubscription(String customerId) {
        try {
            var client = client();
            StripeCollection<Subscription> live = call(() -> client.v1().subscriptions().list(SubscriptionListParams.builder()
                    .setCustomer(customerId).setStatus(SubscriptionListParams.Status.ACTIVE).setLimit(1L).build()));
            if (!live.getData().isEmpty()) return;
            StripeCollection<PaymentMethod> cards = call(() -> client.v1().paymentMethods().list(PaymentMethodListParams.builder()
                    .setCustomer(customerId).setType(PaymentMethodListParams.Type.CARD).setLimit(100L).build()));
            for (PaymentMethod card : cards.getData()) {
                try {
                    card.detach();
                } catch (StripeException ignored) {
                    // This card stays. The downgrade still stands.
                }
            }
        } catch (StripeFailure | ResponseStatusException ignored) {
            // Stripe could not be reached. The cards stay, and the downgrade still stands.
        }
    }

    // The client, once the key and the Pro price are set.
    private StripeClient client() {
        if (blank(props.stripe().secretKey()) || blank(props.stripe().proPriceId())) {
            throw unavailable("Payments are not configured yet");
        }
        return new StripeClient(props.stripe().secretKey());
    }

    @FunctionalInterface
    private interface StripeCall<T> {
        T run() throws StripeException;
    }

    private static <T> T call(StripeCall<T> action) {
        try {
            return action.run();
        } catch (StripeException e) {
            throw new StripeFailure(e);
        }
    }

    private JsonNode toJson(StripeObject object) {
        try {
            return mapper.readTree(object.toJson());
        } catch (Exception e) {
            throw new IllegalStateException("Could not read a Stripe object", e);
        }
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    private static ResponseStatusException unavailable(String message) {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, message);
    }
}
