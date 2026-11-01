import { IsEmail, IsOptional, IsString, Length, MinLength } from 'class-validator';

export class PatientRegisterDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsOptional()
  @IsString()
  @Length(0, 40)
  phone?: string;
}

export class PatientLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @Length(1, 200)
  password!: string;
}

export class PatientUpdateDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @IsOptional()
  @IsString()
  @Length(0, 40)
  phone?: string;
}

export class PatientPasswordDto {
  @IsString()
  @Length(1, 200)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class PatientForgotDto {
  @IsEmail()
  email!: string;
}

export class PatientResetDto {
  @IsString()
  @Length(20, 200)
  token!: string;

  @IsString()
  @MinLength(8)
  password!: string;
}
