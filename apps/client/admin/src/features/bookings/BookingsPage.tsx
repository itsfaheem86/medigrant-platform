import { CalendarX, Pencil, Plus, Receipt } from 'lucide-react';
import { BookingStatusSelect } from '@/components/booking-status-select';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { BookingRow, Role, useBookingsQuery, useConnectStatusQuery, useMeQuery } from '@/services/api';
import { EditBookingDialog } from '@/features/bookings/components/edit-booking-dialog';
import { NewBookingDialog } from '@/features/bookings/components/new-booking-dialog';
import { ReceiptDialog } from '@/features/bookings/components/receipt-dialog';
import { PaymentCell } from '@/features/bookings/components/payment-cell';
import { VisitCell } from '@/features/bookings/components/visit-cell';
import { useState } from 'react';

const STATUSES: BookingRow['status'][] = ['confirmed', 'pending_payment', 'completed', 'cancelled'];
const STATUS_VARIANT: Record<BookingRow['status'], 'default' | 'secondary' | 'outline'> = {
  confirmed: 'default',
  completed: 'secondary',
  cancelled: 'outline',
  pending_payment: 'outline',
};

export function BookingsPage({ role }: { role: Role }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<string>('all');
  const [newOpen, setNewOpen] = useState(false);
  const [editing, setEditing] = useState<BookingRow | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const { data: bookings = [], isLoading, error } = useBookingsQuery({
    from: from || undefined,
    to: to || undefined,
    status: status === 'all' ? undefined : status,
  });
  const canChange = role !== 'owner';
  // Times show in the signed-in person's own timezone.
  const { data: me } = useMeQuery();
  // Everyone at the clinic books and corrects bookings. A doctor can do it only for their own schedule (the API checks).
  const canBook = role !== 'owner';
  // Front desk, managers and admins take payments. Doctors see the status only.
  const canTakePayment = role === 'front_desk' || role === 'manager' || role === 'hospital_admin';
  // Card links only work once the hospital's Stripe account can take payments (set up under Billing, Patient payments).
  const { data: connect } = useConnectStatusQuery(undefined, { skip: !canTakePayment });
  const cardAvailable = connect?.chargesEnabled === true;

  return (
    <div className="space-y-6">
      <PageHeader
        title={role === 'doctor' ? 'My bookings' : 'Bookings'}
        description="Appointments booked on the patient site, the chat assistant, or by staff."
        actions={
          canBook && (
            <Button onClick={() => setNewOpen(true)}>
              <Plus /> New booking
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Narrow the list by date range or status.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="from">From</Label>
            <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="to">To</Label>
            <Input id="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">{s.replace('_', ' ')}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          {isLoading && (
            <div className="space-y-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          )}
          {error && <p className="text-sm text-destructive">{getErrorMessage(error)}</p>}
          {!isLoading && !error && bookings.length === 0 && (
            <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
              <CalendarX className="size-8" />
              No bookings match these filters.
            </div>
          )}
          {bookings.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Doctor</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Visit</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bookings.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="whitespace-nowrap">
                      {new Date(b.startUtc).toLocaleString(undefined, { timeZone: me?.timezone ?? b.timezone })}
                      <span className="block text-xs text-muted-foreground">{me?.timezone ?? b.timezone}</span>
                    </TableCell>
                    <TableCell>{b.doctor.displayName}</TableCell>
                    <TableCell className="font-medium">{b.patientName}</TableCell>
                    <TableCell className="text-muted-foreground">{b.patientEmail ?? b.patientPhone ?? '-'}</TableCell>
                    <TableCell>
                      <VisitCell booking={b} role={role} />
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">{b.source}</Badge>
                    </TableCell>
                    <TableCell>
                      <PaymentCell booking={b} canTakePayment={canTakePayment} cardAvailable={cardAvailable} />
                    </TableCell>
                    <TableCell>
                      {canChange ? (
                        <BookingStatusSelect booking={b} triggerClassName="w-40" />
                      ) : (
                        <Badge variant={STATUS_VARIANT[b.status]} className="capitalize">{b.status.replace('_', ' ')}</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        {canBook && (
                          <Button variant="outline" size="sm" onClick={() => setEditing(b)}>
                            <Pencil /> Edit
                          </Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => setReceiptId(b.id)}>
                          <Receipt /> Receipt
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canBook && <NewBookingDialog open={newOpen} onOpenChange={setNewOpen} />}
      {canBook && <EditBookingDialog booking={editing} onOpenChange={(open) => !open && setEditing(null)} />}
      <ReceiptDialog bookingId={receiptId} onOpenChange={(open) => !open && setReceiptId(null)} />
    </div>
  );
}
