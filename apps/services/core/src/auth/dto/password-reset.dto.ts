import { IsEmail, IsString, Length, MinLength } from 'class-validator';

export class ForgotPasswordDto {
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  // The token from the emailed link.
  @IsString()
  @Length(20, 200)
  token!: string;

  @IsString()
  @MinLength(8)
  password!: string;
}
