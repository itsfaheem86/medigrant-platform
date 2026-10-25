import { CalendarDays, MapPin, Timer } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookingPanel } from '@/components/booking-panel';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { API_URL, DoctorProfile, getJson, initialsOf } from '@/lib/api';
import { toneFor } from '@/lib/tones';

export default async function DoctorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const res = await fetch(`${API_URL}/patient/doctors/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Could not load doctor (${res.status})`);
  const doctor = (await res.json()) as DoctorProfile;
  // Bookable days come from the server, so the calendar is ready on first paint.
  const availability = await getJson<{ timezone: string; dates: string[] }>(
    `/patient/doctors/${encodeURIComponent(doctor.slug)}/availability`,
  );

  return (
    <div className="space-y-6">
      <nav className="text-sm text-muted-foreground">
        <Link href="/doctors" className="hover:text-foreground">Doctors</Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{doctor.displayName}</span>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1fr_26rem] lg:items-start">
        <div className="space-y-6">
          <Card>
            <CardContent className="flex flex-col gap-6 p-6 sm:flex-row">
              <Avatar className="size-32 shrink-0 rounded-2xl">
                {doctor.photoUrl && (
                  <AvatarImage src={doctor.photoUrl} alt={doctor.displayName} className="object-cover" />
                )}
                <AvatarFallback className={`rounded-2xl bg-gradient-to-br ${toneFor(doctor.slug).bg} text-3xl font-semibold text-white`}>
                  {initialsOf(doctor.displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="space-y-3">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight">{doctor.displayName}</h1>
                  <p className="text-muted-foreground">{doctor.hospital.name}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {doctor.specialties.length === 0 && <Badge variant="secondary">General practice</Badge>}
                  {doctor.specialties.map((s) => (
                    <Badge key={s.specialty.slug} variant="secondary">{s.specialty.name}</Badge>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-3">
            <Info icon={Timer} title="Appointment" text={`${doctor.durationMinutes} minutes`} />
            <Info icon={CalendarDays} title="Slots start" text={`Every ${doctor.slotIntervalMinutes} minutes`} />
            <Info icon={MapPin} title="Location" text={doctor.hospital.address ?? doctor.hospital.name} />
          </div>

          <Card>
            <CardContent className="space-y-2 p-6 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">Before your visit</p>
              <p>Arrive a few minutes early and bring any recent test results. If your symptoms are urgent, call your local
                emergency number instead of booking.</p>
            </CardContent>
          </Card>
        </div>

        <BookingPanel
          doctorId={doctor.id}
          doctorSlug={doctor.slug}
          durationMinutes={doctor.durationMinutes}
          hospitalTimezone={doctor.hospital.timezone}
          availableDates={availability.dates}
        />
      </div>
    </div>
  );
}

function Info({ icon: Icon, title, text }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string }) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{title}</p>
          <p className="text-sm font-medium">{text}</p>
        </div>
      </CardContent>
    </Card>
  );
}
