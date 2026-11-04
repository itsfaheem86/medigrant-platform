import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';

// Currencies a hospital can charge in. All are ones Stripe settles in the regions Medigrant serves.
export const HOSPITAL_CURRENCIES = ['usd', 'aud', 'nzd', 'cad', 'gbp', 'eur', 'sgd', 'inr'] as const;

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

  // Doctor fees and booking prices are in this currency. Existing bookings keep the currency they were made in.
  @IsOptional()
  @IsIn(HOSPITAL_CURRENCIES)
  currency?: (typeof HOSPITAL_CURRENCIES)[number];

  // Websites the chat assistant may run on, as origins (https://clinic.example). Only these pages can use the embed key.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Matches(/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i, { each: true, message: 'Each website must look like https://clinic.example' })
  allowedOrigins?: string[];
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
