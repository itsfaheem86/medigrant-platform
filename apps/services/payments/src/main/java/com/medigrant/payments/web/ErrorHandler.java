package com.medigrant.payments.web;

import com.medigrant.payments.stripe.StripeFailure;
import com.medigrant.payments.webhook.StripeWebhookService;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

// Maps this service's own errors to HTTP statuses. A Stripe failure is a bad gateway, not a server bug.
@RestControllerAdvice
public class ErrorHandler {

    // A failed Stripe request answers 502, with the error's message.
    @ExceptionHandler(StripeFailure.class)
    public ResponseEntity<Map<String, String>> stripe(StripeFailure e) {
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("message", e.getMessage()));
    }

    // A bad webhook signature answers 400.
    @ExceptionHandler(StripeWebhookService.InvalidSignatureException.class)
    public ResponseEntity<Map<String, String>> signature(StripeWebhookService.InvalidSignatureException e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", e.getMessage()));
    }
}
