import type { BookingRow } from '@/services/api';

const STATUS_STYLE: Record<BookingRow['status'], string> = {
  confirmed: 'border-teal-600 bg-teal-50 text-teal-950 hover:bg-teal-100',
  completed: 'border-slate-400 bg-slate-100 text-slate-800 hover:bg-slate-200',
  cancelled: 'border-rose-400 bg-rose-50 text-rose-900 line-through opacity-70 hover:bg-rose-100',
  pending_payment: 'border-amber-500 border-dashed bg-amber-50 text-amber-950 hover:bg-amber-100',
};

// One booking on the calendar. Click it to see the details and change the status.
export function BookingBlock({
  booking,
  timezone,
  top,
  height,
  onSelect,
}: {
  booking: BookingRow;
  timezone: string;
  top: string;
  height: string;
  onSelect: (booking: BookingRow) => void;
}) {
  const start = new Date(booking.startUtc);
  return (
    <button
      type="button"
      onClick={() => onSelect(booking)}
      style={{ top, height }}
      className={`absolute inset-x-1 cursor-pointer overflow-hidden rounded-md border-l-4 px-2 py-1 text-left text-xs transition ${STATUS_STYLE[booking.status]}`}
    >
      <div className="font-semibold">{start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: timezone })}</div>
      <div className="truncate">{booking.patientName}</div>
      <div className="truncate text-[11px] opacity-80">
        {booking.visitType === 'video' ? 'Video' : 'In person'} · {booking.doctor.displayName}
      </div>
    </button>
  );
}
