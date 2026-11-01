import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { DoctorCard as DoctorCardData, initialsOf } from '@/lib/api';
import { toneFor } from '@/lib/tones';

// One doctor in a grid. Shows the photo, or a coloured monogram until a photo is uploaded.
export function DoctorCard({ doctor }: { doctor: DoctorCardData }) {
  const tone = toneFor(doctor.id);
  return (
    <Link href={`/doctors/${doctor.slug}`} className="group block">
      <Card className="h-full overflow-hidden transition-all group-hover:-translate-y-0.5 group-hover:shadow-lg">
        <div className={`h-1.5 bg-gradient-to-r ${tone.bg}`} />
        <CardContent className="flex gap-4 p-5">
          <Avatar className="size-16 shrink-0 ring-4 ring-background">
            {doctor.photoUrl && <AvatarImage src={doctor.photoUrl} alt={doctor.displayName} className="object-cover" />}
            <AvatarFallback className={`bg-gradient-to-br ${tone.bg} text-base font-semibold text-white`}>
              {initialsOf(doctor.displayName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 space-y-2">
            <div>
              <p className="truncate font-semibold group-hover:underline">{doctor.displayName}</p>
              <p className="truncate text-sm text-muted-foreground">{doctor.hospital.name}</p>
            </div>
            <div className="flex flex-wrap gap-1">
              {doctor.specialties.length === 0 && <Badge className={tone.soft}>General</Badge>}
              {doctor.specialties.map((s) => (
                <Badge key={s.specialty.slug} className={tone.soft}>{s.specialty.name}</Badge>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{doctor.durationMinutes} minute appointments</p>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
