package com.medigrant.payments.api;

import com.medigrant.payments.auth.StaffAuth;
import com.medigrant.payments.auth.StaffAuth.SetupClaims;
import com.medigrant.payments.billing.BillingOperations;
import com.medigrant.payments.billing.PaymentQueries;
import com.medigrant.payments.billing.SubscriptionStore;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

// Pro checkout during sign-up. The hospital has no session yet, only the setup token from the sign-up step, so that token
// is what proves the request is for this hospital.
@RestController
@RequestMapping("/api/payments/signup")
public class SignupBillingController {

    // The body of a sign-up checkout request. The setup token comes from the hospital sign-up step.
    public record SignupCheckoutRequest(String setupToken) {}

    private final StaffAuth auth;
    private final SubscriptionStore subscriptions;
    private final PaymentQueries payments;
    private final BillingOperations billing;
    private final TransactionTemplate tx;

    public SignupBillingController(StaffAuth auth, SubscriptionStore subscriptions, PaymentQueries payments,
                                   BillingOperations billing, TransactionTemplate tx) {
        this.auth = auth;
        this.subscriptions = subscriptions;
        this.payments = payments;
        this.billing = billing;
        this.tx = tx;
    }

    // Returns the Stripe checkout link for a new hospital that chose Pro. The setup token proves who is asking.
    @PostMapping("/checkout")
    public Map<String, String> checkout(@RequestBody SignupCheckoutRequest request) {
        if (request == null || request.setupToken() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please sign in again");
        }
        SetupClaims claims = auth.requireSetup(request.setupToken());
        tx.executeWithoutResult(s -> {
            subscriptions.ensureExists(claims.hospitalId());
            payments.rememberAdminEmail(claims.hospitalId(), claims.adminEmail());
        });
        var existing = subscriptions.findByHospital(claims.hospitalId()).orElseThrow();
        if ("pro".equals(existing.plan()) && "active".equals(existing.status())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This hospital already has a plan");
        }
        return Map.of("url", billing.checkoutUrl(claims.hospitalId(), claims.adminEmail(), null));
    }
}
