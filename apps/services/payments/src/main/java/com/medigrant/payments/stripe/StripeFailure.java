package com.medigrant.payments.stripe;

// A Stripe API call failed. Thrown unchecked, so a caller can map it to a 502 or let the webhook be sent again.
public class StripeFailure extends RuntimeException {

    // Wraps the underlying error, and keeps its message.
    public StripeFailure(Throwable cause) {
        super("Stripe request failed: " + cause.getMessage(), cause);
    }
}
