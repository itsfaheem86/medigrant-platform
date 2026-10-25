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

@ApiTags('patient')
@Controller('patient/doctors')
export class SlotsController {
  constructor(private readonly slots: SlotsService) {}

  @Get(':id/availability')
  getAvailability(@Param('id') id: string, @Query('days') days?: string) {
    const count = Math.min(31, Math.max(1, Number(days ?? 31) || 31));
    return this.slots.getAvailableDates(id, count);
  }

  @Get(':id/slots')
  getSlots(@Param('id') id: string, @Query() query: SlotQueryDto) {
    return this.slots.getOpenSlots(id, query.from, query.to, query.timezone);
  }
}
