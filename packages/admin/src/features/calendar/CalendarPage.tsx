import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { browserTimezone } from '@/lib/timezone';
import { BookingDialog } from '@/features/calendar/components/booking-dialog';
import { EditBookingDialog } from '@/features/bookings/components/edit-booking-dialog';
import { ReceiptDialog } from '@/features/bookings/components/receipt-dialog';
import { WeekGrid } from '@/features/calendar/components/week-grid';
import { WeekToolbar } from '@/features/calendar/components/week-toolbar';
import { addDays, startOfWeek, todayKey, weekDays } from '@/features/calendar/week-utils';
import { getErrorMessage } from '@/lib/errors';
import { BookingRow, Role, useBookingsQuery, useMeQuery } from '@/services/api';

// Week calendar of appointments, in the hospital's timezone. Doctors see their own visits. Admins, managers and
// front desk see the whole hospital.
export function CalendarPage({ role }: { role: Role }) {
  const { data: me } = useMeQuery();
  const timezone = me?.timezone ?? browserTimezone();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayKey(timezone)));
  const [doctorId, setDoctorId] = useState('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<BookingRow | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const days = weekDays(weekStart);

  // Padded by a day on each side. The API filters by UTC day, and the grid then keeps only the days shown in the
  // hospital's timezone.
  const { data: bookings = [], isLoading, error } = useBookingsQuery({
    from: addDays(weekStart, -1),
    to: addDays(weekStart, 7),
  });

  const doctors = useMemo(() => {
    const seen = new Map<string, string>();
    bookings.forEach((b) => seen.set(b.doctor.id, b.doctor.displayName));
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [bookings]);

  const visible = bookings.filter((b) => doctorId === 'all' || b.doctor.id === doctorId);
  const open = bookings.find((b) => b.id === openId) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar"
        description={role === 'doctor' ? 'Your appointments for the week.' : 'Appointments across the hospital.'}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <WeekToolbar weekStart={weekStart} timezone={timezone} onChange={setWeekStart} />
        {role !== 'doctor' && doctors.length > 1 && (
          <Select value={doctorId} onValueChange={setDoctorId}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder="All doctors" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All doctors</SelectItem>
              {doctors.map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {isLoading && <Skeleton className="h-96" />}
      {error && <p className="text-sm text-destructive">{getErrorMessage(error)}</p>}
      {!isLoading && !error && (
        <WeekGrid days={days} timezone={timezone} bookings={visible} onSelect={(b) => setOpenId(b.id)} />
      )}

      <BookingDialog
        booking={open}
        role={role}
        onOpenChange={(isOpen) => !isOpen && setOpenId(null)}
        onEdit={(b) => {
          setOpenId(null);
          setEditing(b);
        }}
        onReceipt={(id) => {
          setOpenId(null);
          setReceiptId(id);
        }}
      />
      <ReceiptDialog bookingId={receiptId} onOpenChange={(isOpen) => !isOpen && setReceiptId(null)} />
      {role !== 'doctor' && role !== 'owner' && (
        <EditBookingDialog booking={editing} onOpenChange={(isOpen) => !isOpen && setEditing(null)} />
      )}
    </div>
  );
}
