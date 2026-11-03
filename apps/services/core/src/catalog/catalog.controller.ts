import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

class DoctorListQueryDto {
  @IsOptional()
  @IsString()
  @Length(1, 80)
  specialty?: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  hospital?: string; // hospital slug
}

// Public marketplace reads. RLS limits every row to active hospitals.
@ApiTags('patient')
@Controller('patient')
export class CatalogController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Get('specialties')
  specialties() {
    return this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.specialty.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true } }),
    );
  }

  // Platform-wide answers plus the public answers of active hospitals. RLS applies the same rule.
  @Get('qa')
  qa() {
    return this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.qaEntry.findMany({
        orderBy: { createdAt: 'asc' },
        select: { id: true, question: true, answer: true },
      }),
    );
  }

  @Get('hospitals')
  hospitals() {
    return this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.hospital.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true, address: true, timezone: true },
      }),
    );
  }

  @Get('doctors')
  async doctors(@Query() query: DoctorListQueryDto) {
    const rows = await this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.doctor.findMany({
        take: 50,
        orderBy: { displayName: 'asc' },
        where: {
          active: true,
          ...(query.hospital ? { hospital: { slug: query.hospital } } : {}),
          ...(query.specialty
            ? { specialties: { some: { specialty: { slug: query.specialty } } } }
            : {}),
        },
        select: {
          id: true,
          slug: true,
          displayName: true,
          photoKey: true,
          durationMinutes: true,
          feeCents: true,
          hospital: { select: { name: true, slug: true, address: true, currency: true } },
          specialties: { select: { specialty: { select: { name: true, slug: true } } } },
        },
      }),
    );
    return rows.map(({ photoKey, ...doctor }) => ({ ...doctor, photoUrl: this.storage.publicUrl(photoKey) }));
  }

  // Public profile by slug. The internal id is returned too, for booking calls.
  @Get('doctors/:slug')
  async doctor(@Param('slug') slug: string) {
    const doctor = await this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.doctor.findUnique({
        where: { slug, active: true },
        select: {
          id: true,
          slug: true,
          displayName: true,
          photoKey: true,
          durationMinutes: true,
          slotIntervalMinutes: true,
          offersInPerson: true,
          offersVideo: true,
          // The fee, and whether the patient can pay it by card here. Cash at the hospital is always possible.
          feeCents: true,
          hospital: { select: { name: true, slug: true, address: true, timezone: true, currency: true, cardPaymentsEnabled: true } },
          specialties: { select: { specialty: { select: { name: true, slug: true } } } },
        },
      }),
    );
    if (!doctor) throw new NotFoundException('Doctor not found');
    const { photoKey, ...rest } = doctor;
    return { ...rest, photoUrl: this.storage.publicUrl(photoKey) };
  }
}
