import { timezoneLabel } from '@/lib/timezone';
import type { Receipt } from '@/services/api';
import { ReceiptBarcode } from '@/features/bookings/components/receipt-barcode';

// The receipt, in plain black ink on white so it prints the same as it looks on screen. It shows only what is needed to
// verify the appointment: who, where, when, and the receipt number with its barcode.
export function ReceiptDocument({ receipt }: { receipt: Receipt }) {
  const start = new Date(receipt.booking.startUtc);
  const end = new Date(receipt.booking.endUtc);
  const zone = receipt.booking.timezone;

  return (
    <div className="bg-white p-8 text-black">
      <div className="flex items-end justify-between gap-6 border-b-2 border-black pb-4">
        <div className="min-w-0">
          <p className="text-xl font-bold">{receipt.hospital.name}</p>
          {receipt.hospital.address && <p className="text-sm">{receipt.hospital.address}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs font-semibold uppercase tracking-wider">Appointment receipt</p>
          <p className="font-mono text-base font-bold">{receipt.receiptNumber}</p>
        </div>
      </div>

      <div className="grid gap-8 py-6 md:grid-cols-2">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider">Date and time</p>
          <p className="text-xl font-bold">
            {start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: zone })}
          </p>
          <p className="text-lg">
            {start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone })}
            {' – '}
            {end.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone })}
          </p>
          <p className="text-xs">{timezoneLabel(zone, start)}</p>
        </div>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider">Patient</dt>
            <dd className="font-medium">{receipt.booking.patientName}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider">Doctor</dt>
            <dd className="font-medium">{receipt.booking.doctorName}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider">Visit</dt>
            <dd className="font-medium">{receipt.booking.visitType === 'video' ? 'Video call' : 'In person'}</dd>
          </div>
          {receipt.payment && (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider">Payment</dt>
              <dd className="font-medium">{receipt.payment.summary}</dd>
            </div>
          )}
        </dl>
      </div>

      <div className="flex justify-center border-t border-dashed border-black pt-6">
        <ReceiptBarcode value={receipt.receiptNumber} />
      </div>
    </div>
  );
}
