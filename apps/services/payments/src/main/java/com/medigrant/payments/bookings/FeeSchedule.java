package com.medigrant.payments.bookings;

import com.medigrant.payments.config.PaymentsProperties;
import org.springframework.stereotype.Component;

// The platform's cut of a paid booking. It depends on the hospital's plan: a percentage plus a fixed amount, rounded to
// the nearest cent, and never more than the payment itself.
@Component
public class FeeSchedule {

    public record Rate(String plan, int bps, int fixedCents) {}

    private final PaymentsProperties.Fees fees;

    public FeeSchedule(PaymentsProperties props) {
        this.fees = props.fees() == null ? new PaymentsProperties.Fees(500, 30, 200, 30) : props.fees();
    }

    public Rate rateFor(String plan) {
        return "pro".equals(plan)
                ? new Rate("pro", fees.proBps(), fees.proFixedCents())
                : new Rate("free", fees.freeBps(), fees.freeFixedCents());
    }

    public int feeFor(String plan, int amountCents) {
        return feeFor(rateFor(plan), amountCents);
    }

    static int feeFor(Rate rate, int amountCents) {
        long percent = Math.round(amountCents * (rate.bps() / 10_000.0));
        long fee = percent + rate.fixedCents();
        return (int) Math.max(0, Math.min(fee, amountCents));
    }
}
