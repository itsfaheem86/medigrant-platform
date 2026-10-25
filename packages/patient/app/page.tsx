import {
  Activity,
  Baby,
  CalendarCheck,
  Eye,
  HeartPulse,
  Search,
  Smile,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { AssistantSheet } from '@/components/assistant-sheet';
import { DoctorCard } from '@/components/doctor-card';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DoctorCard as DoctorCardData, getJson, QaEntry, Specialty } from '@/lib/api';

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
      {/* Hero with search */}
      <section className="grid items-center gap-10 md:grid-cols-[1.1fr_1fr]">
        <div className="space-y-6">
          <p className="inline-flex items-center gap-2 rounded-full bg-background px-3 py-1 text-xs font-medium text-muted-foreground ring-1 ring-border">
            <CalendarCheck className="size-3.5" /> Online booking across partner hospitals
          </p>
          <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">
            See the right doctor, at a time that works for you.
          </h1>
          <p className="max-w-lg text-lg text-muted-foreground">
            Browse doctors by specialty, pick a free slot, and book in a minute. Or describe what you need to the booking
            assistant and it will find the time for you.
          </p>

          <form action="/doctors" method="get" className="flex max-w-lg gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input name="q" placeholder="Search a doctor or hospital" className="h-11 pl-9" />
            </div>
            <Button type="submit" size="lg">Search</Button>
          </form>

          <div className="flex flex-wrap gap-3">
            <AssistantSheet />
            <Button variant="ghost" asChild>
              <Link href="/doctors">Browse all doctors</Link>
            </Button>
          </div>
        </div>

        <div className="relative hidden md:block">
          <div className="absolute -inset-4 -z-10 rounded-3xl bg-primary/5" />
          <Card className="space-y-4 p-6">
            <p className="text-sm font-medium text-muted-foreground">Next available</p>
            {featured.slice(0, 3).map((d) => (
              <Link key={d.id} href={`/doctors/${d.id}`} className="flex items-center justify-between rounded-lg border p-3 hover:bg-accent">
                <div>
                  <p className="font-medium">{d.displayName}</p>
                  <p className="text-xs text-muted-foreground">{d.hospital.name}</p>
                </div>
                <span className="text-xs text-muted-foreground">View times</span>
              </Link>
            ))}
          </Card>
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
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {specialties.map((s) => {
            const Icon = SPECIALTY_ICON[s.slug] ?? Stethoscope;
            return (
              <Link key={s.id} href={`/doctors?specialty=${s.slug}`} className="group">
                <Card className="h-full transition-shadow group-hover:shadow-md">
                  <CardContent className="flex items-center gap-3 p-4">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="size-5" />
                    </span>
                    <span className="font-medium">{s.name}</span>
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
          { title: 'Choose a doctor', text: 'Filter by specialty or hospital and see each doctor’s profile.' },
          { title: 'Pick a free time', text: 'Times are shown in your timezone, and only open slots appear.' },
          { title: 'Confirm by email', text: 'Your booking is confirmed straight away, with a confirmation email.' },
        ].map((step, i) => (
          <Card key={step.title}>
            <CardContent className="space-y-2 p-6">
              <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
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
        <section className="rounded-2xl bg-background p-8 ring-1 ring-border">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">Common questions</h2>
              <p className="text-muted-foreground">Answers about booking, visits and our services.</p>
            </div>
            <Button variant="outline" asChild>
              <Link href="/qna">All questions</Link>
            </Button>
          </div>
          <ul className="mt-6 grid gap-3 md:grid-cols-2">
            {qa.slice(0, 4).map((q) => (
              <li key={q.id} className="rounded-lg bg-muted/50 p-4">
                <p className="font-medium">{q.question}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
