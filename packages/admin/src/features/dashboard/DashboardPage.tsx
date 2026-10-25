import { CalendarClock, CalendarCheck, Stethoscope, Ban } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/page-header';
import { useDashboardQuery } from '@/services/api';

const STATUS_LABEL: Record<string, string> = { confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' };

const chartConfig = {
  count: { label: 'Bookings', color: 'var(--chart-1)' },
} satisfies ChartConfig;

export function DashboardPage() {
  const { data, isLoading } = useDashboardQuery();

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      </div>
    );
  }

  const statusRows = Object.entries(data.bookingsByStatus).map(([status, count]) => ({
    status: STATUS_LABEL[status] ?? status,
    count,
  }));
  const total = statusRows.reduce((sum, row) => sum + row.count, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="How your clinic is doing this week." />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Doctors" value={data.doctorCount} icon={Stethoscope} hint="Active on your schedule" />
        <StatCard title="Confirmed this week" value={data.upcomingThisWeek} icon={CalendarCheck} hint="Next 7 days" />
        <StatCard title="All bookings" value={total} icon={CalendarClock} hint="Every status" />
        <StatCard
          title="Cancelled"
          value={data.bookingsByStatus.cancelled ?? 0}
          icon={Ban}
          hint="Freed slots can be rebooked"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Bookings by status</CardTitle>
            <CardDescription>All time, across your hospital</CardDescription>
          </CardHeader>
          <CardContent>
            {statusRows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">No bookings yet.</p>
            ) : (
              <ChartContainer config={chartConfig} className="h-56 w-full">
                <BarChart data={statusRows} margin={{ left: 0, right: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="status" tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                  <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                  <Bar dataKey="count" fill="var(--color-count)" radius={6} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>Next appointments</CardTitle>
            <CardDescription>The five soonest confirmed bookings</CardDescription>
          </CardHeader>
          <CardContent>
            {data.nextBookings.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">No upcoming appointments.</p>
            )}
            <ul className="divide-y">
              {data.nextBookings.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{b.patientName}</p>
                    <p className="truncate text-sm text-muted-foreground">with {b.doctor.displayName}</p>
                  </div>
                  <div className="text-right text-sm">
                    <p>{new Date(b.startUtc).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</p>
                    <Badge variant="secondary">{new Date(b.startUtc).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  hint,
}: {
  title: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardDescription>{title}</CardDescription>
        <Icon className="size-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <p className="text-3xl font-semibold tabular-nums">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}
