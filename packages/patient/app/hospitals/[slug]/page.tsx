import { Building2, MapPin } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DoctorCard } from '@/components/doctor-card';
import { Card, CardContent } from '@/components/ui/card';
import { DoctorCard as DoctorCardData, getJson, Hospital } from '@/lib/api';
import { toneFor } from '@/lib/tones';

export default async function HospitalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [hospitals, doctors] = await Promise.all([
    getJson<Hospital[]>('/patient/hospitals'),
    getJson<DoctorCardData[]>(`/patient/doctors?hospital=${encodeURIComponent(slug)}`),
  ]);
  const hospital = hospitals.find((h) => h.slug === slug);
  if (!hospital) notFound();
  const tone = toneFor(hospital.slug);

  return (
    <div className="space-y-8">
      <nav className="text-sm text-muted-foreground">
        <Link href="/hospitals" className="hover:text-foreground">Hospitals</Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{hospital.name}</span>
      </nav>

      <section className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${tone.bg} p-8 text-white md:p-12`}>
        <div className="absolute -right-10 -top-10 size-56 rounded-full bg-white/10" />
        <div className="absolute -bottom-16 right-24 size-40 rounded-full bg-white/10" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-3">
            <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-white/20">
              <Building2 className="size-7" />
            </span>
            <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{hospital.name}</h1>
            {hospital.address && (
              <p className="flex items-center gap-2 text-white/90">
                <MapPin className="size-4" /> {hospital.address}
              </p>
            )}
          </div>
          <p className="rounded-xl bg-white/15 px-4 py-3 text-sm backdrop-blur">
            {doctors.length} {doctors.length === 1 ? 'doctor' : 'doctors'} taking appointments
          </p>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Doctors at {hospital.name}</h2>
        {doctors.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              No doctors are taking appointments here yet.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {doctors.map((d) => (
              <DoctorCard key={d.id} doctor={d} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
