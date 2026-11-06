package com.medigrant.payments.billing;

import tools.jackson.databind.JsonNode;
import com.medigrant.payments.stripe.StripeFailure;
import com.medigrant.payments.stripe.StripeGateway;
import com.medigrant.payments.stripe.StripeJson;
import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

// Safety net for a missed final webhook. Finds subscriptions set to cancel whose paid period ended more than a day ago,
// asks Stripe for the real state, and brings our record in line. It never downgrades on a guess: if Stripe says the
// subscription is still running, the record is corrected the other way. Runs an hour after start, then hourly.
@Component
public class SubscriptionExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(SubscriptionExpiryJob.class);
    static final Duration GRACE = Duration.ofDays(1);
    static final String UPDATED_BY = "system:expiry-check";

    private final SubscriptionStore subscriptions;
    private final BillingEventProcessor processor;
    private final StripeGateway stripe;
    private final TransactionTemplate tx;
    private final JdbcClient jdbc;

    // Arbitrary and fixed: the same key in every replica is what makes the lock shared.
    private static final long LOCK_KEY = 7_311_002L;

    public SubscriptionExpiryJob(SubscriptionStore subscriptions, BillingEventProcessor processor, StripeGateway stripe,
                                 TransactionTemplate tx, JdbcClient jdbc) {
        this.subscriptions = subscriptions;
        this.processor = processor;
        this.stripe = stripe;
        this.tx = tx;
        this.jdbc = jdbc;
    }

    // Runs on a timer. Failures are caught here, so the next run still happens.
    @Scheduled(initialDelayString = "${payments.expiry.initial-delay-ms:60000}",
            fixedDelayString = "${payments.expiry.interval-ms:3600000}")
    public void run() {
        try {
            // Every replica runs this timer. A transaction-scoped advisory lock lets one of them do the check, while the
            // others see the lock is taken and skip. The lock ends with the transaction.
            Integer fixed = tx.execute(status -> {
                Boolean locked = jdbc.sql("SELECT pg_try_advisory_xact_lock(:key)")
                        .param("key", LOCK_KEY)
                        .query(Boolean.class)
                        .single();
                if (!Boolean.TRUE.equals(locked)) return null;
                return reconcile(Instant.now());
            });
            if (fixed != null && fixed > 0) log.info("Reconciled {} lapsed subscription(s) with Stripe", fixed);
        } catch (RuntimeException e) {
            log.warn("Lapsed subscription check skipped: {}", e.getMessage());
        }
    }

    // Returns how many subscriptions were corrected. Stripe is only called when there is something to check.
    public int reconcile(Instant now) {
        var lapsed = subscriptions.findLapsed(now.minus(GRACE));
        int fixed = 0;
        for (var row : lapsed) {
            JsonNode remote;
            try {
                remote = stripe.retrieveSubscription(row.stripeSubscriptionId());
            } catch (StripeFailure e) {
                log.warn("Could not check subscription {}: {}", row.stripeSubscriptionId(), e.getMessage());
                continue;
            }
            String stripeStatus = remote.path("status").asText();
            boolean ended = stripeStatus.equals("canceled") || stripeStatus.equals("incomplete_expired");
            tx.executeWithoutResult(s -> {
                if (ended) {
                    row.setPlan("free");
                    row.setStatus("canceled");
                    row.setCancelAtPeriodEnd(false);
                } else {
                    row.setStatus(StripeJson.mapSubscriptionStatus(stripeStatus));
                    row.setCancelAtPeriodEnd(remote.path("cancel_at_period_end").asBoolean(false));
                    row.setCurrentPeriodEnd(StripeJson.periodEndOf(remote));
                }
                processor.saveChange(row, null, UPDATED_BY, false);
            });
            fixed += 1;
        }
        return fixed;
    }
}
