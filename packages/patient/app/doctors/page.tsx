import Link from 'next/link';
import { DoctorCard } from '@/components/doctor-card';
import { SpecialtyHero } from '@/components/specialty-hero';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DoctorCard as DoctorCardData, getJson, Specialty } from '@/lib/api';
import { cn } from '@/lib/utils';

export default async function DoctorsPage({
  searchParams,
}: {
  searchParams: Promise<{ specialty?: string; q?: string }>;
}) {
  const { specialty, q } = await searchParams;
  const [doctors, specialties] = await Promise.all([
    getJson<DoctorCardData[]>(`/patient/doctors${specialty ? `?specialty=${encodeURIComponent(specialty)}` : ''}`),
    getJson<Specialty[]>('/patient/specialties'),
  ]);

  // Name and hospital search runs on the loaded list. The API already limits results to active hospitals.
  const term = q?.trim().toLowerCase() ?? '';
  const visible = term
    ? doctors.filter(
        (d) => d.displayName.toLowerCase().includes(term) || d.hospital.name.toLowerCase().includes(term),
      )
    : doctors;

  const filterHref = (slug?: string) => {
    const params = new URLSearchParams();
    if (slug) params.set('specialty', slug);
    if (q) params.set('q', q);
    const qs = params.toString();
    return `/doctors${qs ? `?${qs}` : ''}`;
  };

  return (
    <div className="space-y-8">
      {specialty ? (
        <SpecialtyHero
          slug={specialty}
          name={specialties.find((s) => s.slug === specialty)?.name ?? specialty}
          doctorCount={visible.length}
          clearHref={filterHref(undefined)}
        />
      ) : (
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Doctors</h1>
          <p className="text-muted-foreground">
            {visible.length} {visible.length === 1 ? 'doctor' : 'doctors'} taking appointments
          </p>
        </div>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <aside className="w-full shrink-0 space-y-4 lg:w-60">
          <form method="get" className="space-y-2">
            {specialty && <input type="hidden" name="specialty" value={specialty} />}
            <label htmlFor="q" className="text-sm font-medium">Search</label>
            <div className="flex gap-2">
              <input
                id="q"
                name="q"
                defaultValue={q ?? ''}
                placeholder="Name or hospital"
                className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <Button type="submit" size="sm">Go</Button>
            </div>
          </form>

          <Card>
            <CardContent className="space-y-1 p-3">
              <p className="border-b px-2 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Filter by specialty
              </p>
              <Link
                href={filterHref(undefined)}
                className={cn(
                  'block rounded-md px-2 py-1.5 text-sm hover:bg-accent',
                  !specialty && 'bg-accent font-medium',
                )}
              >
                All specialties
              </Link>
              {specialties.map((s) => (
                <Link
                  key={s.id}
                  href={filterHref(s.slug)}
                  className={cn(
                    'block rounded-md px-2 py-1.5 text-sm hover:bg-accent',
                    specialty === s.slug && 'bg-accent font-medium',
                  )}
                >
                  {s.name}
                </Link>
              ))}
            </CardContent>
          </Card>
        </aside>

        <section className="grid flex-1 gap-4 md:grid-cols-2">
          {visible.length === 0 && (
            <Card className="md:col-span-2">
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No doctors match this search yet. Try another specialty, or ask the booking assistant.
              </CardContent>
            </Card>
          )}
          {visible.map((d) => (
            <DoctorCard key={d.id} doctor={d} />
          ))}
        </section>
      </div>
    </div>
  );
}
