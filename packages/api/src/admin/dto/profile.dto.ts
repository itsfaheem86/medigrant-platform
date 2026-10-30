import { IsOptional, IsString, Length, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  // The timezone the person sees times in. Empty goes back to the hospital's. The service checks it against the IANA list.
  @IsOptional()
  @IsString()
  @Length(0, 64)
  timezone?: string;

  // Required together with newPassword, so a stolen session cannot change the password silently.
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  newPassword?: string;
}
