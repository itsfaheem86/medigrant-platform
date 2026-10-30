import { Building2, CreditCard, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { usePlatformHospitalsQuery, useRevenueQuery, useSetHospitalStatusMutation } from '@/services/api';

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100);

const STATUS_VARIANT = { active: 'default', pending: 'secondary', suspended: 'destructive' } as const;

// Owner view: every hospital, its plan, and whether it can take bookings. Owner can suspend or reactivate.
export function PlatformPage() {
  const { data: hospitals = [], isLoading, error } = usePlatformHospitalsQuery();
  const { data: revenue } = useRevenueQuery();
  const [setStatus, statusState] = useSetHospitalStatusMutation();

  async function toggle(id: string, next: 'active' | 'suspended') {
    try {
      await setStatus({ id, status: next }).unwrap();
      toast.success(next === 'active' ? 'Hospital activated' : 'Hospital suspended');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Hospitals" description="Every hospital on Medigrant, and the revenue from Pro plans." />

      <div className="grid gap-4 md:grid-cols-3">
        <Stat title="Hospitals" value={String(hospitals.length)} icon={Building2} />
        <Stat title="Pro subscriptions" value={String(revenue?.activeProSubscriptions ?? '-')} icon={CreditCard} />
        <Stat
          title="Monthly recurring revenue"
          value={revenue ? money(revenue.monthlyRecurringCents, revenue.currency) : '-'}
          icon={Wallet}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All hospitals</CardTitle>
          <CardDescription>Suspending a hospital blocks its staff from signing in.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && <Skeleton className="h-40" />}
          {error && <p className="text-sm text-destructive">{getErrorMessage(error)}</p>}
          {!isLoading && !error && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hospital</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead className="text-right">Doctors</TableHead>
                  <TableHead className="w-36">Status</TableHead>
                  <TableHead className="w-36 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {hospitals.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell>
                      <p className="font-medium">{h.name}</p>
                      <p className="text-xs text-muted-foreground">{h.slug} · {h.timezone}</p>
                    </TableCell>
                    <TableCell>{h.subscription?.plan.name ?? '-'}</TableCell>
                    <TableCell className="text-right tabular-nums">{h._count.doctors}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[h.status]} className="w-24 justify-center capitalize">{h.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {h.status !== 'pending' && (
                        <Button
                          size="sm"
                          className="w-24"
                          variant={h.status === 'active' ? 'outline' : 'default'}
                          disabled={statusState.isLoading}
                          onClick={() => toggle(h.id, h.status === 'active' ? 'suspended' : 'active')}
                        >
                          {h.status === 'active' ? 'Suspend' : 'Activate'}
                        </Button>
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

function Stat({ title, value, icon: Icon }: { title: string; value: string; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardDescription>{title}</CardDescription>
        <Icon className="size-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <p className="text-3xl font-semibold tabular-nums">{value}</p>
      </CardContent>
    </Card>
  );
}
