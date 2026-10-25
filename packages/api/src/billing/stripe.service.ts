import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

// Holds the Stripe client and settings. Billing endpoints refuse to run until these are set,
// so a signup never creates a pending hospital that cannot pay.
@Injectable()
export class StripeService {
  private readonly client: Stripe | null;

  constructor(private readonly config: ConfigService) {
    const key = this.config.get<string>('STRIPE_SECRET_KEY');
    this.client = key ? new Stripe(key) : null;
  }

  assertConfigured(): Stripe {
    if (!this.client || !this.config.get<string>('STRIPE_PRO_PRICE_ID')) {
      throw new ServiceUnavailableException('Payments are not configured yet');
    }
    return this.client;
  }

  get webhookSecret(): string {
    const secret = this.config.get<string>('STRIPE_WEBHOOK_SECRET');
    if (!secret) throw new ServiceUnavailableException('Stripe webhooks are not configured');
    return secret;
  }

  get proPriceId(): string {
    return this.config.getOrThrow<string>('STRIPE_PRO_PRICE_ID');
  }

  get appUrl(): string {
    return this.config.get<string>('APP_PUBLIC_URL', 'http://localhost:5173');
  }
}
