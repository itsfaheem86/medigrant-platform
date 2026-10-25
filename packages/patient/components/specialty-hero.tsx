import { ArrowLeft, X } from 'lucide-react';
import Link from 'next/link';
import { specialtyInfo } from '@/lib/specialties';
import { SPECIALTY_TONE, toneFor } from '@/lib/tones';

// Header shown when the doctors list is filtered to one specialty. Colour and icon match the home page.
export function SpecialtyHero({
  slug,
  name,
  doctorCount,
  clearHref,
}: {
  slug: string;
  name: string;
  doctorCount: number;
  clearHref: string;
}) {
  const tone = SPECIALTY_TONE[slug] ?? toneFor(slug);
  const { icon: Icon, description } = specialtyInfo(slug);

  return (
    <section className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${tone.bg} p-6 text-white shadow-lg md:p-10`}>
      {/* Decorative circles, kept in the background */}
      <div className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-24 right-40 size-56 rounded-full bg-white/10" />

      <div className="relative flex flex-col gap-6">
        <Link
          href={clearHref}
          className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white/90 hover:bg-white/25"
        >
          <ArrowLeft className="size-3.5" /> All specialties
        </Link>

        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-5">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-white text-foreground shadow-xl">
              <Icon className="size-8" />
            </span>
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-white/80">Specialty</p>
              <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{name}</h1>
              <p className="max-w-xl text-white/90">{description}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="rounded-2xl bg-white/15 px-5 py-3 text-center backdrop-blur">
              <p className="text-3xl font-semibold tabular-nums">{doctorCount}</p>
              <p className="text-xs text-white/80">{doctorCount === 1 ? 'doctor' : 'doctors'} available</p>
            </div>
            <Link
              href={clearHref}
              aria-label="Clear specialty filter"
              className="flex size-10 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
            >
              <X className="size-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
