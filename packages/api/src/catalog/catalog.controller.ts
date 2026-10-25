import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';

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
  constructor(private readonly prisma: PrismaService) {}

  @Get('specialties')
  specialties() {
    return this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.specialty.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true } }),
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
  doctors(@Query() query: DoctorListQueryDto) {
    return this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.doctor.findMany({
        take: 50,
        orderBy: { displayName: 'asc' },
        where: {
          ...(query.hospital ? { hospital: { slug: query.hospital } } : {}),
          ...(query.specialty
            ? { specialties: { some: { specialty: { slug: query.specialty } } } }
            : {}),
        },
        select: {
          id: true,
          displayName: true,
          durationMinutes: true,
          hospital: { select: { name: true, slug: true, address: true } },
          specialties: { select: { specialty: { select: { name: true, slug: true } } } },
        },
      }),
    );
  }

  @Get('doctors/:id')
  async doctor(@Param('id') id: string) {
    const doctor = await this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.doctor.findUnique({
        where: { id },
        select: {
          id: true,
          displayName: true,
          durationMinutes: true,
          slotIntervalMinutes: true,
          hospital: { select: { name: true, slug: true, address: true, timezone: true } },
          specialties: { select: { specialty: { select: { name: true, slug: true } } } },
        },
      }),
    );
    if (!doctor) throw new NotFoundException('Doctor not found');
    return doctor;
  }
}
