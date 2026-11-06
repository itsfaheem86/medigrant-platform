package com.medigrant.payments.config;

import java.util.Arrays;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

// The admin app calls this service with its session cookie. In production both sit on the same host, so no origin is
// needed; in development the admin app runs on its own port and is listed in CORS_ORIGINS, the same setting as the API's.
@Configuration
public class CorsConfig implements WebMvcConfigurer {

    private final String[] origins;

    // Reads the comma-separated list of allowed browser origins from the settings.
    public CorsConfig(@Value("${payments.cors-origins:}") String origins) {
        this.origins = Arrays.stream(origins.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toArray(String[]::new);
    }

    // Sets which browser origins may call which payment routes.
    @Override
    public void addCorsMappings(CorsRegistry registry) {
        // The patient's checkout and its return check are called from the patient site and from the chat widget on any hospital's own site.
        // It takes no cookie: the payment token in the body is the proof. Registered first, so it wins over the rule below.
        registry.addMapping("/api/payments/bookings/**")
                .allowedOrigins("*")
                .allowedMethods("POST")
                .allowCredentials(false);
        if (origins.length == 0) return;
        registry.addMapping("/api/payments/**")
                .allowedOrigins(origins)
                .allowedMethods("GET", "POST")
                .allowCredentials(true);
    }
}
