import { Building2, CircleCheck, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { usePlatformHospitalsQuery, useSetHospitalStatusMutation } from '@/services/api';
import { Stat } from '@/features/platform/components/stat';
import { money, PAYMENT_VARIANT } from '@/features/platform/format';

const STATUS_VARIANT = { active: 'default', pending: 'secondary', suspended: 'destructive' } as const;

// Owner view: every hospital, its plan and last payment, and whether it can take bookings. Owner can suspend or
// reactivate. Payments and webhook events have their own pages.
export function PlatformPage() {
  const { data: hospitals = [], isLoading, error } = usePlatformHospitalsQuery();
  const [setStatus, statusState] = useSetHospitalStatusMutation();

  async function toggle(id: string, next: 'active' | 'suspended') {
    try {
      await setStatus({ id, status: next }).unwrap();
      toast.success(next === 'active' ? 'Hospital activated' : 'Hospital suspended');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  const active = hospitals.filter((h) => h.status === 'active').length;
  const pending = hospitals.filter((h) => h.status === 'pending').length;

  return (
    <div className="space-y-6">
      <PageHeader title="Hospitals" description="Every hospital on Medigrant, its plan, and whether it can take bookings." />

      <div className="grid gap-4 md:grid-cols-3">
        <Stat title="Hospitals" value={String(hospitals.length)} icon={Building2} />
        <Stat title="Active" value={String(active)} icon={CircleCheck} />
        <Stat title="Pending setup" value={String(pending)} icon={Clock} />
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
                  <TableHead>Last payment</TableHead>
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
                    <TableCell>
                      {h.payments[0] ? (
                        <span className="flex items-center gap-2">
                          <span className="tabular-nums">{money(h.payments[0].amountCents, h.payments[0].currency)}</span>
                          <Badge variant={PAYMENT_VARIANT[h.payments[0].status]} className="capitalize">{h.payments[0].status}</Badge>
                        </span>
                      ) : (
                        '-'
                      )}
                    </TableCell>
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
