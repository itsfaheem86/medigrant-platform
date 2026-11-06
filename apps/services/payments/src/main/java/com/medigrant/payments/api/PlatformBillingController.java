package com.medigrant.payments.api;

import com.medigrant.payments.auth.StaffAuth;
import com.medigrant.payments.billing.BillingOperations;
import com.medigrant.payments.bookings.BookingPaymentStore;
import com.medigrant.payments.bookings.CashFeeInvoiceJob;
import com.medigrant.payments.billing.PaymentQueries;
import com.medigrant.payments.stripe.StripeFailure;
import com.medigrant.payments.stripe.StripeGateway;
import com.medigrant.payments.webhook.StripeWebhookService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// The platform owner's billing views and tools. Every route needs the owner role.
@RestController
@RequestMapping("/api/payments/platform")
public class PlatformBillingController {

    private final StaffAuth auth;
    private final PaymentQueries payments;
    private final BillingOperations billing;
    private final StripeWebhookService webhooks;
    private final StripeGateway stripe;
    private final BookingPaymentStore bookingPaymentStore;
    private final CashFeeInvoiceJob feeInvoices;

    public PlatformBillingController(StaffAuth auth, PaymentQueries payments, BillingOperations billing,
                                     StripeWebhookService webhooks, StripeGateway stripe,
                                     BookingPaymentStore bookingPaymentStore, CashFeeInvoiceJob feeInvoices) {
        this.auth = auth;
        this.payments = payments;
        this.billing = billing;
        this.webhooks = webhooks;
        this.stripe = stripe;
        this.bookingPaymentStore = bookingPaymentStore;
        this.feeInvoices = feeInvoices;
    }

    // Payments from all hospitals, newest first, up to 100. Owner only.
    @GetMapping("/payments")
    public List<PaymentQueries.PaymentView> allPayments(HttpServletRequest request) {
        auth.require(request, StaffAuth.OWNER);
        return payments.all(100);
    }

    // The latest payment for each hospital in the list. Hospitals with none are absent from the response.
    @GetMapping("/payments/latest")
    public Map<String, PaymentQueries.PaymentView> latest(HttpServletRequest request,
                                                          @RequestParam(defaultValue = "") String hospitalIds) {
        auth.require(request, StaffAuth.OWNER);
        List<String> ids = Arrays.stream(hospitalIds.split(",")).map(String::trim).filter(s -> !s.isEmpty()).distinct().toList();
        return payments.latestFor(ids);
    }

    // A link to any invoice's receipt. Owner only.
    @GetMapping("/payments/{invoiceId}/receipt")
    public Map<String, String> receipt(HttpServletRequest request, @PathVariable String invoiceId) {
        auth.require(request, StaffAuth.OWNER);
        return Map.of("url", billing.receiptUrl(invoiceId));
    }

    // Monthly recurring revenue from active Pro subscriptions. The price comes from Stripe. If Stripe is not configured or
    // cannot be reached, the subscription count still shows, and the money figure is null.
    @GetMapping("/revenue")
    public Map<String, Object> revenue(HttpServletRequest request) {
        auth.require(request, StaffAuth.OWNER);
        long active = payments.activeProSubscriptions();
        var response = new java.util.LinkedHashMap<String, Object>();
        response.put("activeProSubscriptions", active);
        try {
            var price = stripe.proPrice();
            response.put("currency", price.currency());
            response.put("proPriceCents", price.cents());
            response.put("monthlyRecurringCents", active * price.cents());
        } catch (org.springframework.web.server.ResponseStatusException | StripeFailure e) {
            response.put("monthlyRecurringCents", null);
        }
        return response;
    }

    // The platform's fees on bookings, per hospital: taken on card payments, and owed or invoiced on cash ones.
    @GetMapping("/booking-fees")
    public List<Map<String, Object>> bookingFees(HttpServletRequest request) {
        auth.require(request, StaffAuth.OWNER);
        return bookingPaymentStore.feeTotals();
    }

    // Sends the fee invoices for cash bookings now, including the month in progress. The monthly run covers the rest.
    @PostMapping("/booking-fees/invoice")
    public Map<String, Object> invoiceFees(HttpServletRequest request) {
        auth.require(request, StaffAuth.OWNER);
        var result = feeInvoices.run(java.time.Instant.now());
        if (result == null) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.CONFLICT, "Invoicing is already running. Try again in a minute.");
        }
        return result;
    }

    // Stripe events that need attention. Owner only.
    @GetMapping("/webhook-events")
    public List<Map<String, Object>> webhookEvents(HttpServletRequest request) {
        auth.require(request, StaffAuth.OWNER);
        return webhooks.needingAttention();
    }

    // Runs a stored Stripe event again. Owner only.
    @PostMapping("/webhook-events/{eventId}/retry")
    public Map<String, Object> retry(HttpServletRequest request, @PathVariable String eventId) {
        auth.require(request, StaffAuth.OWNER);
        return webhooks.retry(eventId);
    }

    // Marks a Stripe event as resolved, and records which owner did it.
    @PostMapping("/webhook-events/{eventId}/resolve")
    public Map<String, Object> resolve(HttpServletRequest request, @PathVariable String eventId) {
        var who = auth.require(request, StaffAuth.OWNER);
        webhooks.resolve(eventId, "staff:" + who.staffId());
        return Map.of("eventId", eventId, "status", "resolved");
    }
}
