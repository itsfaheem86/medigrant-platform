import { BadRequestException, Controller, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import type Stripe from 'stripe';
import { PrismaService } from '../prisma/prisma.service';
import { applyStripeEvent } from './apply-stripe-event';
import { StripeService } from './stripe.service';

// Public route, but every request must carry a valid Stripe signature over the raw body.
@ApiExcludeController()
@Controller('billing')
export class StripeWebhookController {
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

    const result = await applyStripeEvent(this.prisma, event);
    return { received: true, result };
  }
}
