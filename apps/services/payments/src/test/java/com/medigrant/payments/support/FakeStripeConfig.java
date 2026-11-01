package com.medigrant.payments.support;

import tools.jackson.databind.ObjectMapper;
import com.medigrant.payments.config.PaymentsProperties;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

@TestConfiguration
public class FakeStripeConfig {

    @Bean
    @Primary
    public FakeStripe fakeStripe(PaymentsProperties props, ObjectMapper mapper) {
        return new FakeStripe(props, mapper);
    }
}
