import { Building2, MapPin } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { getJson, Hospital } from '@/lib/api';

export default async function HospitalsPage() {
  const hospitals = await getJson<Hospital[]>('/patient/hospitals');

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Hospitals</h1>
        <p className="text-muted-foreground">Partner hospitals where you can book online.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {hospitals.map((h) => (
          <Card key={h.id}>
            <CardContent className="flex items-start gap-4 p-6">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Building2 className="size-5" />
              </span>
              <div className="space-y-1">
                <p className="font-semibold">{h.name}</p>
                {h.address && (
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <MapPin className="size-3.5" /> {h.address}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">Clinic time: {h.timezone}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
