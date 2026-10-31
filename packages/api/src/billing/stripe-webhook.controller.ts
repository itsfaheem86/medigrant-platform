import { BadRequestException, Controller, HttpCode, Logger, Post, RawBodyRequest, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import type Stripe from 'stripe';
import { PrismaService } from '../prisma/prisma.service';
import { applyStripeEvent, StripeEventResult } from './apply-stripe-event';
import { recordPaymentAudit } from './payment-audit';
import { StripeService } from './stripe.service';

// Public route, but every request must carry a valid Stripe signature over the raw body.
@ApiExcludeController()
@Controller('billing')
export class StripeWebhookController {
  private readonly logger = new Logger('StripeWebhook');

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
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

    let result: StripeEventResult;
    try {
      result = await applyStripeEvent(this.prisma, event);
    } catch (err) {
      // The change rolled back. Record the failed attempt, then return the error so Stripe retries the event.
      await this.recordFailure(event, err);
      throw err;
    }
    return { received: true, result };
  }

  // Failed attempts carry no event ID, so every retry gets its own row. If the audit write itself fails
  // (for example, the database is down), log it and keep the original error going back to Stripe.
  private async recordFailure(event: Stripe.Event, err: unknown): Promise<void> {
    const message = err instanceof Error ? err.message : String(err);
    try {
      await this.prisma.withTenant({ role: 'owner' }, (tx) =>
        recordPaymentAudit(tx, {
          source: 'stripe_webhook',
          action: 'webhook_failed',
          status: 'failed',
          eventType: event.type,
          error: message.slice(0, 500),
          detail: { eventId: event.id },
        }),
      );
    } catch (auditErr) {
      this.logger.error(`Could not record failed webhook ${event.id}: ${String(auditErr)}`);
    }
  }
}
