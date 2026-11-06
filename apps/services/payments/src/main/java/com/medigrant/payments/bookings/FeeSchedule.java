package com.medigrant.payments.bookings;

import com.medigrant.payments.config.PaymentsProperties;
import org.springframework.stereotype.Component;

// The platform's cut of a paid booking. It depends on the hospital's plan: a percentage plus a fixed amount, rounded to
// the nearest cent, and never more than the payment itself.
@Component
public class FeeSchedule {

    // One plan's fee: basis points (500 = 5%) plus a fixed amount in cents.
    public record Rate(String plan, int bps, int fixedCents) {}

    private final PaymentsProperties.Fees fees;

    // Reads the rates from the settings. Without them, uses 5% + 30 cents for Free and 2% + 30 cents for Pro.
    public FeeSchedule(PaymentsProperties props) {
        this.fees = props.fees() == null ? new PaymentsProperties.Fees(500, 30, 200, 30) : props.fees();
    }

    // The rate for a plan. Any plan other than Pro pays the Free rate.
    public Rate rateFor(String plan) {
        return "pro".equals(plan)
                ? new Rate("pro", fees.proBps(), fees.proFixedCents())
                : new Rate("free", fees.freeBps(), fees.freeFixedCents());
    }

    // The fee on a payment, in cents, for a plan.
    public int feeFor(String plan, int amountCents) {
        return feeFor(rateFor(plan), amountCents);
    }

    // The percentage plus the fixed amount, limited to between zero and the payment itself.
    static int feeFor(Rate rate, int amountCents) {
        long percent = Math.round(amountCents * (rate.bps() / 10_000.0));
        long fee = percent + rate.fixedCents();
        return (int) Math.max(0, Math.min(fee, amountCents));
    }
}
