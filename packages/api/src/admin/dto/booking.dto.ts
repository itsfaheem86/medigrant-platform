import { IsIn, IsOptional, Matches } from 'class-validator';

const STATUSES = ['confirmed', 'completed', 'cancelled'] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class BookingQueryDto {
  @IsOptional()
  @Matches(DATE, { message: 'from must be YYYY-MM-DD' })
  from?: string;

  @IsOptional()
  @Matches(DATE, { message: 'to must be YYYY-MM-DD' })
  to?: string;

  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];
}

export class UpdateBookingStatusDto {
  @IsIn(STATUSES)
  status!: (typeof STATUSES)[number];
}
