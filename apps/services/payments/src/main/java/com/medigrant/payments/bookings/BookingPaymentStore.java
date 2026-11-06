package com.medigrant.payments.bookings;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

// Booking payments: one row per booking with a fee, by card or in cash, with the platform's fee on it.
@Component
public class BookingPaymentStore {

    // One booking's payment, as stored. platformFeeCents is Medigrant's cut, and feeInvoiceId is set once a cash fee is billed.
    public record BookingPayment(String bookingId, String hospitalId, String method, String status, int amountCents,
                                 String currency, int platformFeeCents, String plan, String checkoutSessionId,
                                 String checkoutUrl, Instant checkoutExpiresAt, String paymentIntentId,
                                 String recordedBy, Instant paidAt, String feeInvoiceId, Instant createdAt) {}

    // The cash fees of one hospital, month and currency that have not been invoiced yet.
    public record UninvoicedFees(String hospitalId, String period, String currency, int amountCents, int bookingCount) {}

    private final JdbcClient jdbc;

    // Spring passes in the database client.
    public BookingPaymentStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // The payment for one booking, if there is one.
    public Optional<BookingPayment> find(String bookingId) {
        return jdbc.sql("SELECT * FROM booking_payments WHERE booking_id = :b")
                .param("b", bookingId)
                .query(BookingPaymentStore::map)
                .optional();
    }

    // Locks the row for the rest of the transaction, so two requests for the same booking take turns.
    public Optional<BookingPayment> findForUpdate(String bookingId) {
        return jdbc.sql("SELECT * FROM booking_payments WHERE booking_id = :b FOR UPDATE")
                .param("b", bookingId)
                .query(BookingPaymentStore::map)
                .optional();
    }

    // The payment linked to a Stripe payment intent, if there is one.
    public Optional<BookingPayment> findByPaymentIntent(String paymentIntentId) {
        return jdbc.sql("SELECT * FROM booking_payments WHERE payment_intent_id = :p")
                .param("p", paymentIntentId)
                .query(BookingPaymentStore::map)
                .optional();
    }

    // The hospital's booking payments, newest first.
    public List<BookingPayment> forHospital(String hospitalId, int limit) {
        return jdbc.sql("SELECT * FROM booking_payments WHERE hospital_id = :h ORDER BY created_at DESC LIMIT :n")
                .param("h", hospitalId)
                .param("n", limit)
                .query(BookingPaymentStore::map)
                .list();
    }

    // A card checkout was opened for the booking. An earlier pending row (an expired page) is replaced.
    public void savePendingCard(String bookingId, String hospitalId, int amountCents, String currency, int feeCents,
                                String plan, String sessionId, String url, Instant expiresAt) {
        jdbc.sql("""
                        INSERT INTO booking_payments (booking_id, hospital_id, method, status, amount_cents, currency,
                            platform_fee_cents, plan, checkout_session_id, checkout_url, checkout_expires_at, recorded_by)
                        VALUES (:b, :h, 'card', 'pending', :amount, :currency, :fee, :plan, :session, :url, :expires,
                            'checkout')
                        ON CONFLICT (booking_id) DO UPDATE SET
                            method = 'card', status = 'pending', amount_cents = :amount, currency = :currency,
                            platform_fee_cents = :fee, plan = :plan, checkout_session_id = :session, checkout_url = :url,
                            checkout_expires_at = :expires, updated_at = now()
                        WHERE booking_payments.status IN ('pending', 'expired')""")
                .param("b", bookingId)
                .param("h", hospitalId)
                .param("amount", amountCents)
                .param("currency", currency)
                .param("fee", feeCents)
                .param("plan", plan)
                .param("session", sessionId)
                .param("url", url)
                .param("expires", Timestamp.from(expiresAt))
                .update();
    }

    // Cash taken at the desk. Returns false when the booking was already paid.
    public boolean recordCash(String bookingId, String hospitalId, int amountCents, String currency, int feeCents,
                              String plan, String staffId) {
        int changed = jdbc.sql("""
                        INSERT INTO booking_payments (booking_id, hospital_id, method, status, amount_cents, currency,
                            platform_fee_cents, plan, recorded_by, paid_at)
                        VALUES (:b, :h, 'cash', 'paid', :amount, :currency, :fee, :plan, :staff, now())
                        ON CONFLICT (booking_id) DO UPDATE SET
                            method = 'cash', status = 'paid', amount_cents = :amount, currency = :currency,
                            platform_fee_cents = :fee, plan = :plan, recorded_by = :staff, paid_at = now(),
                            checkout_url = NULL, updated_at = now()
                        WHERE booking_payments.status IN ('pending', 'expired')""")
                .param("b", bookingId)
                .param("h", hospitalId)
                .param("amount", amountCents)
                .param("currency", currency)
                .param("fee", feeCents)
                .param("plan", plan)
                .param("staff", staffId)
                .update();
        return changed > 0;
    }

    // Stripe confirmed the card payment. Returns false when it was already recorded.
    public boolean markCardPaid(String bookingId, String paymentIntentId, Instant paidAt, String eventId) {
        return jdbc.sql("""
                        UPDATE booking_payments
                        SET status = 'paid', payment_intent_id = :pi, paid_at = :paid, event_id = :event,
                            recorded_by = 'stripe:webhook', checkout_url = NULL, updated_at = now()
                        WHERE booking_id = :b AND status IN ('pending', 'expired')""")
                .param("b", bookingId)
                .param("pi", paymentIntentId)
                .param("paid", Timestamp.from(paidAt))
                .param("event", eventId)
                .update() > 0;
    }

    // Marks a pending payment as expired, and clears its checkout link.
    public void markExpired(String sessionId) {
        jdbc.sql("UPDATE booking_payments SET status = 'expired', checkout_url = NULL, updated_at = now()"
                        + " WHERE checkout_session_id = :s AND status = 'pending'")
                .param("s", sessionId)
                .update();
    }

    // Marks a paid payment as refunded. Returns false if it was not in the paid state.
    public boolean markRefunded(String bookingId, String eventId) {
        return jdbc.sql("UPDATE booking_payments SET status = 'refunded', event_id = :event, updated_at = now()"
                        + " WHERE booking_id = :b AND status = 'paid'")
                .param("b", bookingId)
                .param("event", eventId)
                .update() > 0;
    }

    // Cash fees not yet invoiced, grouped by hospital, month (UTC) and currency. Only months before `before`.
    public List<UninvoicedFees> uninvoicedCashFees(Instant before) {
        return jdbc.sql("""
                        SELECT hospital_id, to_char(paid_at AT TIME ZONE 'UTC', 'YYYY-MM') AS period, currency,
                               SUM(platform_fee_cents)::int AS amount, COUNT(*)::int AS bookings
                        FROM booking_payments
                        WHERE method = 'cash' AND status = 'paid' AND fee_invoice_id IS NULL AND platform_fee_cents > 0
                          AND paid_at < :before
                        GROUP BY hospital_id, period, currency
                        ORDER BY hospital_id, period""")
                .param("before", Timestamp.from(before))
                .query((rs, n) -> new UninvoicedFees(rs.getString("hospital_id"), rs.getString("period"),
                        rs.getString("currency"), rs.getInt("amount"), rs.getInt("bookings")))
                .list();
    }

    // Links the month's cash fees to the invoice that billed them, and records the invoice.
    public void recordFeeInvoice(UninvoicedFees fees, String invoiceId, Instant before) {
        jdbc.sql("""
                        INSERT INTO fee_invoices (stripe_invoice_id, hospital_id, period, currency, amount_cents, booking_count)
                        VALUES (:inv, :h, :period, :currency, :amount, :count) ON CONFLICT DO NOTHING""")
                .param("inv", invoiceId)
                .param("h", fees.hospitalId())
                .param("period", fees.period())
                .param("currency", fees.currency())
                .param("amount", fees.amountCents())
                .param("count", fees.bookingCount())
                .update();
        jdbc.sql("""
                        UPDATE booking_payments SET fee_invoice_id = :inv, updated_at = now()
                        WHERE hospital_id = :h AND currency = :currency AND method = 'cash' AND status = 'paid'
                          AND fee_invoice_id IS NULL AND paid_at < :before
                          AND to_char(paid_at AT TIME ZONE 'UTC', 'YYYY-MM') = :period""")
                .param("inv", invoiceId)
                .param("h", fees.hospitalId())
                .param("currency", fees.currency())
                .param("before", Timestamp.from(before))
                .param("period", fees.period())
                .update();
    }

    // Platform fee totals per hospital, for the owner: collected on card payments, and on cash (invoiced or not yet).
    public List<java.util.Map<String, Object>> feeTotals() {
        return jdbc.sql("""
                        SELECT hospital_id, currency,
                               COUNT(*) FILTER (WHERE status = 'paid')::int AS paid_bookings,
                               COALESCE(SUM(amount_cents) FILTER (WHERE status = 'paid'), 0)::bigint AS volume_cents,
                               COALESCE(SUM(platform_fee_cents) FILTER (WHERE status = 'paid' AND method = 'card'), 0)::bigint
                                   AS card_fees_cents,
                               COALESCE(SUM(platform_fee_cents) FILTER (WHERE status = 'paid' AND method = 'cash'
                                   AND fee_invoice_id IS NOT NULL), 0)::bigint AS cash_fees_invoiced_cents,
                               COALESCE(SUM(platform_fee_cents) FILTER (WHERE status = 'paid' AND method = 'cash'
                                   AND fee_invoice_id IS NULL), 0)::bigint AS cash_fees_owed_cents
                        FROM booking_payments
                        GROUP BY hospital_id, currency
                        ORDER BY hospital_id""")
                .query((rs, n) -> {
                    var row = new java.util.LinkedHashMap<String, Object>();
                    row.put("hospitalId", rs.getString("hospital_id"));
                    row.put("currency", rs.getString("currency"));
                    row.put("paidBookings", rs.getInt("paid_bookings"));
                    row.put("volumeCents", rs.getLong("volume_cents"));
                    row.put("cardFeesCents", rs.getLong("card_fees_cents"));
                    row.put("cashFeesInvoicedCents", rs.getLong("cash_fees_invoiced_cents"));
                    row.put("cashFeesOwedCents", rs.getLong("cash_fees_owed_cents"));
                    return (java.util.Map<String, Object>) row;
                })
                .list();
    }

    // Turns one database row into a BookingPayment.
    private static BookingPayment map(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new BookingPayment(
                rs.getString("booking_id"),
                rs.getString("hospital_id"),
                rs.getString("method"),
                rs.getString("status"),
                rs.getInt("amount_cents"),
                rs.getString("currency"),
                rs.getInt("platform_fee_cents"),
                rs.getString("plan"),
                rs.getString("checkout_session_id"),
                rs.getString("checkout_url"),
                instant(rs.getTimestamp("checkout_expires_at")),
                rs.getString("payment_intent_id"),
                rs.getString("recorded_by"),
                instant(rs.getTimestamp("paid_at")),
                rs.getString("fee_invoice_id"),
                instant(rs.getTimestamp("created_at")));
    }

    // Converts a database time, keeping null as null.
    private static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }
}
