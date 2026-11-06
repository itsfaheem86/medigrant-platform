package com.medigrant.payments.webhook;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

// Public route, but every request must carry a valid Stripe signature over the raw body.
@RestController
@RequestMapping("/api/billing")
public class StripeWebhookController {

    private final StripeWebhookService webhooks;

    // Spring passes in the service that handles webhooks.
    public StripeWebhookController(StripeWebhookService webhooks) {
        this.webhooks = webhooks;
    }

    // The body is read as the raw text, because the signature is checked over exactly those bytes.
    @PostMapping("/webhook")
    public Map<String, Object> webhook(@RequestBody String payload,
                                       @RequestHeader(value = "Stripe-Signature", required = false) String signature) {
        if (signature == null || signature.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Missing Stripe signature");
        }
        return Map.of("received", true, "result", webhooks.receive(payload, signature));
    }
}
