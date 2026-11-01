import { IsEmail, IsIn, IsISO8601, IsOptional, IsString, Length, Matches, ValidateIf } from 'class-validator';

// A booking made by front desk for a patient at the clinic. The email is optional, unlike the public form.
export class StaffBookingDto {
  @IsString()
  doctorId!: string;

  // Must match the startUtc of an open slot returned by the doctor's slots endpoint.
  @IsISO8601()
  startUtc!: string;

  @IsString()
  @Length(2, 120)
  patientName!: string;

  @IsOptional()
  @ValidateIf((o: StaffBookingDto) => !!o.patientEmail)
  @IsEmail()
  patientEmail?: string;

  @IsOptional()
  @IsString()
  @Length(5, 30)
  patientPhone?: string;

  @IsOptional()
  @IsString()
  @Length(0, 500)
  reason?: string;

  @IsOptional()
  @IsIn(['in_person', 'video'])
  visitType?: 'in_person' | 'video';
}

// Front desk can correct the patient's details and reason. An empty email clears it.
export class BookingDetailsDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  patientName?: string;

  @IsOptional()
  @ValidateIf((o: BookingDetailsDto) => !!o.patientEmail)
  @IsEmail()
  patientEmail?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 30)
  patientPhone?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 500)
  reason?: string | null;
}

export class MoveBookingDto {
  @IsISO8601()
  startUtc!: string;
}

export class SlotRangeDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be YYYY-MM-DD' })
  from!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be YYYY-MM-DD' })
  to!: string;
}
