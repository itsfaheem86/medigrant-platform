package com.medigrant.payments.stripe;

import tools.jackson.databind.JsonNode;
import java.time.Instant;

// Reads Stripe objects as JSON, so the same code works whichever API version an event was sent with. Stripe moved
// some fields between versions, so each reader checks the older place first, then the newer one.
public final class StripeJson {

    // Only static helpers here, so this class is never created.
    private StripeJson() {}

    // An id that is either a plain string or an object with an "id" field.
    public static String idOf(JsonNode value) {
        if (value == null || value.isNull() || value.isMissingNode()) return null;
        if (value.isTextual()) return value.asText();
        if (value.isObject() && value.hasNonNull("id")) return value.get("id").asText();
        return null;
    }

    // The subscription ID on an invoice, from either place Stripe may put it.
    public static String subscriptionOfInvoice(JsonNode invoice) {
        JsonNode direct = invoice.get("subscription");
        if (direct != null && !direct.isNull()) return idOf(direct);
        return idOf(invoice.path("parent").path("subscription_details").path("subscription"));
    }

    // The payment intent ID on an invoice.
    public static String paymentIntentOfInvoice(JsonNode invoice) {
        return idOf(invoice.get("payment_intent"));
    }

    // The invoice ID on a charge.
    public static String invoiceOfCharge(JsonNode charge) {
        return idOf(charge.get("invoice"));
    }

    // The end of the paid period. Older API versions have it on the subscription, newer ones on the item.
    public static Instant periodEndOf(JsonNode subscription) {
        JsonNode direct = subscription.get("current_period_end");
        if (direct != null && direct.isNumber()) return Instant.ofEpochSecond(direct.asLong());
        JsonNode item = subscription.path("items").path("data").path(0).path("current_period_end");
        return item.isNumber() ? Instant.ofEpochSecond(item.asLong()) : null;
    }

    // Stripe states mapped onto ours. Anything unrecognised stays incomplete until Stripe settles it.
    public static String mapSubscriptionStatus(String stripeStatus) {
        return switch (stripeStatus == null ? "" : stripeStatus) {
            case "active", "trialing" -> "active";
            case "past_due", "unpaid" -> "past_due";
            case "canceled", "incomplete_expired" -> "canceled";
            default -> "incomplete";
        };
    }
}
