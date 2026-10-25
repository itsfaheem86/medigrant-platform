import { Activity, ArrowRight, Baby, CalendarCheck, Eye, HeartPulse, Search, Smile, Stethoscope, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { AssistantSheet } from '@/components/assistant-sheet';
import { DoctorCard } from '@/components/doctor-card';
import { HeroIllustration } from '@/components/hero-illustration';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DoctorCard as DoctorCardData, getJson, QaEntry, Specialty } from '@/lib/api';
import { SPECIALTY_TONE, toneFor } from '@/lib/tones';

// Icons for known specialties. Anything else gets the generic stethoscope.
const SPECIALTY_ICON: Record<string, LucideIcon> = {
  cardiology: HeartPulse,
  gastroenterology: Activity,
  dermatology: Smile,
  'general-practice': Stethoscope,
  pediatrics: Baby,
  ophthalmology: Eye,
};

export default async function HomePage() {
  const [specialties, doctors, qa] = await Promise.all([
    getJson<Specialty[]>('/patient/specialties'),
    getJson<DoctorCardData[]>('/patient/doctors'),
    getJson<QaEntry[]>('/patient/qa'),
  ]);
  const featured = doctors.slice(0, 4);

  return (
    <div className="space-y-16">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-50 via-white to-indigo-50 p-6 ring-1 ring-border md:p-12">
        <div className="absolute -left-16 -top-16 size-64 rounded-full bg-teal-200/40 blur-3xl" />
        <div className="absolute -bottom-20 right-0 size-72 rounded-full bg-indigo-200/40 blur-3xl" />
        <div className="relative grid items-center gap-10 md:grid-cols-[1.1fr_1fr]">
          <div className="space-y-6">
            <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-teal-700 shadow-sm ring-1 ring-teal-200">
              <CalendarCheck className="size-3.5" /> Online booking across partner hospitals
            </p>
            <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">
              See the right doctor, <span className="bg-gradient-to-r from-teal-600 to-indigo-600 bg-clip-text text-transparent">at a time that works for you.</span>
            </h1>
            <p className="max-w-lg text-lg text-muted-foreground">
              Browse doctors by specialty, pick a free slot, and book in a minute. Or describe what you need to the
              booking assistant and it will find the time for you.
            </p>

            <form action="/doctors" method="get" className="flex max-w-lg gap-2 rounded-2xl bg-white p-2 shadow-md ring-1 ring-border">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input name="q" placeholder="Search a doctor or hospital" className="h-11 border-0 pl-9 shadow-none focus-visible:ring-0" />
              </div>
              <Button type="submit" size="lg" className="bg-gradient-to-r from-teal-600 to-indigo-600 text-white hover:opacity-90">
                Search
              </Button>
            </form>

            <div className="flex flex-wrap gap-3">
              <AssistantSheet />
              <Button variant="ghost" asChild>
                <Link href="/doctors">Browse all doctors <ArrowRight /></Link>
              </Button>
            </div>
          </div>

          <HeroIllustration className="h-auto w-full drop-shadow-xl" />
        </div>
      </section>

      {/* Specialties */}
      <section className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Find care by specialty</h2>
            <p className="text-muted-foreground">Start with what you need.</p>
          </div>
          <Link href="/doctors" className="text-sm font-medium text-primary hover:underline">
            All doctors
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {specialties.map((s) => {
            const Icon = SPECIALTY_ICON[s.slug] ?? Stethoscope;
            const tone = SPECIALTY_TONE[s.slug] ?? toneFor(s.slug);
            return (
              <Link key={s.id} href={`/doctors?specialty=${s.slug}`} className="group">
                <Card className={`h-full overflow-hidden ring-1 ${tone.ring} transition-all group-hover:-translate-y-0.5 group-hover:shadow-lg`}>
                  <CardContent className="flex flex-col gap-4 p-5">
                    <span className={`flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br ${tone.bg} text-white shadow`}>
                      <Icon className="size-6" />
                    </span>
                    <span className="font-semibold">{s.name}</span>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Featured doctors */}
      <section className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Doctors taking appointments</h2>
            <p className="text-muted-foreground">Meet the team and book directly.</p>
          </div>
          <Link href="/doctors" className="text-sm font-medium text-primary hover:underline">
            See all
          </Link>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {featured.map((d) => (
            <DoctorCard key={d.id} doctor={d} />
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="grid gap-4 md:grid-cols-3">
        {[
          { title: 'Choose a doctor', text: 'Filter by specialty or hospital and see each doctor’s profile.', tone: 'from-teal-500 to-emerald-600' },
          { title: 'Pick a free time', text: 'Times are shown in your timezone, and only open slots appear.', tone: 'from-indigo-500 to-violet-600' },
          { title: 'Confirm by email', text: 'Your booking is confirmed straight away, with a confirmation email.', tone: 'from-rose-500 to-pink-600' },
        ].map((step, i) => (
          <Card key={step.title} className="overflow-hidden">
            <CardContent className="space-y-3 p-6">
              <span className={`flex size-10 items-center justify-center rounded-full bg-gradient-to-br ${step.tone} text-sm font-semibold text-white`}>
                {i + 1}
              </span>
              <p className="font-semibold">{step.title}</p>
              <p className="text-sm text-muted-foreground">{step.text}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      {/* Q&A teaser */}
      {qa.length > 0 && (
        <section className="rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-700 p-8 text-white md:p-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">Common questions</h2>
              <p className="text-white/80">Answers about booking, visits and our services.</p>
            </div>
            <Button variant="secondary" asChild>
              <Link href="/qna">All questions</Link>
            </Button>
          </div>
          <ul className="mt-6 grid gap-3 md:grid-cols-2">
            {qa.slice(0, 4).map((q) => (
              <li key={q.id} className="rounded-xl bg-white/10 p-4 backdrop-blur">
                <p className="font-medium">{q.question}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
