package com.medigrant.payments.billing;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

// Stripe's events, with their outcomes. A redelivery of an event that was already applied, ignored, or resolved is a
// duplicate, and must not run again.
@Component
public class WebhookEventStore {

    private final JdbcClient jdbc;

    // Spring passes in the database client.
    public WebhookEventStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // Records a new event before it is applied. Returns "duplicate" if it was settled before, or "process" otherwise.
    // A failed event that Stripe sends again is processed again, and its attempts go up.
    public String claim(String stripeEventId, String eventType, String payloadJson) {
        Optional<String> existing = jdbc.sql("SELECT status FROM webhook_events WHERE stripe_event_id = :id")
                .param("id", stripeEventId)
                .query(String.class)
                .optional();
        if (existing.isPresent()) {
            String status = existing.get();
            if (status.equals("applied") || status.equals("ignored") || status.equals("resolved")) return "duplicate";
            jdbc.sql("UPDATE webhook_events SET status = 'received', attempts = attempts + 1 WHERE stripe_event_id = :id")
                    .param("id", stripeEventId)
                    .update();
            return "process";
        }
        jdbc.sql("""
                        INSERT INTO webhook_events (stripe_event_id, event_type, status, attempts, payload)
                        VALUES (:id, :type, 'received', 1, CAST(:payload AS jsonb))""")
                .param("id", stripeEventId)
                .param("type", eventType)
                .param("payload", payloadJson)
                .update();
        return "process";
    }

    // Stores how processing an event ended, with any error shortened to fit.
    public void markOutcome(String stripeEventId, String status, String error) {
        jdbc.sql("UPDATE webhook_events SET status = :status, error = :error, processed_at = now() WHERE stripe_event_id = :id")
                .param("status", status)
                .param("error", truncate(error))
                .param("id", stripeEventId)
                .update();
    }

    // Returns the number of attempts so far. The first failure is what raises an alert.
    public int markFailed(String stripeEventId, String error) {
        return jdbc.sql("""
                        UPDATE webhook_events SET status = 'failed', error = :error, processed_at = now()
                        WHERE stripe_event_id = :id RETURNING attempts""")
                .param("error", truncate(error))
                .param("id", stripeEventId)
                .query(Integer.class)
                .single();
    }

    // The stored event, with its payload as JSON text. Used to run a failed event again.
    public Optional<Map<String, Object>> find(String stripeEventId) {
        return jdbc.sql("SELECT stripe_event_id, event_type, status, attempts, error, payload::text AS payload"
                        + " FROM webhook_events WHERE stripe_event_id = :id")
                .param("id", stripeEventId)
                .query(WebhookEventStore::summary)
                .optional();
    }

    // Events that did not apply cleanly: a failure, or a second live subscription waiting for a decision.
    public List<Map<String, Object>> needingAttention() {
        return jdbc.sql("""
                        SELECT stripe_event_id, event_type, status, attempts, error, received_at, processed_at
                        FROM webhook_events
                        WHERE status IN ('failed', 'review') AND resolved_at IS NULL
                        ORDER BY received_at DESC
                        LIMIT 100""")
                .query(WebhookEventStore::summary)
                .list();
    }

    // Turns one event row into the fields shown to the owner.
    private static Map<String, Object> summary(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        var row = new java.util.LinkedHashMap<String, Object>();
        row.put("stripeEventId", rs.getString("stripe_event_id"));
        row.put("eventType", rs.getString("event_type"));
        row.put("status", rs.getString("status"));
        row.put("attempts", rs.getInt("attempts"));
        row.put("error", rs.getString("error"));
        if (hasColumn(rs, "payload")) row.put("payload", rs.getString("payload"));
        return row;
    }

    // True if the query returned a column with this name.
    private static boolean hasColumn(java.sql.ResultSet rs, String name) {
        try {
            rs.findColumn(name);
            return true;
        } catch (java.sql.SQLException e) {
            return false;
        }
    }

    // Marks an event as resolved, and records who did it and when.
    public void resolve(String stripeEventId, String resolvedBy) {
        jdbc.sql("UPDATE webhook_events SET status = 'resolved', resolved_at = now(), resolved_by = :by WHERE stripe_event_id = :id")
                .param("by", resolvedBy)
                .param("id", stripeEventId)
                .update();
    }

    // Cuts an error message down to 500 characters.
    private static String truncate(String value) {
        if (value == null) return null;
        return value.length() > 500 ? value.substring(0, 500) : value;
    }
}
