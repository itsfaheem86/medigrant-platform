import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { DoctorCard as DoctorCardData, initialsOf } from '@/lib/api';

// One doctor in a grid. Shows the photo, public name, specialties, and hospital.
export function DoctorCard({ doctor }: { doctor: DoctorCardData }) {
  return (
    <Link href={`/doctors/${doctor.id}`} className="group block">
      <Card className="h-full transition-shadow group-hover:shadow-md">
        <CardContent className="flex gap-4 p-5">
          <Avatar className="size-16 shrink-0">
            {doctor.photoUrl && <AvatarImage src={doctor.photoUrl} alt={doctor.displayName} className="object-cover" />}
            <AvatarFallback className="text-base">{initialsOf(doctor.displayName)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 space-y-2">
            <div>
              <p className="truncate font-semibold group-hover:underline">{doctor.displayName}</p>
              <p className="truncate text-sm text-muted-foreground">{doctor.hospital.name}</p>
            </div>
            <div className="flex flex-wrap gap-1">
              {doctor.specialties.length === 0 && <Badge variant="secondary">General</Badge>}
              {doctor.specialties.map((s) => (
                <Badge key={s.specialty.slug} variant="secondary">{s.specialty.name}</Badge>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{doctor.durationMinutes} minute appointments</p>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
