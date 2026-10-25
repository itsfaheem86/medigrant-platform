import Link from 'next/link';
import { DoctorCard, getJson, Specialty } from '@/lib/api';

export default async function DoctorsPage({
  searchParams,
}: {
  searchParams: Promise<{ specialty?: string }>;
}) {
  const { specialty } = await searchParams;
  const [doctors, specialties] = await Promise.all([
    getJson<DoctorCard[]>(`/patient/doctors${specialty ? `?specialty=${encodeURIComponent(specialty)}` : ''}`),
    getJson<Specialty[]>('/patient/specialties'),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Doctors</h1>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href="/doctors" className={!specialty ? 'font-semibold text-[var(--chat-brand)]' : 'text-slate-600'}>
            All
          </Link>
          {specialties.map((s) => (
            <Link
              key={s.id}
              href={`/doctors?specialty=${s.slug}`}
              className={specialty === s.slug ? 'font-semibold text-[var(--chat-brand)]' : 'text-slate-600'}
            >
              {s.name}
            </Link>
          ))}
        </div>
      </div>

      {doctors.length === 0 && <p className="text-slate-600">No doctors match that search yet.</p>}

      <ul className="grid gap-4 sm:grid-cols-2">
        {doctors.map((d) => (
          <li key={d.id}>
            <Link
              href={`/doctors/${d.id}`}
              className="block rounded-xl bg-white p-5 ring-1 ring-slate-200 hover:ring-[var(--chat-brand)]"
            >
              <p className="font-medium">{d.displayName}</p>
              <p className="text-sm text-slate-600">{d.hospital.name}</p>
              <p className="mt-2 text-sm text-slate-500">
                {d.specialties.map((s) => s.specialty.name).join(', ') || 'General'} · {d.durationMinutes} min
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
