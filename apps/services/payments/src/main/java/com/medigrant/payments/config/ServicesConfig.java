package com.medigrant.payments.config;

import com.stripe.StripeClient;
import java.net.URI;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.sqs.SqsClient;

// Creates the shared clients the service uses, such as Stripe's.
@Configuration
@EnableScheduling
@EnableConfigurationProperties(PaymentsProperties.class)
public class ServicesConfig {

    // Stripe calls need the key. Without it the client is still built, and each call fails with a clear message in the
    // Stripe service.
    @Bean
    public StripeClient stripeClient(PaymentsProperties props) {
        return new StripeClient(props.stripe().secretKey() == null ? "" : props.stripe().secretKey());
    }

    // Amazon SQS in AWS. With an endpoint set (local ElasticMQ), the client uses fixed credentials, because ElasticMQ
    // does not check them and local runs need no AWS login.
    @Bean
    public SqsClient sqsClient(PaymentsProperties props) {
        var sqs = props.sqs();
        var builder = SqsClient.builder().region(Region.of(sqs.region()));
        if (sqs.endpoint() != null && !sqs.endpoint().isBlank()) {
            builder.endpointOverride(URI.create(sqs.endpoint()))
                    .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create("local", "local")));
        }
        return builder.build();
    }
}
