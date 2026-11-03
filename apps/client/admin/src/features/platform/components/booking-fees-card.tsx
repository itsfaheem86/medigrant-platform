import { Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import { useInvoiceCashFeesMutation, usePlatformBookingFeesQuery } from '@/services/api';

// The platform's cut of patient payments, per hospital. Card fees arrive with each payment. Cash fees add up and are
// invoiced to the hospital monthly; the button sends those invoices now, including the month in progress.
export function BookingFeesCard() {
  const { data: rows = [], error } = usePlatformBookingFeesQuery();
  const [invoice, invoicing] = useInvoiceCashFeesMutation();
  const owed = rows.some((r) => r.cashFeesOwedCents > 0);

  async function onInvoice() {
    try {
      const result = await invoice().unwrap();
      if (result.invoices === 0 && result.failed === 0) toast.info('No cash fees to invoice');
      else if (result.failed > 0) toast.warning(`${result.invoices} invoice(s) sent, ${result.failed} could not be sent`);
      else toast.success(`${result.invoices} invoice(s) sent through Stripe`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle>Booking fees</CardTitle>
          <CardDescription>The platform's cut of patient payments. Cash fees are invoiced to each hospital monthly.</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={onInvoice} disabled={!owed || invoicing.isLoading}>
          <Send /> {invoicing.isLoading ? 'Sending...' : 'Invoice cash fees now'}
        </Button>
      </CardHeader>
      <CardContent>
        {error && <p className="text-sm text-destructive">{getErrorMessage(error)}</p>}
        {!error && rows.length === 0 && <p className="text-sm text-muted-foreground">No paid bookings yet.</p>}
        {rows.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Hospital</TableHead>
                <TableHead className="text-right">Paid bookings</TableHead>
                <TableHead className="text-right">Volume</TableHead>
                <TableHead className="text-right">Card fees</TableHead>
                <TableHead className="text-right">Cash fees invoiced</TableHead>
                <TableHead className="text-right">Cash fees owed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={`${r.hospitalId}-${r.currency}`}>
                  <TableCell>{r.hospital.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.paidBookings}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(r.volumeCents, r.currency)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(r.cardFeesCents, r.currency)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(r.cashFeesInvoicedCents, r.currency)}</TableCell>
                  <TableCell className="text-right tabular-nums font-medium">{formatMoney(r.cashFeesOwedCents, r.currency)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
