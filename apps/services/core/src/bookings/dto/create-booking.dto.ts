import { IsEmail, IsIn, IsISO8601, IsOptional, IsString, Length } from 'class-validator';

export class CreateBookingDto {
  @IsString()
  doctorId!: string;

  // Must match the startUtc of an open slot returned by the slots endpoint.
  @IsISO8601()
  startUtc!: string;

  @IsString()
  @Length(2, 120)
  patientName!: string;

  @IsEmail()
  patientEmail!: string;

  @IsOptional()
  @IsString()
  @Length(5, 30)
  patientPhone?: string;

  @IsOptional()
  @IsString()
  @Length(0, 500)
  reason?: string;

  // The patient's IANA timezone, from the browser. Used only for the confirmation email. Unknown values are ignored.
  @IsOptional()
  @IsString()
  @Length(1, 64)
  timezone?: string;

  // In-person is the default. A video visit needs a doctor who offers video.
  @IsOptional()
  @IsIn(['in_person', 'video'])
  visitType?: 'in_person' | 'video';

  // How a booking with a fee is paid. Card holds the slot until the payment arrives; cash is paid at the hospital.
  // Ignored when the doctor charges nothing. Cash is the default.
  @IsOptional()
  @IsIn(['card', 'cash'])
  paymentMethod?: 'card' | 'cash';
}
