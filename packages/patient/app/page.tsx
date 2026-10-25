import Link from 'next/link';
import { ChatSection } from '@/components/ChatSection';
import { getJson, Specialty } from '@/lib/api';

export default async function HomePage() {
  const specialties = await getJson<Specialty[]>('/patient/specialties');

  return (
    <div className="grid gap-10 md:grid-cols-[1fr_22rem]">
      <section className="space-y-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Book a doctor in a few minutes</h1>
          <p className="mt-2 text-slate-600">
            Browse doctors across partner hospitals, or describe what you need and the assistant will find a time.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {specialties.map((s) => (
            <Link
              key={s.id}
              href={`/doctors?specialty=${s.slug}`}
              className="rounded-full bg-white px-3 py-1.5 text-sm ring-1 ring-slate-200 hover:ring-[var(--chat-brand)]"
            >
              {s.name}
            </Link>
          ))}
        </div>
      </section>

      <aside>
        <ChatSection />
      </aside>
    </div>
  );
}
