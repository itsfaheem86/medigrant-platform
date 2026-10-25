import { Button, Card, ErrorText } from '../../components/ui';
import { useRevenueQuery, usePlatformHospitalsQuery, useSetHospitalStatusMutation } from '../../services/api';

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100);

// Owner view: every hospital, its plan, and whether it is active. Owner can suspend or reactivate a hospital.
export function PlatformPage() {
  const { data: hospitals = [], isLoading, error } = usePlatformHospitalsQuery();
  const { data: revenue } = useRevenueQuery();
  const [setStatus, statusState] = useSetHospitalStatusMutation();

  return (
    <div className="space-y-6">
      <div className="grid gap-6 md:grid-cols-3">
        <Card title="Hospitals">
          <p className="text-3xl font-semibold">{hospitals.length}</p>
        </Card>
        <Card title="Active Pro subscriptions">
          <p className="text-3xl font-semibold">{revenue?.activeProSubscriptions ?? '-'}</p>
        </Card>
        <Card title="Monthly recurring revenue">
          <p className="text-3xl font-semibold">{revenue ? money(revenue.monthlyRecurringCents, revenue.currency) : '-'}</p>
        </Card>
      </div>

      <Card title="All hospitals">
        {isLoading && <p className="text-slate-500">Loading...</p>}
        <ErrorText error={error ?? statusState.error} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-slate-500">
              <tr>
                <th className="py-2 font-medium">Hospital</th>
                <th className="py-2 font-medium">Plan</th>
                <th className="py-2 font-medium">Doctors</th>
                <th className="py-2 font-medium">Status</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {hospitals.map((h) => (
                <tr key={h.id}>
                  <td className="py-2">
                    <p className="font-medium">{h.name}</p>
                    <p className="text-xs text-slate-500">{h.slug}</p>
                  </td>
                  <td className="py-2">{h.subscription?.plan.name ?? '-'}</td>
                  <td className="py-2">{h._count.doctors}</td>
                  <td className="py-2">{h.status}</td>
                  <td className="py-2 text-right">
                    {h.status !== 'pending' && (
                      <Button
                        variant={h.status === 'active' ? 'danger' : 'ghost'}
                        disabled={statusState.isLoading}
                        onClick={() => setStatus({ id: h.id, status: h.status === 'active' ? 'suspended' : 'active' })}
                      >
                        {h.status === 'active' ? 'Suspend' : 'Activate'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
