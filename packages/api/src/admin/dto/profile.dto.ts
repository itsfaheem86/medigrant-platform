import { IsOptional, IsString, Length, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  // Required together with newPassword, so a stolen session cannot change the password silently.
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  newPassword?: string;
}
