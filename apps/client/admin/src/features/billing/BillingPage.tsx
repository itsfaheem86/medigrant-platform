import { useState } from 'react';
import { Check, FileDown, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useUrlTab } from '@/hooks/use-url-tab';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { openReceipt } from '@/lib/open-receipt';
import {
  useBillingPaymentsQuery,
  useCurrentPlanQuery,
  useLazyPaymentReceiptQuery,
  usePaymentMethodPortalMutation,
  useRequestCancelMutation,
  useRequestResumeMutation,
  useStartCheckoutMutation,
} from '@/services/api';
import { Feature } from '@/features/billing/components/plan-feature';
import { PatientPaymentsTab } from '@/features/billing/components/patient-payments-tab';

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100);

const PAYMENT_VARIANT = { paid: 'default', failed: 'destructive', refunded: 'secondary' } as const;

// Two tabs: the plan (usage, upgrade, cancellation) and the payment history. Stripe Checkout takes over for payment.
export function BillingPage() {
  const [tab, setTab] = useUrlTab('tab', ['plan', 'payments', 'patients'] as const, 'plan');

  const { data, isLoading } = useCurrentPlanQuery();
  const { data: payments = [] } = useBillingPaymentsQuery();
  const [getReceipt] = useLazyPaymentReceiptQuery();
  const [startCheckout, checkoutState] = useStartCheckoutMutation();
  const [requestCancel, cancelState] = useRequestCancelMutation();
  const [requestResume, resumeState] = useRequestResumeMutation();
  const [openPaymentPortal, portalState] = usePaymentMethodPortalMutation();

  // Stripe hosts the card form, so card details never reach our servers. Stripe sends the admin back here afterwards.
  async function updatePaymentMethod() {
    try {
      const { url } = await openPaymentPortal().unwrap();
      window.location.assign(url);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }
  const [cancelOpen, setCancelOpen] = useState(false);

  async function resume() {
    try {
      await requestResume().unwrap();
      toast.success('Cancellation undone. Pro continues on the same billing cycle, with no new charge.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function cancel() {
    try {
      await requestCancel().unwrap();
      setCancelOpen(false);
      toast.success('Cancellation requested. Pro stays active until the end of the paid period.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function upgrade() {
    try {
      const { url } = await startCheckout().unwrap();
      window.location.href = url;
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  if (isLoading || !data) {
    return <Skeleton className="h-64 max-w-4xl" />;
  }

  const isPro = data.plan === 'pro';
  const periodEnd = data.currentPeriodEnd ? new Date(data.currentPeriodEnd).toLocaleDateString() : null;
  const usage = data.maxDoctors === null ? null : Math.min(100, Math.round((data.doctorCount / data.maxDoctors) * 100));

  return (
    <div className="space-y-6">
      <PageHeader title="Billing" description="Your plan, what it includes, and how much of it you are using." />

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'plan' | 'payments' | 'patients')}>
        <TabsList>
          <TabsTrigger value="plan">Plan</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="patients">Patient payments</TabsTrigger>
        </TabsList>

        <TabsContent value="plan" className="space-y-6">
      <div className="grid max-w-4xl items-stretch gap-6 md:grid-cols-2">
        <Card className="h-full">
          <CardContent className="flex flex-1 flex-col gap-6 p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Current plan</p>
                <p className="mt-1 text-4xl font-semibold tracking-tight">{isPro ? 'Pro' : 'Free'}</p>
              </div>
              <Badge variant={isPro ? 'default' : 'secondary'} className="capitalize">
                {isPro ? data.status : 'Free plan'}
              </Badge>
            </div>

            <div className="space-y-2 rounded-xl bg-muted/50 p-4">
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium">Doctors</span>
                <span className="tabular-nums text-muted-foreground">
                  <span className="text-base font-semibold text-foreground">{data.doctorCount}</span>
                  {data.maxDoctors !== null ? ` of ${data.maxDoctors}` : ' · unlimited'}
                </span>
              </div>
              {usage !== null && (
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-300/70 dark:bg-slate-600">
                  <div className="h-full rounded-full bg-teal-600 transition-all dark:bg-teal-400" style={{ width: `${usage}%` }} />
                </div>
              )}
            </div>

            <ul className="space-y-3 text-sm">
              <Feature included>Online booking on the patient site</Feature>
              <Feature included>Chat assistant for patients</Feature>
              <Feature included={isPro}>Embed the assistant on your website</Feature>
              <Feature included={isPro}>Unlimited doctors</Feature>
            </ul>
          </CardContent>
        </Card>

        {!isPro && (
          <div className="relative flex flex-col overflow-hidden rounded-2xl bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-600 p-6 text-white shadow-lg shadow-teal-600/25">
            <div className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-white/10" />
            <div className="pointer-events-none absolute -bottom-16 -left-10 size-48 rounded-full bg-white/10" />

            <div className="relative flex flex-1 flex-col gap-6">
              <div className="flex size-11 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30">
                <Sparkles className="size-5" />
              </div>
              <div>
                <p className="text-xl font-semibold">Upgrade to Pro</p>
                <p className="mt-1 text-sm text-white/85">Grow your roster and bring the assistant to your own website.</p>
              </div>

              <div className="flex items-baseline gap-1">
                <span className="text-4xl font-semibold tracking-tight">$34</span>
                <span className="text-sm text-white/80">/ month</span>
              </div>

              <ul className="space-y-2.5 text-sm">
                <li className="flex items-center gap-2.5">
                  <span className="flex size-5 items-center justify-center rounded-full bg-white/20"><Check className="size-3.5" /></span>
                  Unlimited doctors
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="flex size-5 items-center justify-center rounded-full bg-white/20"><Check className="size-3.5" /></span>
                  Assistant embedded on your website
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="flex size-5 items-center justify-center rounded-full bg-white/20"><Check className="size-3.5" /></span>
                  Pay securely with Stripe
                </li>
              </ul>

              <div className="mt-auto space-y-3 pt-2">
                <Button
                  onClick={upgrade}
                  disabled={checkoutState.isLoading}
                  className="h-11 w-full bg-white text-teal-800 hover:bg-white/90"
                >
                  {checkoutState.isLoading ? 'Opening checkout...' : 'Continue to checkout'}
                </Button>
                <p className="text-center text-xs text-white/75">You can cancel anytime. Payment is handled by Stripe.</p>
              </div>
            </div>
          </div>
        )}
      </div>

      {data.canUpdatePaymentMethod && (
        <Card className="max-w-4xl">
          <CardHeader>
            <CardTitle>Payment method</CardTitle>
            <CardDescription>
              Replace an expired or lost card. Stripe handles the card form, and the next renewal uses the new card.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={updatePaymentMethod} disabled={portalState.isLoading}>
              {portalState.isLoading ? 'Opening Stripe...' : 'Update payment method'}
            </Button>
          </CardContent>
        </Card>
      )}

      {isPro && (
        <Card className="max-w-4xl">
          <CardHeader>
            <CardTitle>Cancel Pro</CardTitle>
            <CardDescription>
              {data.cancelAtPeriodEnd
                ? `Cancellation requested. Pro stays active until ${periodEnd}, then the hospital moves to Free.`
                : `Pro stays active until ${periodEnd ?? 'the end of the paid period'}, then the hospital moves to Free. No refund is issued.`}
            </CardDescription>
          </CardHeader>
          {data.cancelAtPeriodEnd && (
            <CardContent>
              <Button variant="outline" onClick={resume} disabled={resumeState.isLoading}>
                {resumeState.isLoading ? 'Resuming...' : 'Keep my subscription'}
              </Button>
            </CardContent>
          )}
          {!data.cancelAtPeriodEnd && (
            <CardContent>
              <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline">Cancel subscription</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Cancel Pro?</DialogTitle>
                    <DialogDescription>
                      Pro stays active until the end of the paid period. After that the hospital moves to Free. No refund
                      is issued.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setCancelOpen(false)}>Keep Pro</Button>
                    <Button variant="destructive" onClick={cancel} disabled={cancelState.isLoading}>
                      {cancelState.isLoading ? 'Cancelling...' : 'Cancel at period end'}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </CardContent>
          )}
        </Card>
      )}

        </TabsContent>

        <TabsContent value="payments">
      <Card className="max-w-4xl">
        <CardHeader>
          <CardTitle>Payment history</CardTitle>
          <CardDescription>Every invoice for this hospital, with its current status.</CardDescription>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="w-28">Status</TableHead>
                  <TableHead>Invoice</TableHead>
                  <TableHead className="w-28 text-right">Receipt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{new Date(p.paidAt ?? p.createdAt).toLocaleDateString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(p.amountCents, p.currency)}</TableCell>
                    <TableCell>
                      <Badge variant={PAYMENT_VARIANT[p.status]} className="capitalize">{p.status}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{p.id}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" onClick={() => openReceipt(() => getReceipt(p.id).unwrap())}>
                        <FileDown /> PDF
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="patients">
          <PatientPaymentsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

