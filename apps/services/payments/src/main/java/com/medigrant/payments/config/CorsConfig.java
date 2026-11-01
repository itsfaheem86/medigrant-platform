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

    public CorsConfig(@Value("${payments.cors-origins:}") String origins) {
        this.origins = Arrays.stream(origins.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toArray(String[]::new);
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        if (origins.length == 0) return;
        registry.addMapping("/api/payments/**")
                .allowedOrigins(origins)
                .allowedMethods("GET", "POST")
                .allowCredentials(true);
    }
}
