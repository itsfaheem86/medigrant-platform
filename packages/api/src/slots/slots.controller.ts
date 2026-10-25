import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';
import { SlotsService } from './slots.service';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

class SlotQueryDto {
  @Matches(DATE_PATTERN, { message: 'from must be YYYY-MM-DD' })
  from!: string;

  @Matches(DATE_PATTERN, { message: 'to must be YYYY-MM-DD' })
  to!: string;

  // The viewer's IANA timezone, for display only. Defaults to the hospital's timezone.
  @IsOptional()
  @IsString()
  timezone?: string;
}

// Public routes are keyed by the doctor's slug. The slug is resolved to the internal id here.
@ApiTags('patient')
@Controller('patient/doctors')
export class SlotsController {
  constructor(private readonly slots: SlotsService) {}

  @Get(':slug/availability')
  async getAvailability(@Param('slug') slug: string, @Query('days') days?: string) {
    const count = Math.min(31, Math.max(1, Number(days ?? 31) || 31));
    const doctorId = await this.slots.doctorIdFromSlug(slug);
    return this.slots.getAvailableDates(doctorId, count);
  }

  @Get(':slug/slots')
  async getSlots(@Param('slug') slug: string, @Query() query: SlotQueryDto) {
    const doctorId = await this.slots.doctorIdFromSlug(slug);
    return this.slots.getOpenSlots(doctorId, query.from, query.to, query.timezone);
  }
}
