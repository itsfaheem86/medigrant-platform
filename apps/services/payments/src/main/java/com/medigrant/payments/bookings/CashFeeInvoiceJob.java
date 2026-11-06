package com.medigrant.payments.bookings;

import com.medigrant.payments.billing.PaymentQueries;
import com.medigrant.payments.billing.SubscriptionStore;
import com.medigrant.payments.stripe.StripeFailure;
import com.medigrant.payments.stripe.StripeGateway;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

// Bills hospitals for the platform's fees on cash bookings: one Stripe invoice per hospital, month and currency, once the
// month is over. Card fees need no invoice, because Stripe takes them as each payment lands. Runs every few hours under a
// shared advisory lock, so one replica does the work. The owner can also run it now, including the current month.
@Component
public class CashFeeInvoiceJob {

    private static final Logger log = LoggerFactory.getLogger(CashFeeInvoiceJob.class);
    // Arbitrary and fixed: the same key in every replica is what makes the lock shared.
    private static final long LOCK_KEY = 7_311_003L;

    private final BookingPaymentStore payments;
    private final BookingPaymentService bookingPayments;
    private final SubscriptionStore subscriptions;
    private final PaymentQueries queries;
    private final StripeGateway stripe;
    private final TransactionTemplate tx;
    private final JdbcClient jdbc;

    public CashFeeInvoiceJob(BookingPaymentStore payments, BookingPaymentService bookingPayments,
                             SubscriptionStore subscriptions, PaymentQueries queries, StripeGateway stripe,
                             TransactionTemplate tx, JdbcClient jdbc) {
        this.payments = payments;
        this.bookingPayments = bookingPayments;
        this.subscriptions = subscriptions;
        this.queries = queries;
        this.stripe = stripe;
        this.tx = tx;
        this.jdbc = jdbc;
    }

    // The timed run. It bills months that have ended, and a failure waits for the next run.
    @Scheduled(initialDelayString = "${payments.fee-invoices.initial-delay-ms:300000}",
            fixedDelayString = "${payments.fee-invoices.interval-ms:21600000}")
    public void scheduled() {
        // Only months that have ended: the first moment of the current month, in UTC.
        Instant monthStart = YearMonth.now(ZoneOffset.UTC).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        try {
            var result = run(monthStart);
            if (result != null && (int) result.get("invoices") > 0) log.info("Sent {} platform fee invoice(s)", result.get("invoices"));
        } catch (RuntimeException e) {
            log.warn("Platform fee invoicing skipped: {}", e.getMessage());
        }
    }

    // Invoices every uninvoiced cash fee paid before `before`. Returns what was sent, or null when another replica holds
    // the lock. A hospital that fails (Stripe down, no email) is skipped and tried again next time.
    // One transaction holds the lock for the whole run. A retry after a crash is safe: Stripe's idempotency keys return
    // the invoice already created instead of a second one.
    public Map<String, Object> run(Instant before) {
        return tx.execute(status -> {
            Boolean locked = jdbc.sql("SELECT pg_try_advisory_xact_lock(:key)").param("key", LOCK_KEY)
                    .query(Boolean.class).single();
            if (!Boolean.TRUE.equals(locked)) return null;
            int sent = 0;
            int failed = 0;
            for (var group : payments.uninvoicedCashFees(before)) {
                try {
                    String customer = customerFor(group.hospitalId());
                    String invoiceId = stripe.invoicePlatformFees(customer, group.hospitalId(), group.period(),
                            group.currency(), group.amountCents(), group.bookingCount());
                    payments.recordFeeInvoice(group, invoiceId, before);
                    sent++;
                } catch (StripeFailure | ResponseStatusException | IllegalStateException e) {
                    failed++;
                    log.warn("Fee invoice for hospital {} ({}) not sent: {}", group.hospitalId(), group.period(), e.getMessage());
                }
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("invoices", sent);
            result.put("failed", failed);
            return result;
        });
    }

    // The hospital's Stripe customer. A Pro hospital already has one; a Free hospital gets one now, by its admin email.
    private String customerFor(String hospitalId) {
        var existing = subscriptions.findByHospital(hospitalId).map(r -> r.stripeCustomerId()).orElse(null);
        if (existing != null) return existing;
        String email = queries.adminEmail(hospitalId)
                .orElseThrow(() -> new IllegalStateException("No admin email on record to send the invoice to"));
        String created = stripe.createCustomer(hospitalId, email);
        bookingPayments.rememberCustomer(hospitalId, created);
        return created;
    }
}
