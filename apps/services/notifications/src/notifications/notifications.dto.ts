import { IsEmail, IsIn, IsObject, IsUUID } from 'class-validator';

// One message from the queue. The API sets id, and the service uses it to avoid sending the same email twice.
export class SendNotificationDto {
  @IsUUID()
  id!: string;

  @IsIn(['password_reset', 'booking_confirmation', 'booking_moved', 'webhook_alert'])
  type!: 'password_reset' | 'booking_confirmation' | 'booking_moved' | 'webhook_alert';

  @IsEmail()
  to!: string;

  @IsObject()
  data!: Record<string, unknown>;
}
