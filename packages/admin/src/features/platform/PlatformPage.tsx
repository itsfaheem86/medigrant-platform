import { Building2, CreditCard, FileDown, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { openReceipt } from '@/lib/open-receipt';
import {
  useLazyPlatformPaymentReceiptQuery,
  usePlatformHospitalsQuery,
  usePlatformPaymentsQuery,
  usePlatformWebhookEventsQuery,
  useRevenueQuery,
  useSetHospitalStatusMutation,
} from '@/services/api';
import { Stat } from '@/features/platform/components/stat';

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100);

const STATUS_VARIANT = { active: 'default', pending: 'secondary', suspended: 'destructive' } as const;
const PAYMENT_VARIANT = { paid: 'default', failed: 'destructive', refunded: 'secondary' } as const;

// Owner view: every hospital, its plan and last payment, whether it can take bookings, recent payments, and webhook
// events that need a look. Owner can suspend or reactivate.
export function PlatformPage() {
  const { data: hospitals = [], isLoading, error } = usePlatformHospitalsQuery();
  const { data: revenue } = useRevenueQuery();
  const { data: payments = [] } = usePlatformPaymentsQuery();
  const [getReceipt] = useLazyPlatformPaymentReceiptQuery();
  const { data: reviewEvents = [] } = usePlatformWebhookEventsQuery();
  const [setStatus, statusState] = useSetHospitalStatusMutation();

  async function toggle(id: string, next: 'active' | 'suspended') {
    try {
      await setStatus({ id, status: next }).unwrap();
      toast.success(next === 'active' ? 'Hospital activated' : 'Hospital suspended');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Hospitals" description="Every hospital on Medigrant, and the revenue from Pro plans." />

      <div className="grid gap-4 md:grid-cols-3">
        <Stat title="Hospitals" value={String(hospitals.length)} icon={Building2} />
        <Stat title="Pro subscriptions" value={String(revenue?.activeProSubscriptions ?? '-')} icon={CreditCard} />
        <Stat
          title="Monthly recurring revenue"
          value={revenue ? money(revenue.monthlyRecurringCents, revenue.currency) : '-'}
          icon={Wallet}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All hospitals</CardTitle>
          <CardDescription>Suspending a hospital blocks its staff from signing in.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && <Skeleton className="h-40" />}
          {error && <p className="text-sm text-destructive">{getErrorMessage(error)}</p>}
          {!isLoading && !error && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hospital</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Last payment</TableHead>
                  <TableHead className="text-right">Doctors</TableHead>
                  <TableHead className="w-36">Status</TableHead>
                  <TableHead className="w-36 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {hospitals.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell>
                      <p className="font-medium">{h.name}</p>
                      <p className="text-xs text-muted-foreground">{h.slug} · {h.timezone}</p>
                    </TableCell>
                    <TableCell>{h.subscription?.plan.name ?? '-'}</TableCell>
                    <TableCell>
                      {h.payments[0] ? (
                        <span className="flex items-center gap-2">
                          <span className="tabular-nums">{money(h.payments[0].amountCents, h.payments[0].currency)}</span>
                          <Badge variant={PAYMENT_VARIANT[h.payments[0].status]} className="capitalize">{h.payments[0].status}</Badge>
                        </span>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{h._count.doctors}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[h.status]} className="w-24 justify-center capitalize">{h.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {h.status !== 'pending' && (
                        <Button
                          size="sm"
                          className="w-24"
                          variant={h.status === 'active' ? 'outline' : 'default'}
                          disabled={statusState.isLoading}
                          onClick={() => toggle(h.id, h.status === 'active' ? 'suspended' : 'active')}
                        >
                          {h.status === 'active' ? 'Suspend' : 'Activate'}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent payments</CardTitle>
          <CardDescription>Latest invoices across every hospital, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Hospital</TableHead>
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
                    <TableCell>{p.hospital.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(p.amountCents, p.currency)}</TableCell>
                    <TableCell>
                      <Badge variant={PAYMENT_VARIANT[p.status]} className="capitalize">{p.status}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{p.stripeInvoiceId}</TableCell>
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

      <Card>
        <CardHeader>
          <CardTitle>Webhook events to review</CardTitle>
          <CardDescription>
            Review: a second live subscription, kept out on purpose. Failed: Stripe will retry these. Read the error before
            acting.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {reviewEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing needs a look.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Received</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead className="w-28">Status</TableHead>
                  <TableHead className="text-right">Attempts</TableHead>
                  <TableHead>Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reviewEvents.map((e) => (
                  <TableRow key={e.stripeEventId}>
                    <TableCell>{new Date(e.receivedAt).toLocaleString()}</TableCell>
                    <TableCell>
                      <p className="font-medium">{e.eventType}</p>
                      <p className="font-mono text-xs text-muted-foreground">{e.stripeEventId}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={e.status === 'review' ? 'secondary' : 'destructive'} className="capitalize">
                        {e.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{e.attempts}</TableCell>
                    <TableCell className="max-w-md whitespace-normal text-xs text-muted-foreground">{e.error ?? '-'}</TableCell>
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

