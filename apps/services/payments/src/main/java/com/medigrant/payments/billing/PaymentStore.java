package com.medigrant.payments.billing;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

// One row per Stripe invoice, with a history row for every change. Call these inside a transaction.
@Component
public class PaymentStore {

    private final JdbcClient jdbc;

    // Spring passes in the database client.
    public PaymentStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // An invoice's current state. Used for refunds, which arrive after the payment is recorded.
    public Optional<PaymentRecord> find(String stripeInvoiceId) {
        return jdbc.sql("SELECT stripe_invoice_id, hospital_id, status, amount_cents, currency, paid_at, version"
                        + " FROM payments WHERE stripe_invoice_id = :id")
                .param("id", stripeInvoiceId)
                .query((rs, n) -> new PaymentRecord(
                        rs.getString("stripe_invoice_id"),
                        rs.getString("hospital_id"),
                        rs.getString("status"),
                        rs.getInt("amount_cents"),
                        rs.getString("currency"),
                        rs.getTimestamp("paid_at") == null ? null : rs.getTimestamp("paid_at").toInstant(),
                        rs.getLong("version")))
                .optional();
    }

    // Records the invoice, or updates it if it is already known. Returns the new version.
    public long upsert(PaymentRecord payment, String paymentIntentId, String eventId, String updatedBy) {
        long version = jdbc.sql("""
                        INSERT INTO payments (stripe_invoice_id, hospital_id, stripe_payment_intent_id, amount_cents, currency,
                          status, paid_at, event_id, updated_by)
                        VALUES (:invoice, :hospital, :intent, :amount, :currency, :status, :paidAt, :eventId, :updatedBy)
                        ON CONFLICT (stripe_invoice_id) DO UPDATE SET
                          status = EXCLUDED.status, paid_at = EXCLUDED.paid_at, amount_cents = EXCLUDED.amount_cents,
                          stripe_payment_intent_id = COALESCE(EXCLUDED.stripe_payment_intent_id, payments.stripe_payment_intent_id),
                          currency = EXCLUDED.currency,
                          version = payments.version + 1, event_id = EXCLUDED.event_id, updated_by = EXCLUDED.updated_by,
                          updated_at = now()
                        RETURNING version""")
                .param("invoice", payment.stripeInvoiceId())
                .param("hospital", payment.hospitalId())
                .param("intent", paymentIntentId)
                .param("amount", payment.amountCents())
                .param("currency", payment.currency())
                .param("status", payment.status())
                .param("paidAt", payment.paidAt() == null ? null : Timestamp.from(payment.paidAt()))
                .param("eventId", eventId)
                .param("updatedBy", updatedBy)
                .query(Long.class)
                .single();
        jdbc.sql("""
                        INSERT INTO payment_history (stripe_invoice_id, status, amount_cents, event_id, updated_by)
                        VALUES (:invoice, :status, :amount, :eventId, :updatedBy)""")
                .param("invoice", payment.stripeInvoiceId())
                .param("status", payment.status())
                .param("amount", payment.amountCents())
                .param("eventId", eventId)
                .param("updatedBy", updatedBy)
                .update();
        return version;
    }

    // Marks a payment refunded. Only a change in status is recorded.
    public long markRefunded(PaymentRecord payment, String eventId, String updatedBy) {
        return upsert(new PaymentRecord(payment.stripeInvoiceId(), payment.hospitalId(), "refunded",
                payment.amountCents(), payment.currency(), payment.paidAt(), payment.version()), null, eventId, updatedBy);
    }

    // One invoice payment, as stored. The version is its change counter.
    public record PaymentRecord(String stripeInvoiceId, String hospitalId, String status, int amountCents,
                                String currency, Instant paidAt, long version) {}
}
