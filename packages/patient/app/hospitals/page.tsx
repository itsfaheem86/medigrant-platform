import { ArrowRight, Building2, Clock, MapPin } from 'lucide-react';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { getJson, Hospital } from '@/lib/api';
import { toneFor } from '@/lib/tones';

export default async function HospitalsPage() {
  const hospitals = await getJson<Hospital[]>('/patient/hospitals');

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Hospitals</h1>
        <p className="text-muted-foreground">Partner hospitals where you can book online. Open one to see its doctors.</p>
      </div>

      {hospitals.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">No hospitals yet.</CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {hospitals.map((h) => {
          const tone = toneFor(h.slug);
          return (
            <Link key={h.id} href={`/hospitals/${h.slug}`} className="group block">
              <Card className="h-full overflow-hidden transition-all group-hover:-translate-y-0.5 group-hover:shadow-lg">
                <div className={`flex h-24 items-end bg-gradient-to-r ${tone.bg} p-5`}>
                  <span className="flex size-12 items-center justify-center rounded-xl bg-white/90 text-foreground shadow">
                    <Building2 className="size-6" />
                  </span>
                </div>
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-lg font-semibold group-hover:underline">{h.name}</p>
                    <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
                  </div>
                  {h.address && (
                    <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      <MapPin className="size-3.5" /> {h.address}
                    </p>
                  )}
                  <p className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${tone.soft}`}>
                    <Clock className="size-3" /> Clinic time: {h.timezone}
                  </p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
