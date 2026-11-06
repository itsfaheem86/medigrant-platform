package com.medigrant.payments.billing;

// A hospital already has a live subscription, and Stripe reports a different one. The change rolls back, so the existing link
// is never overwritten. The webhook is held for review.
public class DuplicateSubscriptionException extends RuntimeException {

    // Names the hospital and both subscriptions, so the message says what to review.
    public DuplicateSubscriptionException(String hospitalId, String existingSubscriptionId, String incomingSubscriptionId) {
        super("Hospital " + hospitalId + " already has live subscription " + existingSubscriptionId + "; "
                + incomingSubscriptionId + " needs review");
    }
}
