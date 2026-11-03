import { CircleCheck, CreditCard, ExternalLink, Hourglass } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import {
  useConnectStatusQuery,
  useHospitalBookingPaymentsQuery,
  useHospitalProfileQuery,
  useStartConnectOnboardingMutation,
} from '@/services/api';

const STATUS_VARIANT = { paid: 'default', pending: 'outline', refunded: 'secondary', expired: 'outline' } as const;

// Patients paying for bookings. Card payments go to the hospital's own Stripe account, which the admin connects here
// once; Stripe hosts the sign-up. Cash is recorded at the desk from the bookings list.
export function PatientPaymentsTab() {
  const { data: connect, isLoading, error } = useConnectStatusQuery();
  const { data: rows = [] } = useHospitalBookingPaymentsQuery();
  const [startOnboarding, onboarding] = useStartConnectOnboardingMutation();
  const { data: hospital } = useHospitalProfileQuery();

  async function onConnect() {
    try {
      const { url } = await startOnboarding().unwrap();
      window.location.assign(url);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  if (isLoading) return <Skeleton className="h-48 max-w-4xl" />;
  if (error || !connect) return <p className="text-sm text-destructive">{getErrorMessage(error)}</p>;

  const percent = (connect.feeBps / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const fixed = formatMoney(connect.feeFixedCents, hospital?.currency ?? 'usd');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="size-5" /> Card payments
          </CardTitle>
          <CardDescription>
            Patients pay the consultation fee by card when they book. The money goes to your own Stripe account.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {connect.chargesEnabled ? (
            <p className="flex items-center gap-2 text-sm">
              <CircleCheck className="size-4 text-teal-600" /> Your Stripe account is connected and taking card payments.
            </p>
          ) : connect.connected ? (
            <p className="flex items-center gap-2 text-sm">
              <Hourglass className="size-4 text-amber-600" />
              {connect.detailsSubmitted
                ? 'Stripe is checking your details. Card payments turn on when it is done.'
                : 'Your Stripe account is not finished yet. Continue where you left off.'}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Until you connect, patients choose to pay at the hospital, and front desk records the cash.
            </p>
          )}
          {!connect.chargesEnabled && (
            <Button onClick={onConnect} disabled={onboarding.isLoading}>
              <ExternalLink /> {onboarding.isLoading ? 'Opening Stripe...' : connect.connected ? 'Continue Stripe setup' : 'Connect Stripe'}
            </Button>
          )}
          <div className="rounded-lg border bg-muted/40 p-4 text-sm">
            <p className="font-medium">Platform fee on your {connect.plan === 'pro' ? 'Pro' : 'Free'} plan</p>
            <p className="text-muted-foreground">
              {percent}% + {fixed} per paid booking. On card payments Stripe takes it as the payment lands. On cash
              payments it is added up and invoiced once a month.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Booking payments</CardTitle>
          <CardDescription>Card and cash payments for bookings, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No booking payments yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Booking</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Platform fee</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow key={p.bookingId}>
                    <TableCell className="whitespace-nowrap">{new Date(p.paidAt ?? p.createdAt).toLocaleString()}</TableCell>
                    <TableCell className="font-mono text-xs">RCP-{p.bookingId.slice(-8).toUpperCase()}</TableCell>
                    <TableCell className="capitalize">{p.method}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[p.status]} className="capitalize">{p.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(p.amountCents, p.currency)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {formatMoney(p.platformFeeCents, p.currency)}
                      {p.method === 'cash' && p.status === 'paid' && (
                        <span className="block text-xs">{p.feeInvoiceId ? 'Invoiced' : 'On next invoice'}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
