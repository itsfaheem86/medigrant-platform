import { IsIn, IsOptional, IsString, Length } from 'class-validator';

// The hospital's name, address and timezone. The timezone is checked in the service against the IANA list.
// Existing bookings keep the timezone they were made in, so changing it does not move them.
export class UpdateHospitalDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  address?: string;

  @IsOptional()
  @IsString()
  @Length(1, 64)
  timezone?: string;
}

export class LogoPresignDto {
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  contentType!: 'image/jpeg' | 'image/png' | 'image/webp';
}

export class LogoConfirmDto {
  @IsString()
  @Length(10, 300)
  key!: string;
}
