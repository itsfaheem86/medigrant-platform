package com.medigrant.payments.billing;

import com.medigrant.payments.stripe.StripeGateway;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

// The staff actions behind the billing page: start Pro, cancel, resume, update the card, and open a receipt. Each one
// calls Stripe, then records the change here with the staff member who asked, so the audit trail names them.
@Service
public class BillingOperations {

    private final SubscriptionStore subscriptions;
    private final BillingEventProcessor processor;
    private final StripeGateway stripe;
    private final TransactionTemplate tx;

    public BillingOperations(SubscriptionStore subscriptions, BillingEventProcessor processor, StripeGateway stripe,
                             TransactionTemplate tx) {
        this.subscriptions = subscriptions;
        this.processor = processor;
        this.stripe = stripe;
        this.tx = tx;
    }

    // Checkout for the Pro plan. The hospital moves to Pro when the webhook confirms payment, not here.
    public String checkoutUrl(String hospitalId, String adminEmail, String stripeCustomerId) {
        tx.executeWithoutResult(s -> subscriptions.ensureExists(hospitalId));
        return stripe.proCheckoutUrl(hospitalId, adminEmail, stripeCustomerId);
    }

    // Stripe keeps Pro until the paid period ends. Records the request, and who made it.
    public boolean requestCancel(String hospitalId, String actor) {
        var row = requireProSubscription(hospitalId, "This hospital has no Pro subscription to cancel");
        if (row.cancelAtPeriodEnd()) return true;
        stripe.setCancelAtPeriodEnd(row.stripeSubscriptionId(), true);
        tx.executeWithoutResult(s -> {
            row.setCancelAtPeriodEnd(true);
            processor.saveChange(row, null, "staff:" + actor, false);
        });
        return true;
    }

    // Undoes a pending cancellation while the paid period is still running. Nothing new is charged.
    public boolean requestResume(String hospitalId, String actor) {
        var row = requireProSubscription(hospitalId, "There is no pending cancellation to undo");
        if (!row.cancelAtPeriodEnd()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "There is no pending cancellation to undo");
        }
        stripe.setCancelAtPeriodEnd(row.stripeSubscriptionId(), false);
        tx.executeWithoutResult(s -> {
            row.setCancelAtPeriodEnd(false);
            processor.saveChange(row, null, "staff:" + actor, false);
        });
        return false;
    }

    // A portal link that opens straight on the card form, for an expired or replaced card.
    public String paymentMethodUrl(String hospitalId, String appUrl) {
        var row = subscriptions.findByHospital(hospitalId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No subscription"));
        if (row.stripeCustomerId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "There is no saved payment method to update");
        }
        return stripe.paymentMethodPortalUrl(row.stripeCustomerId(), appUrl + "/billing");
    }

    // The PDF for one invoice. The caller checks that the invoice belongs to the hospital.
    public String receiptUrl(String invoiceId) {
        return stripe.invoicePdfUrl(invoiceId);
    }

    // The hospital's subscription, if it is a Pro one. Otherwise refuses the request with the given message.
    private SubscriptionRecord requireProSubscription(String hospitalId, String message) {
        var row = subscriptions.findByHospital(hospitalId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No subscription"));
        if (!"pro".equals(row.plan()) || row.stripeSubscriptionId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
        }
        return row;
    }
}
