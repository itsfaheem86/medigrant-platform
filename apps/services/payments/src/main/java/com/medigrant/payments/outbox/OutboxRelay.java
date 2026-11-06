package com.medigrant.payments.outbox;

import com.medigrant.payments.config.PaymentsProperties;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import software.amazon.awssdk.services.sqs.SqsClient;
import software.amazon.awssdk.services.sqs.model.SendMessageRequest;

// Publishes outbox messages to their queue. Safe to run in several replicas: the claim uses SKIP LOCKED, so two replicas
// never take the same row. A message can be published twice (if marking it sent fails). The consumers skip an id they have
// already handled, so a repeat is harmless.
@Component
public class OutboxRelay {

    private static final Logger log = LoggerFactory.getLogger(OutboxRelay.class);
    private static final int BATCH = 20;
    // A claimed row is hidden from other replicas for this long, so a crash mid-batch brings the rows back.
    private static final int LEASE_SECONDS = 60;

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final SqsClient sqs;
    private final PaymentsProperties props;

    // Spring passes in the database, transactions, the queue client and the settings.
    public OutboxRelay(JdbcClient jdbc, TransactionTemplate tx, SqsClient sqs, PaymentsProperties props) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.sqs = sqs;
        this.props = props;
    }

    // Runs on a timer. Claims the rows that are due, then publishes each one.
    @Scheduled(fixedDelayString = "${payments.outbox-poll-ms:2000}")
    public void run() {
        List<Due> due;
        try {
            due = claim();
        } catch (RuntimeException e) {
            log.error("Outbox claim failed: {}", e.getMessage());
            return;
        }
        for (Due row : due) {
            publish(row);
        }
    }

    // Claims due rows by pushing their next attempt time back, so another replica does not pick them up too.
    private List<Due> claim() {
        return tx.execute(status -> jdbc.sql("""
                        UPDATE outbox SET next_attempt_at = now() + make_interval(secs => :lease)
                        WHERE id IN (
                          SELECT id FROM outbox
                          WHERE status = 'pending' AND next_attempt_at <= now()
                          ORDER BY created_at
                          LIMIT :batch
                          FOR UPDATE SKIP LOCKED)
                        RETURNING id, destination, body::text AS body""")
                .param("lease", LEASE_SECONDS)
                .param("batch", BATCH)
                .query((rs, n) -> new Due(rs.getString("id"), rs.getString("destination"), rs.getString("body")))
                .list());
    }

    // Sends one row to the queue its destination names.
    private void publish(Due row) {
        String queueUrl = "notifications".equals(row.destination())
                ? props.sqs().notificationsQueueUrl()
                : props.sqs().billingQueueUrl();
        try {
            sqs.sendMessage(SendMessageRequest.builder().queueUrl(queueUrl).messageBody(row.body()).build());
        } catch (RuntimeException e) {
            log.error("Publish of outbox message {} to {} failed: {}", row.id(), row.destination(), e.getMessage());
            markFailed(row.id(), e.getMessage());
            return;
        }
        try {
            tx.executeWithoutResult(status -> jdbc.sql(
                            "UPDATE outbox SET status = 'sent', sent_at = now(), last_error = NULL WHERE id = :id")
                    .param("id", row.id())
                    .update());
        } catch (RuntimeException e) {
            log.error("Could not mark outbox message {} sent: {}", row.id(), e.getMessage());
        }
    }

    // Exponential backoff: 1 minute, then 2, 4, ... capped at one hour.
    private void markFailed(String id, String error) {
        String message = error == null ? "unknown error" : error;
        try {
            tx.executeWithoutResult(status -> jdbc.sql("""
                            UPDATE outbox SET attempts = attempts + 1,
                                              last_error = :error,
                                              next_attempt_at = now() + make_interval(secs => LEAST(60 * power(2, attempts), 3600))
                            WHERE id = :id""")
                    .param("error", message.substring(0, Math.min(500, message.length())))
                    .param("id", id)
                    .update());
        } catch (RuntimeException e) {
            log.error("Could not record failure of outbox message {}: {}", id, e.getMessage());
        }
    }

    // One outbox row that is due to be sent.
    private record Due(String id, String destination, String body) {}
}
