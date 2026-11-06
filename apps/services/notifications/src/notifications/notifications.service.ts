import { Injectable, Logger } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from './mail.service';
import { SendNotificationDto } from './notifications.dto';
import { bookingConfirmationLayout, bookingMovedLayout, Layout, passwordResetLayout, webhookAlertLayout } from './templates';

// A message that can never succeed, such as one that does not validate. Retrying it would not help.
export class InvalidMessageError extends Error {}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly db: PrismaService,
    private readonly mail: MailService,
  ) {}

  // Handles one queue message. It returns when the email is sent, or was sent before. If the send fails it records
  // the failure and throws, so the message stays on the queue for another try.
  async handle(raw: string): Promise<void> {
    const dto = await this.parse(raw);
    const existing = await this.db.notification.findUnique({ where: { id: dto.id } });
    if (existing?.status === 'sent') return;

    await this.db.notification.upsert({
      where: { id: dto.id },
      create: { id: dto.id, type: dto.type, to: dto.to },
      update: {},
    });

    try {
      await this.mail.send(dto.to, this.layoutFor(dto));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.db.notification.update({
        where: { id: dto.id },
        data: { status: 'failed', attempts: { increment: 1 }, lastError: message },
      });
      this.logger.error(`Send ${dto.type} ${dto.id} failed: ${message}`);
      throw err;
    }

    await this.db.notification.update({
      where: { id: dto.id },
      data: { status: 'sent', attempts: { increment: 1 }, sentAt: new Date(), lastError: null },
    });
  }

  private async parse(raw: string): Promise<SendNotificationDto> {
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new InvalidMessageError('Message body is not JSON');
    }
    const dto = plainToInstance(SendNotificationDto, json);
    const errors = await validate(dto);
    if (errors.length > 0) {
      throw new InvalidMessageError(errors.flatMap((e) => Object.values(e.constraints ?? {})).join('; '));
    }
    return dto;
  }

  private layoutFor(dto: SendNotificationDto): Layout {
    switch (dto.type) {
      case 'password_reset':
        return passwordResetLayout(dto.data as { link: string });
      case 'booking_confirmation':
        return bookingConfirmationLayout(dto.data as Parameters<typeof bookingConfirmationLayout>[0]);
      case 'booking_moved':
        return bookingMovedLayout(dto.data as Parameters<typeof bookingMovedLayout>[0]);
      case 'webhook_alert':
        return webhookAlertLayout(dto.data as Parameters<typeof webhookAlertLayout>[0]);
    }
  }
}
