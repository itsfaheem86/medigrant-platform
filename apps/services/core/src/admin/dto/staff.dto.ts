import { Type } from 'class-transformer';
import { SLUG_PATTERN } from '../../doctors/slug';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateStaffDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  // Hospital admins are created with the hospital. Nurses are not part of the model.
  @IsIn(['manager', 'doctor', 'front_desk'])
  role!: 'manager' | 'doctor' | 'front_desk';

  // Public name for doctors. Defaults to the staff name.
  @IsOptional()
  @IsString()
  @Length(2, 120)
  displayName?: string;
}

export class UpdateDoctorDto {
  // Visit types the doctor offers. At least one must stay on.
  @IsOptional()
  @IsBoolean()
  offersInPerson?: boolean;

  @IsOptional()
  @IsBoolean()
  offersVideo?: boolean;

  // Public profile link, for example dr-sara-ahmed. Uniqueness is checked before the update.
  @IsOptional()
  @Matches(SLUG_PATTERN, { message: 'Use lowercase letters, numbers and single hyphens' })
  @Length(3, 60)
  slug?: string;

  @IsOptional()
  @IsString()
  @Length(2, 120)
  displayName?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(240)
  slotIntervalMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(480)
  durationMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  bufferMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10080)
  minNoticeMinutes?: number;

  // Consultation fee in the hospital's currency, in cents. Zero makes bookings free. Set by admins and managers only.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_00)
  feeCents?: number;
}

export class WorkingWindowDto {
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @IsInt()
  @Min(0)
  @Max(1440)
  startMinute!: number;

  @IsInt()
  @Min(0)
  @Max(1440)
  endMinute!: number;
}

export class WorkingHoursDto {
  @IsArray()
  @ArrayMaxSize(42)
  @ValidateNested({ each: true })
  @Type(() => WorkingWindowDto)
  windows!: WorkingWindowDto[];
}

export class SpecialtiesDto {
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  specialtyIds!: string[];
}

export class SlugCheckDto {
  @Matches(SLUG_PATTERN, { message: 'Use lowercase letters, numbers and single hyphens' })
  @Length(3, 60)
  slug!: string;

  // The doctor being edited, so their own current slug is not reported as taken.
  @IsOptional()
  @IsString()
  doctorId?: string;
}

export class PhotoPresignDto {
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  contentType!: 'image/jpeg' | 'image/png' | 'image/webp';
}

export class PhotoConfirmDto {
  @IsString()
  @Length(10, 300)
  key!: string;
}

export class SetActiveDto {
  @IsBoolean()
  active!: boolean;
}

export class DateOverrideDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @IsBoolean()
  unavailable!: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  startMinute?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  endMinute?: number;
}
