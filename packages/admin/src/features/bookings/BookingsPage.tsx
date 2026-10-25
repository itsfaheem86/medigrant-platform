import { useState } from 'react';
import { Card, ErrorText } from '../../components/ui';
import { BookingRow, Role, useBookingsQuery, useUpdateBookingMutation } from '../../services/api';

const STATUSES: BookingRow['status'][] = ['confirmed', 'completed', 'cancelled'];

export function BookingsPage({ role }: { role: Role }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');
  const { data: bookings = [], isLoading, error } = useBookingsQuery({
    from: from || undefined,
    to: to || undefined,
    status: status || undefined,
  });
  const [updateBooking, updateState] = useUpdateBookingMutation();
  const canChange = role !== 'owner';

  return (
    <Card title={role === 'doctor' ? 'My bookings' : 'Bookings'}>
      <div className="mb-4 flex flex-wrap gap-3 text-sm">
        <label className="flex items-center gap-2">
          From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1" />
        </label>
        <label className="flex items-center gap-2">
          To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1" />
        </label>
        <label className="flex items-center gap-2">
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1">
            <option value="">All</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>

      {isLoading && <p className="text-slate-500">Loading...</p>}
      <ErrorText error={error ?? updateState.error} />
      {!isLoading && bookings.length === 0 && <p className="text-sm text-slate-500">No bookings match these filters.</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr>
              <th className="py-2 font-medium">When</th>
              <th className="py-2 font-medium">Doctor</th>
              <th className="py-2 font-medium">Patient</th>
              <th className="py-2 font-medium">Contact</th>
              <th className="py-2 font-medium">Source</th>
              <th className="py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {bookings.map((b) => (
              <tr key={b.id}>
                <td className="py-2">{new Date(b.startUtc).toLocaleString()}</td>
                <td className="py-2">{b.doctor.displayName}</td>
                <td className="py-2">{b.patientName}</td>
                <td className="py-2 text-slate-600">{b.patientEmail ?? b.patientPhone ?? '-'}</td>
                <td className="py-2 text-slate-600">{b.source}</td>
                <td className="py-2">
                  {canChange ? (
                    <select
                      value={b.status}
                      onChange={(e) => updateBooking({ id: b.id, status: e.target.value as BookingRow['status'] })}
                      className="rounded-lg border border-slate-300 px-2 py-1"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  ) : (
                    b.status
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
