package com.medigrant.payments.billing;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

// Reads and writes subscriptions. Every change bumps the version and writes a history row, so the API can ignore an
// older event that arrives late, and so every change is on record. Call these inside a transaction.
@Component
public class SubscriptionStore {

    private static final String COLUMNS =
            "hospital_id, plan, status, stripe_customer_id, stripe_subscription_id, current_period_end, cancel_at_period_end, version";

    private final JdbcClient jdbc;

    // Spring passes in the database client.
    public SubscriptionStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // The hospital's subscription row, if it has one.
    public Optional<SubscriptionRecord> findByHospital(String hospitalId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM subscriptions WHERE hospital_id = :id")
                .param("id", hospitalId)
                .query(SubscriptionStore::map)
                .optional();
    }

    // The row linked to a Stripe subscription, if there is one.
    public Optional<SubscriptionRecord> findByStripeSubscription(String stripeSubscriptionId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM subscriptions WHERE stripe_subscription_id = :sid")
                .param("sid", stripeSubscriptionId)
                .query(SubscriptionStore::map)
                .optional();
    }

    // The two reads below lock the row until the caller's transaction ends, for code that reads a row and then saves it.
    // A second reader waits, then sees what the first one saved, so neither overwrites the other with an old copy.
    public Optional<SubscriptionRecord> findByHospitalForUpdate(String hospitalId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM subscriptions WHERE hospital_id = :id FOR UPDATE")
                .param("id", hospitalId)
                .query(SubscriptionStore::map)
                .optional();
    }

    public Optional<SubscriptionRecord> findByStripeSubscriptionForUpdate(String stripeSubscriptionId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM subscriptions WHERE stripe_subscription_id = :sid FOR UPDATE")
                .param("sid", stripeSubscriptionId)
                .query(SubscriptionStore::map)
                .optional();
    }

    // Subscriptions set to cancel whose paid period ended before the cutoff, for the lapsed-subscription check.
    public List<SubscriptionRecord> findLapsed(Instant cutoff) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM subscriptions"
                        + " WHERE cancel_at_period_end AND current_period_end < :cutoff AND stripe_subscription_id IS NOT NULL")
                .param("cutoff", Timestamp.from(cutoff))
                .query(SubscriptionStore::map)
                .list();
    }

    // A hospital starts on Free. The row is created the first time we need it.
    // A hospital signs up: the free subscription the sign-up flow starts, with the admin's email for receipts.
    // Does nothing when the hospital already has a record.
    public void registerHospital(String hospitalId, String adminEmail) {
        jdbc.sql("""
                        INSERT INTO subscriptions (hospital_id, plan, status, admin_email) VALUES (:id, 'free', 'active', :email)
                        ON CONFLICT (hospital_id) DO NOTHING""")
                .param("id", hospitalId)
                .param("email", adminEmail)
                .update();
    }

    // Adds a Free subscription for the hospital, unless it already has a row.
    public void ensureExists(String hospitalId) {
        jdbc.sql("""
                        INSERT INTO subscriptions (hospital_id, plan, status) VALUES (:id, 'free', 'active')
                        ON CONFLICT (hospital_id) DO NOTHING""")
                .param("id", hospitalId)
                .update();
    }

    // Writes the record, bumps its version, and writes a history row. eventId and updatedBy say what caused the change.
    public void save(SubscriptionRecord record, String eventId, String updatedBy) {
        long version = jdbc.sql("""
                        UPDATE subscriptions SET plan = :plan, status = :status,
                          stripe_customer_id = :customer, stripe_subscription_id = :subscription,
                          current_period_end = :periodEnd, cancel_at_period_end = :cancel,
                          version = version + 1, event_id = :eventId, updated_by = :updatedBy, updated_at = now()
                        WHERE hospital_id = :id
                        RETURNING version""")
                .param("plan", record.plan())
                .param("status", record.status())
                .param("customer", record.stripeCustomerId())
                .param("subscription", record.stripeSubscriptionId())
                .param("periodEnd", record.currentPeriodEnd() == null ? null : Timestamp.from(record.currentPeriodEnd()))
                .param("cancel", record.cancelAtPeriodEnd())
                .param("eventId", eventId)
                .param("updatedBy", updatedBy)
                .param("id", record.hospitalId())
                .query(Long.class)
                .single();
        record.setVersion(version);
        jdbc.sql("""
                        INSERT INTO subscription_history (hospital_id, plan, status, cancel_at_period_end, current_period_end,
                          stripe_subscription_id, event_id, updated_by)
                        VALUES (:id, :plan, :status, :cancel, :periodEnd, :subscription, :eventId, :updatedBy)""")
                .param("id", record.hospitalId())
                .param("plan", record.plan())
                .param("status", record.status())
                .param("cancel", record.cancelAtPeriodEnd())
                .param("periodEnd", record.currentPeriodEnd() == null ? null : Timestamp.from(record.currentPeriodEnd()))
                .param("subscription", record.stripeSubscriptionId())
                .param("eventId", eventId)
                .param("updatedBy", updatedBy)
                .update();
    }

    // Turns one database row into a SubscriptionRecord.
    static SubscriptionRecord map(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        Timestamp periodEnd = rs.getTimestamp("current_period_end");
        return new SubscriptionRecord(
                rs.getString("hospital_id"),
                rs.getString("plan"),
                rs.getString("status"),
                rs.getString("stripe_customer_id"),
                rs.getString("stripe_subscription_id"),
                periodEnd == null ? null : periodEnd.toInstant(),
                rs.getBoolean("cancel_at_period_end"),
                rs.getLong("version"));
    }
}
