import { notFound } from 'next/navigation';
import { BookingPanel } from '@/components/BookingPanel';
import { API_URL, DoctorProfile } from '@/lib/api';

export default async function DoctorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await fetch(`${API_URL}/patient/doctors/${encodeURIComponent(id)}`, { cache: 'no-store' });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Could not load doctor (${res.status})`);
  const doctor = (await res.json()) as DoctorProfile;

  return (
    <div className="grid gap-8 md:grid-cols-[1fr_24rem]">
      <section className="space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">{doctor.displayName}</h1>
          <p className="text-slate-600">{doctor.hospital.name}</p>
          {doctor.hospital.address && <p className="text-sm text-slate-500">{doctor.hospital.address}</p>}
        </div>
        <p className="text-sm text-slate-600">
          {doctor.specialties.map((s) => s.specialty.name).join(', ') || 'General practice'} · {doctor.durationMinutes}{' '}
          minute appointments
        </p>
      </section>

      <BookingPanel
        doctorId={doctor.id}
        durationMinutes={doctor.durationMinutes}
        hospitalTimezone={doctor.hospital.timezone}
      />
    </div>
  );
}
