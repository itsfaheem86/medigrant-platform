import { IsEmail, IsIn, IsOptional, IsString, Length, Matches, MinLength } from 'class-validator';

export class RegisterHospitalDto {
  @IsString()
  @Length(2, 120)
  hospitalName!: string;

  @IsString()
  @Matches(/^[a-z0-9-]+$/, { message: 'slug may only contain lowercase letters, digits and hyphens' })
  @Length(3, 60)
  slug!: string;

  // IANA timezone, for example America/New_York. Validated in the service.
  @IsString()
  timezone!: string;

  @IsOptional()
  @IsString()
  @Length(0, 300)
  address?: string;

  @IsString()
  @Length(2, 120)
  adminName!: string;

  @IsEmail()
  adminEmail!: string;

  @IsString()
  @MinLength(10)
  password!: string;

  @IsIn(['free', 'pro'])
  plan!: 'free' | 'pro';
}
