import { Card } from '../../components/ui';
import { useDashboardQuery } from '../../services/api';

const STATUS_LABEL: Record<string, string> = { confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' };

export function DashboardPage() {
  const { data, isLoading } = useDashboardQuery();
  if (isLoading || !data) return <p className="text-slate-500">Loading...</p>;

  return (
    <div className="grid gap-6 md:grid-cols-3">
      <Card title="Doctors">
        <p className="text-3xl font-semibold">{data.doctorCount}</p>
      </Card>
      <Card title="Confirmed this week">
        <p className="text-3xl font-semibold">{data.upcomingThisWeek}</p>
      </Card>
      <Card title="Bookings by status">
        <ul className="space-y-1 text-sm">
          {Object.entries(data.bookingsByStatus).length === 0 && <li className="text-slate-500">No bookings yet</li>}
          {Object.entries(data.bookingsByStatus).map(([status, count]) => (
            <li key={status} className="flex justify-between">
              <span>{STATUS_LABEL[status] ?? status}</span>
              <span className="font-medium">{count}</span>
            </li>
          ))}
        </ul>
      </Card>
      <div className="md:col-span-3">
        <Card title="Next appointments">
          {data.nextBookings.length === 0 && <p className="text-sm text-slate-500">No upcoming appointments.</p>}
          <ul className="divide-y divide-slate-100 text-sm">
            {data.nextBookings.map((b) => (
              <li key={b.id} className="flex justify-between py-2">
                <span>{b.patientName} with {b.doctor.displayName}</span>
                <span className="text-slate-600">{new Date(b.startUtc).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
