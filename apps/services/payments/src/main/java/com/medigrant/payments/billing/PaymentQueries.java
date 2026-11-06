package com.medigrant.payments.billing;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

// Read queries for the billing pages, and the one write that records a hospital's admin email at sign-up.
@Component
public class PaymentQueries {

    // The shape the billing pages receive. id is the Stripe invoice id, so the page links keep working.
    public record PaymentView(String id, String hospitalId, int amountCents, String currency, String status,
                              Instant paidAt, Instant createdAt) {}

    private static final String COLUMNS =
            "stripe_invoice_id AS id, hospital_id, amount_cents, currency, status, paid_at, created_at";

    private final JdbcClient jdbc;

    // Spring passes in the database client.
    public PaymentQueries(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // One hospital's payments, newest first.
    public List<PaymentView> forHospital(String hospitalId, int limit) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM payments WHERE hospital_id = :h ORDER BY created_at DESC LIMIT :n")
                .param("h", hospitalId)
                .param("n", limit)
                .query(PaymentQueries::map)
                .list();
    }

    // Every hospital's payments, newest first. For the platform owner only.
    public List<PaymentView> all(int limit) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM payments ORDER BY created_at DESC LIMIT :n")
                .param("n", limit)
                .query(PaymentQueries::map)
                .list();
    }

    // The latest payment for each of the given hospitals. A hospital with no payments is not in the map.
    public Map<String, PaymentView> latestFor(List<String> hospitalIds) {
        Map<String, PaymentView> latest = new HashMap<>();
        if (hospitalIds.isEmpty()) return latest;
        List<PaymentView> rows = jdbc.sql("""
                        SELECT DISTINCT ON (hospital_id) stripe_invoice_id AS id, hospital_id, amount_cents, currency, status,
                               paid_at, created_at
                        FROM payments WHERE hospital_id IN (:ids)
                        ORDER BY hospital_id, created_at DESC""")
                .param("ids", hospitalIds)
                .query(PaymentQueries::map)
                .list();
        for (PaymentView row : rows) latest.put(row.hospitalId(), row);
        return latest;
    }

    // Whether this invoice belongs to this hospital. Checked before a receipt is released.
    public boolean belongsTo(String invoiceId, String hospitalId) {
        return jdbc.sql("SELECT COUNT(*) FROM payments WHERE stripe_invoice_id = :id AND hospital_id = :h")
                .param("id", invoiceId)
                .param("h", hospitalId)
                .query(Long.class)
                .single() > 0;
    }

    // Active Pro subscriptions, for the owner's recurring revenue figure.
    public long activeProSubscriptions() {
        return jdbc.sql("SELECT COUNT(*) FROM subscriptions WHERE plan = 'pro' AND status = 'active'")
                .query(Long.class)
                .single();
    }

    // The admin email the hospital signed up with, when we have it.
    public Optional<String> adminEmail(String hospitalId) {
        return jdbc.sql("SELECT admin_email FROM subscriptions WHERE hospital_id = :h AND admin_email IS NOT NULL")
                .param("h", hospitalId)
                .query(String.class)
                .optional();
    }

    // Written at sign-up, from the setup token the API issued. Stripe uses it for receipts.
    public void rememberAdminEmail(String hospitalId, String adminEmail) {
        jdbc.sql("UPDATE subscriptions SET admin_email = :email WHERE hospital_id = :h")
                .param("email", adminEmail)
                .param("h", hospitalId)
                .update();
    }

    // Turns one database row into a PaymentView.
    private static PaymentView map(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        Timestamp paidAt = rs.getTimestamp("paid_at");
        return new PaymentView(
                rs.getString("id"),
                rs.getString("hospital_id"),
                rs.getInt("amount_cents"),
                rs.getString("currency"),
                rs.getString("status"),
                paidAt == null ? null : paidAt.toInstant(),
                rs.getTimestamp("created_at").toInstant());
    }
}
