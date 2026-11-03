'use client';

import { AlertCircle, Banknote, CreditCard, Hourglass, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { AccountReceipt } from '@/features/account/api';
import { confirmCardReturn, fetchGuestPaymentToken, fetchGuestReceipt, startCardCheckout } from '@/features/booking/api';
import { formatMoney } from '@/lib/api';

type Payment = NonNullable<AccountReceipt['payment']>;

// How the booking's fee stands, read from the guest receipt. After Stripe's page the payment may take a few seconds to
// reach us, so the status is checked again until it lands. A card booking that was not paid yet can be paid from here
// while its slot is still held.
export function usePaymentStatus(
  bookingId: string,
  token: string | undefined,
  returnedFromPayment: boolean,
  // Stripe's checkout session, from the return link. Confirmed with Stripe first, so the webhook is not waited on.
  sessionId?: string,
) {
  const [payment, setPayment] = useState<Payment | null | undefined>(undefined);

  useEffect(() => {
    if (!token) return;
    let stopped = false;
    let tries = 0;
    async function start() {
      if (returnedFromPayment && sessionId) await confirmCardReturn(sessionId);
      if (!stopped) await load();
    }
    async function load() {
      try {
        const receipt = await fetchGuestReceipt(bookingId, token!);
        if (stopped) return;
        setPayment(receipt.payment ?? null);
        // Back from Stripe and still pending: the webhook is on its way. Check every two seconds for a minute.
        if (returnedFromPayment && receipt.payment?.status === 'pending' && tries++ < 30) {
          setTimeout(load, 2000);
        }
      } catch {
        if (!stopped) setPayment(null);
      }
    }
    void start();
    return () => {
      stopped = true;
    };
  }, [bookingId, token, returnedFromPayment, sessionId]);

  return payment;
}

export function PaymentStatus({
  payment,
  bookingId,
  token,
  returnedFromPayment,
}: {
  payment: Payment;
  bookingId: string;
  token: string;
  returnedFromPayment: boolean;
}) {
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = formatMoney(payment.amountCents, payment.currency);

  async function payNow() {
    setPaying(true);
    setError(null);
    try {
      const paymentToken = await fetchGuestPaymentToken(bookingId, token);
      window.location.assign(await startCardCheckout(paymentToken));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the payment page.');
      setPaying(false);
    }
  }

  if (payment.status === 'paid') {
    return (
      <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
        {payment.method === 'card' ? <CreditCard className="size-4" /> : <Banknote className="size-4" />}
        {amount} paid {payment.method === 'card' ? 'by card' : 'at the hospital'}. Your receipt shows the payment.
      </p>
    );
  }
  if (payment.status === 'due') {
    return (
      <p className="flex items-center gap-2 rounded-xl border bg-muted/40 p-4 text-sm">
        <Banknote className="size-4" /> Please pay {amount} at the hospital front desk when you arrive.
      </p>
    );
  }
  if (payment.status === 'pending' && returnedFromPayment) {
    return (
      <p className="flex items-center gap-2 rounded-xl border bg-muted/40 p-4 text-sm">
        <Loader2 className="size-4 animate-spin" /> Confirming your payment of {amount} with Stripe...
      </p>
    );
  }
  if (payment.status === 'pending') {
    const until = payment.holdExpiresAt
      ? new Date(payment.holdExpiresAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      : null;
    return (
      <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="flex items-center gap-2 font-medium">
          <Hourglass className="size-4" /> Your time is held{until ? ` until ${until}` : ''}. Pay {amount} to confirm it.
        </p>
        <Button onClick={payNow} disabled={paying}>
          <CreditCard /> {paying ? 'Opening secure payment...' : `Pay ${amount} now`}
        </Button>
        {error && <p className="text-destructive">{error}</p>}
      </div>
    );
  }
  return (
    <p className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      <AlertCircle className="size-4" />
      {payment.status === 'refunded' || payment.status === 'refund_due'
        ? `Your payment of ${amount} is being refunded.`
        : 'This booking was not paid in time, so the time was released. Please book again.'}
    </p>
  );
}
