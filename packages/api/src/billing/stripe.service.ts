import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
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

  // Stripe's PDF for a paid invoice, marked as paid. Fetched fresh each time, because Stripe's links expire.
  async invoicePdfUrl(invoiceId: string): Promise<{ url: string }> {
    const invoice = await this.assertConfigured().invoices.retrieve(invoiceId);
    if (!invoice.invoice_pdf) throw new NotFoundException('Stripe has no PDF for this invoice yet');
    return { url: invoice.invoice_pdf };
  }

  // Stripe's customer portal, opened straight on the card form. Cancelling stays in our app, so the period-end rules
  // and the audit trail always apply. Stripe hosts the form, so card details never reach our servers.
  async paymentMethodPortalUrl(customerId: string, returnUrl: string): Promise<{ url: string }> {
    const client = this.assertConfigured();
    const configuration = await this.portalConfiguration(client);
    const session = await client.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
      configuration,
      flow_data: { type: 'payment_method_update' },
    });
    return { url: session.url };
  }

  private portalConfigurationId: string | null = null;

  // Our portal settings: update the card and see invoices, nothing else. Created once in Stripe, then reused.
  private async portalConfiguration(client: Stripe): Promise<string> {
    if (this.portalConfigurationId) return this.portalConfigurationId;
    const existing = await client.billingPortal.configurations.list({ active: true, limit: 100 });
    const ours =
      existing.data.find((c) => c.metadata?.app === 'medigrant') ??
      (await client.billingPortal.configurations.create({
        metadata: { app: 'medigrant' },
        features: {
          payment_method_update: { enabled: true },
          invoice_history: { enabled: true },
        },
      }));
    this.portalConfigurationId = ours.id;
    return ours.id;
  }

  get appUrl(): string {
    return this.config.get<string>('APP_PUBLIC_URL', 'http://localhost:5173');
  }
}
