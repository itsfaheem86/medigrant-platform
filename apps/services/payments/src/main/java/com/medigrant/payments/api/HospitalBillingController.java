package com.medigrant.payments.api;

import com.medigrant.payments.auth.StaffAuth;
import com.medigrant.payments.auth.StaffAuth.Principal;
import com.medigrant.payments.billing.BillingOperations;
import com.medigrant.payments.billing.PaymentQueries;
import com.medigrant.payments.billing.SubscriptionRecord;
import com.medigrant.payments.billing.SubscriptionStore;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

// The billing page for a hospital's admin. Every route is for the admin of the hospital in the session, never for a
// hospital named in the request.
@RestController
@RequestMapping("/api/payments/hospital")
public class HospitalBillingController {

    private final StaffAuth auth;
    private final SubscriptionStore subscriptions;
    private final PaymentQueries payments;
    private final BillingOperations billing;
    private final String appUrl;

    public HospitalBillingController(StaffAuth auth, SubscriptionStore subscriptions, PaymentQueries payments,
                                     BillingOperations billing, @Value("${payments.app-public-url}") String appUrl) {
        this.auth = auth;
        this.subscriptions = subscriptions;
        this.payments = payments;
        this.billing = billing;
        this.appUrl = appUrl;
    }

    // The hospital's current plan and subscription status.
    @GetMapping("/subscription")
    public Map<String, Object> subscription(HttpServletRequest request) {
        Principal who = auth.require(request, StaffAuth.HOSPITAL_ADMIN);
        SubscriptionRecord row = current(who);
        return Map.of(
                "plan", row.plan(),
                "status", row.status(),
                "cancelAtPeriodEnd", row.cancelAtPeriodEnd(),
                "currentPeriodEnd", row.currentPeriodEnd() == null ? "" : row.currentPeriodEnd().toString(),
                "canUpdatePaymentMethod", row.stripeCustomerId() != null && "pro".equals(row.plan()));
    }

    // The hospital's own invoices, newest first, up to 50.
    @GetMapping("/payments")
    public List<PaymentQueries.PaymentView> payments(HttpServletRequest request) {
        Principal who = auth.require(request, StaffAuth.HOSPITAL_ADMIN);
        return payments.forHospital(who.hospitalId(), 50);
    }

    // A link to one invoice's receipt, only when the invoice belongs to this hospital.
    @GetMapping("/payments/{invoiceId}/receipt")
    public Map<String, String> receipt(HttpServletRequest request, @PathVariable String invoiceId) {
        Principal who = auth.require(request, StaffAuth.HOSPITAL_ADMIN);
        if (!payments.belongsTo(invoiceId, who.hospitalId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Payment not found");
        }
        return Map.of("url", billing.receiptUrl(invoiceId));
    }

    // A Stripe checkout link for upgrading to Pro. Refused if the hospital already has an active Pro plan.
    @PostMapping("/checkout")
    public Map<String, String> checkout(HttpServletRequest request) {
        Principal who = auth.require(request, StaffAuth.HOSPITAL_ADMIN);
        SubscriptionRecord row = current(who);
        if ("pro".equals(row.plan()) && "active".equals(row.status())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This hospital is already on the Pro plan");
        }
        String email = payments.adminEmail(who.hospitalId()).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.BAD_REQUEST, "There is no admin email on record for this hospital"));
        return Map.of("url", billing.checkoutUrl(who.hospitalId(), email, row.stripeCustomerId()));
    }

    // Asks to cancel the Pro plan, and records which staff member asked.
    @PostMapping("/cancel")
    public Map<String, Object> cancel(HttpServletRequest request) {
        Principal who = auth.require(request, StaffAuth.HOSPITAL_ADMIN);
        return Map.of("cancelAtPeriodEnd", billing.requestCancel(who.hospitalId(), who.staffId()));
    }

    // Undoes a cancellation that was asked for, and records which staff member asked.
    @PostMapping("/resume")
    public Map<String, Object> resume(HttpServletRequest request) {
        Principal who = auth.require(request, StaffAuth.HOSPITAL_ADMIN);
        return Map.of("cancelAtPeriodEnd", billing.requestResume(who.hospitalId(), who.staffId()));
    }

    // A Stripe page link where the hospital can change its card.
    @PostMapping("/payment-method")
    public Map<String, String> paymentMethod(HttpServletRequest request) {
        Principal who = auth.require(request, StaffAuth.HOSPITAL_ADMIN);
        return Map.of("url", billing.paymentMethodUrl(who.hospitalId(), appUrl));
    }

    // The hospital's subscription row. Answers 404 if it has none.
    private SubscriptionRecord current(Principal who) {
        return subscriptions.findByHospital(who.hospitalId()).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "No subscription"));
    }
}
