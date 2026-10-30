import { CalendarX } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { BookingRow, Role, useBookingsQuery, useUpdateBookingMutation } from '@/services/api';
import { VisitCell } from '@/features/bookings/components/visit-cell';
import { useState } from 'react';

const STATUSES: BookingRow['status'][] = ['confirmed', 'completed', 'cancelled'];
const STATUS_VARIANT: Record<BookingRow['status'], 'default' | 'secondary' | 'outline'> = {
  confirmed: 'default',
  completed: 'secondary',
  cancelled: 'outline',
};

export function BookingsPage({ role }: { role: Role }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<string>('all');
  const { data: bookings = [], isLoading, error } = useBookingsQuery({
    from: from || undefined,
    to: to || undefined,
    status: status === 'all' ? undefined : status,
  });
  const [updateBooking] = useUpdateBookingMutation();
  const canChange = role !== 'owner';

  async function changeStatus(id: string, next: BookingRow['status']) {
    try {
      await updateBooking({ id, status: next }).unwrap();
      toast.success(`Booking marked ${next}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={role === 'doctor' ? 'My bookings' : 'Bookings'}
        description="Appointments booked on the patient site, the chat assistant, or by staff."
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
                  <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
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
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bookings.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="whitespace-nowrap">{new Date(b.startUtc).toLocaleString()}</TableCell>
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
                      {canChange ? (
                        <Select value={b.status} onValueChange={(v) => changeStatus(b.id, v as BookingRow['status'])}>
                          <SelectTrigger size="sm" className="w-36">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {STATUSES.map((s) => (
                              <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge variant={STATUS_VARIANT[b.status]} className="capitalize">{b.status}</Badge>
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
