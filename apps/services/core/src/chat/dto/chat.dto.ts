import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  ValidateNested,
} from 'class-validator';

export class ChatTurnDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @Length(1, 2000)
  content!: string;
}

export class ChatMessageDto {
  // The client keeps the conversation and sends the recent turns each time, so the server stores nothing.
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ChatTurnDto)
  messages!: ChatTurnDto[];

  // Set by the embed widget. Omitted in the patient marketplace.
  @IsOptional()
  @IsString()
  @Length(10, 100)
  hospitalKey?: string;

  // The patient's IANA timezone, from the browser. An unknown value is ignored, and the hospital's is used.
  @IsOptional()
  @IsString()
  @Length(1, 64)
  timezone?: string;
}

export class ChatConfirmDto {
  @IsString()
  doctorId!: string;

  // The patient's IANA timezone, from the browser. Used for the confirmation email only.
  @IsOptional()
  @IsString()
  @Length(1, 64)
  timezone?: string;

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

  @IsOptional()
  @IsString()
  @Length(10, 100)
  hospitalKey?: string;

  @IsOptional()
  @IsIn(['in_person', 'video'])
  visitType?: 'in_person' | 'video';

  // For a doctor with a fee: pay now by card, or at the hospital. Cash is the default.
  @IsOptional()
  @IsIn(['card', 'cash'])
  paymentMethod?: 'card' | 'cash';
}
