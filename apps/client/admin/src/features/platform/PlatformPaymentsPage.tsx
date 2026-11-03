import { CreditCard, FileDown, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { openReceipt } from '@/lib/open-receipt';
import { useLazyPlatformPaymentReceiptQuery, usePlatformPaymentsQuery, useRevenueQuery } from '@/services/api';
import { BookingFeesCard } from '@/features/platform/components/booking-fees-card';
import { Stat } from '@/features/platform/components/stat';
import { money, PAYMENT_VARIANT } from '@/features/platform/format';

// Owner view: revenue from Pro plans, and every hospital's invoices with a PDF receipt for each.
export function PlatformPaymentsPage() {
  const { data: revenue } = useRevenueQuery();
  const { data: payments = [], isLoading, error } = usePlatformPaymentsQuery();
  const [getReceipt] = useLazyPlatformPaymentReceiptQuery();

  return (
    <div className="space-y-6">
      <PageHeader title="Payments" description="Revenue from Pro plans and booking fees, and the latest invoices across every hospital." />

      <div className="grid gap-4 md:grid-cols-2">
        <Stat title="Pro subscriptions" value={String(revenue?.activeProSubscriptions ?? '-')} icon={CreditCard} />
        <Stat
          title="Monthly recurring revenue"
          value={revenue ? money(revenue.monthlyRecurringCents, revenue.currency) : '-'}
          icon={Wallet}
        />
      </div>

      <BookingFeesCard />

      <Card>
        <CardHeader>
          <CardTitle>Recent payments</CardTitle>
          <CardDescription>Newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && <Skeleton className="h-40" />}
          {error && <p className="text-sm text-destructive">{getErrorMessage(error)}</p>}
          {!isLoading && !error && payments.length === 0 && <p className="text-sm text-muted-foreground">No payments yet.</p>}
          {!isLoading && !error && payments.length > 0 && (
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
    </div>
  );
}
