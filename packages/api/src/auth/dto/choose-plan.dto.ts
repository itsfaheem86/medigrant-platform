import { IsIn, IsString, Length } from 'class-validator';

export class ChoosePlanDto {
  // Returned by POST /auth/register-hospital. Valid for two hours.
  @IsString()
  @Length(20, 2000)
  setupToken!: string;

  @IsIn(['free', 'pro'])
  plan!: 'free' | 'pro';
}
