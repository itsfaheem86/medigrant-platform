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
    private final AtomicReference<CachedProPrice> proPriceCache = new AtomicReference<>();

    // Spring passes in the service's settings and the JSON reader.
    public StripeGateway(PaymentsProperties props, ObjectMapper mapper) {
        this.props = props;
        this.mapper = mapper;
    }

    // The secret that checks webhook signatures. Answers 503 if it is not set.
    public String webhookSecret() {
        String secret = props.stripe().webhookSecret();
        if (blank(secret)) throw unavailable("Stripe webhooks are not configured");
        return secret;
    }

    // The admin portal's public address, for links back from Stripe.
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

    // Fetches a subscription from Stripe as JSON.
    public JsonNode retrieveSubscription(String subscriptionId) {
        var client = client();
        return toJson(call(() -> client.v1().subscriptions().retrieve(subscriptionId)));
    }

    // Turns cancel-at-period-end on or off for a subscription.
    public void setCancelAtPeriodEnd(String subscriptionId, boolean cancel) {
        var client = client();
        call(() -> client.v1().subscriptions().update(subscriptionId,
                SubscriptionUpdateParams.builder().setCancelAtPeriodEnd(cancel).build()));
    }

    // The link to an invoice's PDF.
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

    // ---- Booking payments (Stripe Connect) ----

    // A created checkout session: its ID, its link, and when it expires.
    public record CheckoutLink(String sessionId, String url, java.time.Instant expiresAt) {}

    // What a patient's card checkout needs, including the hospital's account and the platform's fee.
    public record BookingCheckout(String bookingId, String hospitalId, String connectedAccountId, int amountCents,
                                  String currency, int platformFeeCents, String description, String patientEmail,
                                  String successUrl, String cancelUrl, java.time.Instant expiresAt) {}

    // A hospital's own Stripe account, Express type: Stripe hosts the onboarding and the hospital's dashboard. Created in
    // the platform's country.
    public String createConnectAccount(String hospitalId, String email) {
        var client = connectClient();
        var builder = com.stripe.param.AccountCreateParams.builder()
                .setType(com.stripe.param.AccountCreateParams.Type.EXPRESS)
                .putMetadata("hospitalId", hospitalId)
                .setCapabilities(com.stripe.param.AccountCreateParams.Capabilities.builder()
                        .setCardPayments(com.stripe.param.AccountCreateParams.Capabilities.CardPayments.builder()
                                .setRequested(true).build())
                        .setTransfers(com.stripe.param.AccountCreateParams.Capabilities.Transfers.builder()
                                .setRequested(true).build())
                        .build());
        if (email != null) builder.setEmail(email);
        // The key stops a double click from creating two accounts. It changes every minute, because Stripe replays a
        // saved answer for 24 hours, and an early failure (Connect not yet enabled) must not block later attempts.
        long minute = java.time.Instant.now().getEpochSecond() / 60;
        var options = com.stripe.net.RequestOptions.builder()
                .setIdempotencyKey("connect-account-" + hospitalId + "-" + minute).build();
        return call(() -> client.v1().accounts().create(builder.build(), options)).getId();
    }

    // Stripe's onboarding page for the account. It expires within minutes, so it is created on each click.
    public String connectOnboardingUrl(String accountId, String refreshUrl, String returnUrl) {
        var client = connectClient();
        var link = call(() -> client.v1().accountLinks().create(com.stripe.param.AccountLinkCreateParams.builder()
                .setAccount(accountId)
                .setRefreshUrl(refreshUrl)
                .setReturnUrl(returnUrl)
                .setType(com.stripe.param.AccountLinkCreateParams.Type.ACCOUNT_ONBOARDING)
                .build()));
        return link.getUrl();
    }

    // Fetches a checkout session from Stripe as JSON.
    public JsonNode retrieveCheckoutSession(String sessionId) {
        var client = connectClient();
        return toJson(call(() -> client.v1().checkout().sessions().retrieve(sessionId)));
    }

    // Fetches a connected account from Stripe as JSON.
    public JsonNode retrieveAccount(String accountId) {
        var client = connectClient();
        return toJson(call(() -> client.v1().accounts().retrieve(accountId)));
    }

    // Checkout for one booking. A destination charge: the patient pays on the platform, the money goes to the hospital's
    // account, and Stripe keeps the platform's fee on the way.
    public CheckoutLink bookingCheckout(BookingCheckout c) {
        var client = connectClient();
        var builder = com.stripe.param.checkout.SessionCreateParams.builder()
                .setMode(Mode.PAYMENT)
                .addLineItem(LineItem.builder()
                        .setQuantity(1L)
                        .setPriceData(LineItem.PriceData.builder()
                                .setCurrency(c.currency())
                                .setUnitAmount((long) c.amountCents())
                                .setProductData(LineItem.PriceData.ProductData.builder().setName(c.description()).build())
                                .build())
                        .build())
                .setPaymentIntentData(com.stripe.param.checkout.SessionCreateParams.PaymentIntentData.builder()
                        .setApplicationFeeAmount((long) c.platformFeeCents())
                        .setTransferData(com.stripe.param.checkout.SessionCreateParams.PaymentIntentData.TransferData.builder()
                                .setDestination(c.connectedAccountId()).build())
                        .putMetadata("kind", "booking")
                        .putMetadata("bookingId", c.bookingId())
                        .putMetadata("hospitalId", c.hospitalId())
                        .build())
                .setClientReferenceId(c.bookingId())
                .putMetadata("kind", "booking")
                .putMetadata("bookingId", c.bookingId())
                .putMetadata("hospitalId", c.hospitalId())
                .setExpiresAt(c.expiresAt().getEpochSecond())
                // Stripe fills in the session id, so the page the patient lands on can confirm the payment at once
                // instead of waiting for the webhook.
                .setSuccessUrl(c.successUrl() + (c.successUrl().contains("?") ? "&" : "?") + "session_id={CHECKOUT_SESSION_ID}")
                .setCancelUrl(c.cancelUrl());
        if (c.patientEmail() != null) builder.setCustomerEmail(c.patientEmail());
        var session = call(() -> client.v1().checkout().sessions().create(builder.build()));
        if (session.getUrl() == null) throw unavailable("Stripe did not return a checkout link");
        return new CheckoutLink(session.getId(), session.getUrl(), java.time.Instant.ofEpochSecond(session.getExpiresAt()));
    }

    // A customer to bill platform fees to, for a hospital that has none yet (a Free hospital never paid Stripe).
    public String createCustomer(String hospitalId, String email) {
        var client = connectClient();
        var builder = com.stripe.param.CustomerCreateParams.builder().putMetadata("hospitalId", hospitalId);
        if (email != null) builder.setEmail(email);
        var options = com.stripe.net.RequestOptions.builder().setIdempotencyKey("fee-customer-" + hospitalId).build();
        return call(() -> client.v1().customers().create(builder.build(), options)).getId();
    }

    // Bills the platform's fees on a month of cash bookings: one invoice with one line, sent to the hospital to pay within
    // 14 days. The idempotency keys make a retry after a crash return the same invoice instead of a second one.
    public String invoicePlatformFees(String customerId, String hospitalId, String period, String currency,
                                      int amountCents, int bookingCount) {
        var client = connectClient();
        String key = "fee-invoice-" + hospitalId + "-" + period + "-" + currency;
        var invoice = call(() -> client.v1().invoices().create(com.stripe.param.InvoiceCreateParams.builder()
                .setCustomer(customerId)
                .setCurrency(currency)
                .setCollectionMethod(com.stripe.param.InvoiceCreateParams.CollectionMethod.SEND_INVOICE)
                .setDaysUntilDue(14L)
                .setDescription("Medigrant platform fees on cash bookings, " + period)
                .putMetadata("kind", "platform_fees")
                .putMetadata("hospitalId", hospitalId)
                .putMetadata("period", period)
                .build(), com.stripe.net.RequestOptions.builder().setIdempotencyKey(key).build()));
        call(() -> client.v1().invoiceItems().create(com.stripe.param.InvoiceItemCreateParams.builder()
                .setCustomer(customerId)
                .setInvoice(invoice.getId())
                .setCurrency(currency)
                .setAmount((long) amountCents)
                .setDescription("Platform fees on " + bookingCount + " cash booking" + (bookingCount == 1 ? "" : "s")
                        + ", " + period)
                .build(), com.stripe.net.RequestOptions.builder().setIdempotencyKey(key + "-item").build()));
        var current = call(() -> client.v1().invoices().retrieve(invoice.getId()));
        if ("draft".equals(current.getStatus())) {
            call(() -> client.v1().invoices().finalizeInvoice(invoice.getId()));
            call(() -> client.v1().invoices().sendInvoice(invoice.getId()));
        }
        return invoice.getId();
    }

    // The Pro plan's price, read from Stripe, which is the source of truth. Kept for ten minutes, so the owner's revenue
    // view does not call Stripe on every load.
    public record ProPrice(long cents, String currency) {}

    // The price with the time it was fetched, for the ten-minute cache.
    private record CachedProPrice(ProPrice price, java.time.Instant fetchedAt) {}

    // The Pro price, from the cache if it is under ten minutes old, otherwise from Stripe.
    public ProPrice proPrice() {
        var cached = proPriceCache.get();
        if (cached != null && cached.fetchedAt().plus(java.time.Duration.ofMinutes(10)).isAfter(java.time.Instant.now())) {
            return cached.price();
        }
        var client = client();
        var stripePrice = call(() -> client.v1().prices().retrieve(props.stripe().proPriceId()));
        if (stripePrice.getUnitAmount() == null) throw unavailable("The Pro price in Stripe has no fixed amount");
        var price = new ProPrice(stripePrice.getUnitAmount(), stripePrice.getCurrency());
        proPriceCache.set(new CachedProPrice(price, java.time.Instant.now()));
        return price;
    }

    // The client, once the key and the Pro price are set.
    private StripeClient client() {
        if (blank(props.stripe().secretKey()) || blank(props.stripe().proPriceId())) {
            throw unavailable("Payments are not configured yet");
        }
        return new StripeClient(props.stripe().secretKey());
    }

    // Booking payments need only the key. The Pro price is for subscriptions.
    private StripeClient connectClient() {
        if (blank(props.stripe().secretKey())) throw unavailable("Card payments are not configured yet");
        return new StripeClient(props.stripe().secretKey());
    }

    // A Stripe request that can throw Stripe's checked exception.
    @FunctionalInterface
    private interface StripeCall<T> {
        T run() throws StripeException;
    }

    // Runs a Stripe request, and turns Stripe's errors into a StripeFailure.
    private static <T> T call(StripeCall<T> action) {
        try {
            return action.run();
        } catch (StripeException e) {
            throw new StripeFailure(e);
        }
    }

    // Converts a Stripe object into JSON.
    private JsonNode toJson(StripeObject object) {
        try {
            return mapper.readTree(object.toJson());
        } catch (Exception e) {
            throw new IllegalStateException("Could not read a Stripe object", e);
        }
    }

    // True for a missing or empty setting.
    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    // A 503 answer with the given message.
    private static ResponseStatusException unavailable(String message) {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, message);
    }
}
