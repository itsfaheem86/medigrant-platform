package com.medigrant.payments.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

// Settings for this service. Each one comes from an environment variable (see application.properties).
@ConfigurationProperties("payments")
public record PaymentsProperties(
        Stripe stripe,
        String appPublicUrl,
        String opsAlertEmail,
        // The same secret the API signs staff sessions with. This service checks those sessions itself.
        String jwtSecret,
        // The monthly price of Pro, in cents. Used for the owner's recurring revenue figure.
        int proPriceCents,
        Sqs sqs,
        // The platform's cut of each paid booking, per plan.
        Fees fees) {

    public record Stripe(String secretKey, String webhookSecret, String proPriceId) {}

    // Basis points (500 = 5%) plus a fixed amount in cents, for each plan.
    public record Fees(int freeBps, int freeFixedCents, int proBps, int proFixedCents) {}

    public record Sqs(String region, String endpoint, String notificationsQueueUrl, String billingQueueUrl,
                      String accessQueueUrl) {}
}
