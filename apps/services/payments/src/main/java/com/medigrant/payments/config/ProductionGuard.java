package com.medigrant.payments.config;

import jakarta.annotation.PostConstruct;
import java.util.ArrayList;
import java.util.List;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

// Refuses to start in the prod profile with settings that would make payments fail silently: a missing Stripe key or
// webhook secret, no internal key, or a queue that points at local ElasticMQ.
@Component
@Profile("prod")
public class ProductionGuard {

    private final PaymentsProperties props;

    public ProductionGuard(PaymentsProperties props) {
        this.props = props;
    }

    @PostConstruct
    void check() {
        List<String> problems = new ArrayList<>();
        if (blank(props.stripe().secretKey())) problems.add("STRIPE_SECRET_KEY");
        if (blank(props.stripe().webhookSecret())) problems.add("STRIPE_WEBHOOK_SECRET");
        if (blank(props.stripe().proPriceId())) problems.add("STRIPE_PRO_PRICE_ID");
        if (blank(props.jwtSecret())) problems.add("JWT_SECRET");
        if (blank(props.sqs().accessQueueUrl())) problems.add("ACCESS_QUEUE_URL");
        if (blank(props.sqs().notificationsQueueUrl())) problems.add("NOTIFICATIONS_QUEUE_URL");
        if (blank(props.sqs().billingQueueUrl())) problems.add("BILLING_QUEUE_URL");
        if (!blank(props.sqs().endpoint())) problems.add("SQS_ENDPOINT must not be set (it points at local ElasticMQ)");
        if (!problems.isEmpty()) {
            throw new IllegalStateException("Refusing to start in production: " + String.join("; ", problems));
        }
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }
}
