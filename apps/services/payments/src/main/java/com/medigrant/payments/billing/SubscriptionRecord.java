package com.medigrant.payments.billing;

import java.time.Instant;

// This service's record of one hospital's subscription. Stripe is the source of truth, and this is our copy of it.
public final class SubscriptionRecord {

    private final String hospitalId;
    private String plan;
    private String status;
    private String stripeCustomerId;
    private String stripeSubscriptionId;
    private Instant currentPeriodEnd;
    private boolean cancelAtPeriodEnd;
    private long version;

    public SubscriptionRecord(String hospitalId, String plan, String status, String stripeCustomerId,
                              String stripeSubscriptionId, Instant currentPeriodEnd, boolean cancelAtPeriodEnd, long version) {
        this.hospitalId = hospitalId;
        this.plan = plan;
        this.status = status;
        this.stripeCustomerId = stripeCustomerId;
        this.stripeSubscriptionId = stripeSubscriptionId;
        this.currentPeriodEnd = currentPeriodEnd;
        this.cancelAtPeriodEnd = cancelAtPeriodEnd;
        this.version = version;
    }

    public String hospitalId() { return hospitalId; }
    public String plan() { return plan; }
    public String status() { return status; }
    public String stripeCustomerId() { return stripeCustomerId; }
    public String stripeSubscriptionId() { return stripeSubscriptionId; }
    public Instant currentPeriodEnd() { return currentPeriodEnd; }
    public boolean cancelAtPeriodEnd() { return cancelAtPeriodEnd; }
    public long version() { return version; }

    public void setPlan(String plan) { this.plan = plan; }
    public void setStatus(String status) { this.status = status; }
    public void setStripeCustomerId(String stripeCustomerId) { this.stripeCustomerId = stripeCustomerId; }
    public void setStripeSubscriptionId(String stripeSubscriptionId) { this.stripeSubscriptionId = stripeSubscriptionId; }
    public void setCurrentPeriodEnd(Instant currentPeriodEnd) { this.currentPeriodEnd = currentPeriodEnd; }
    public void setCancelAtPeriodEnd(boolean cancelAtPeriodEnd) { this.cancelAtPeriodEnd = cancelAtPeriodEnd; }
    void setVersion(long version) { this.version = version; }

    // True while the subscription is active or past due. Both still count as live.
    public boolean isLive() {
        return "active".equals(status) || "past_due".equals(status);
    }
}
