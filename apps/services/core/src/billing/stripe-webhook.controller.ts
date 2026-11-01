import { BadRequestException, Controller, HttpCode, Logger, Post, RawBodyRequest, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import type Stripe from 'stripe';
import type { Prisma } from '../generated/prisma/client';
import { MailerService } from '../mail/mailer.service';
import { PrismaService } from '../prisma/prisma.service';
import { applyStripeEvent, DuplicateSubscriptionError } from './apply-stripe-event';
import { claimWebhookEvent, markWebhookEvent } from './webhook-events';
import { StripeService } from './stripe.service';

// Public route, but every request must carry a valid Stripe signature over the raw body.
@ApiExcludeController()
@Controller('billing')
export class StripeWebhookController {
  private readonly logger = new Logger('StripeWebhook');

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
    private readonly mailer: MailerService,
    private readonly config: ConfigService,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  async webhook(@Req() req: RawBodyRequest<Request>) {
    const signature = req.headers['stripe-signature'];
    if (typeof signature !== 'string' || !req.rawBody) {
      throw new BadRequestException('Missing Stripe signature');
    }

    const client = this.stripe.assertConfigured();
    let event: Stripe.Event;
    try {
      event = client.webhooks.constructEvent(req.rawBody, signature, this.stripe.webhookSecret);
    } catch {
      throw new BadRequestException('Invalid Stripe signature');
    }

    // Record the event before applying it, so failures and retries are visible.
    if ((await claimWebhookEvent(this.prisma, event)) === 'duplicate') {
      return { received: true, result: 'duplicate' };
    }

    try {
      const result = await applyStripeEvent(this.prisma, event, client);
      await this.markOutcome(event, result);
      return { received: true, result };
    } catch (err) {
      if (err instanceof DuplicateSubscriptionError) {
        // A person decides this one, so Stripe is told it was received. Retrying would not change the answer.
        await this.markOutcome(event, 'review', err.message, true);
        return { received: true, result: 'review' };
      }
      // The change rolled back. Record the failure, then return the error so Stripe retries.
      await this.markFailed(event, err);
      throw err;
    }
  }

  // If recording the outcome fails, the change has already been applied. The event stays 'received' and the retry
  // applies it again, which is safe because every handler is idempotent.
  private async markOutcome(
    event: Stripe.Event,
    result: 'applied' | 'ignored' | 'review',
    error?: string,
    alert = false,
  ): Promise<void> {
    try {
      await markWebhookEvent(this.prisma, event.id, result, error, alert ? (tx) => this.queueAlert(tx, event, 'review', error ?? '') : undefined);
    } catch (err) {
      this.logger.error(`Could not record outcome of ${event.id}: ${String(err)}`);
    }
  }

  private async markFailed(event: Stripe.Event, err: unknown): Promise<void> {
    const message = err instanceof Error ? err.message : String(err);
    try {
      // Stripe retries a failed event many times. Only the first failure queues an alert.
      await markWebhookEvent(this.prisma, event.id, 'failed', message, (tx, row) =>
        row.attempts === 1 ? this.queueAlert(tx, event, 'failed', message) : Promise.resolve(),
      );
    } catch (recordErr) {
      this.logger.error(`Could not record failure of ${event.id}: ${String(recordErr)}`);
    }
  }

  // Queues an email to the operator, if OPS_ALERT_EMAIL is set. Without it, the event is still on the Webhook events page.
  private queueAlert(tx: Prisma.TransactionClient, event: Stripe.Event, status: 'failed' | 'review', error: string): Promise<void> {
    const to = this.config.get<string>('OPS_ALERT_EMAIL');
    if (!to) return Promise.resolve();
    return this.mailer.queueWebhookAlert(tx, to, {
      eventId: event.id,
      eventType: event.type,
      status,
      error,
      dashboardUrl: `${this.stripe.appUrl}/platform/webhooks`,
    });
  }
}
