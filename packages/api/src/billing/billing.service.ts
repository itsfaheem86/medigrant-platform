import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../tenant/tenant';
import { recordPaymentAudit } from './payment-audit';
import { StripeService } from './stripe.service';

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
  ) {}

  ensureConfigured(): void {
    this.stripe.assertConfigured();
  }

  // Checkout link for the Pro plan. The hospital is activated later, by the webhook.
  async createProCheckoutUrl(params: {
    hospitalId: string;
    adminEmail: string;
    stripeCustomerId: string | null;
    actorStaffId?: string;
  }): Promise<string> {
    const client = this.stripe.assertConfigured();
    const session = await client.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: this.stripe.proPriceId, quantity: 1 }],
      ...(params.stripeCustomerId
        ? { customer: params.stripeCustomerId }
        : { customer_email: params.adminEmail }),
      client_reference_id: params.hospitalId,
      metadata: { hospitalId: params.hospitalId },
      subscription_data: { metadata: { hospitalId: params.hospitalId } },
      // The admin portal's billing page reads the plan from the API, so it shows the new plan once the webhook lands.
      success_url: `${this.stripe.appUrl}/billing?checkout=success`,
      cancel_url: `${this.stripe.appUrl}/billing?checkout=cancelled`,
    });
    if (!session.url) throw new ServiceUnavailableException('Stripe did not return a checkout link');
    await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      recordPaymentAudit(tx, {
        hospitalId: params.hospitalId,
        source: 'api',
        action: 'checkout_started',
        status: 'created',
        stripeObjectId: session.id,
        actorStaffId: params.actorStaffId ?? null,
        planAfter: 'pro',
      }),
    );
    return session.url;
  }

  async currentPlan(user: AuthUser) {
    const hospitalId = user.hospitalId!;
    const [subscription, doctorCount] = await this.prisma.withTenant({ role: 'staff', hospitalId }, (tx) =>
      Promise.all([
        tx.subscription.findUniqueOrThrow({ where: { hospitalId }, include: { plan: true } }),
        tx.doctor.count({ where: { hospitalId } }),
      ]),
    );
    return {
      plan: subscription.plan.code,
      status: subscription.status,
      maxDoctors: subscription.plan.maxDoctors,
      doctorCount,
      chatbotEmbed: subscription.plan.chatbotEmbed,
    };
  }

  async startCheckout(user: AuthUser): Promise<{ url: string }> {
    const hospitalId = user.hospitalId!;
    const { subscription, email } = await this.prisma.withTenant({ role: 'staff', hospitalId }, async (tx) => ({
      subscription: await tx.subscription.findUniqueOrThrow({ where: { hospitalId }, include: { plan: true } }),
      email: (await tx.staff.findUniqueOrThrow({ where: { id: user.sub }, select: { email: true } })).email,
    }));

    if (subscription.plan.code === 'pro' && subscription.status === 'active') {
      throw new BadRequestException('This hospital is already on the Pro plan');
    }

    const url = await this.createProCheckoutUrl({
      hospitalId,
      adminEmail: email,
      stripeCustomerId: subscription.stripeCustomerId,
      actorStaffId: user.sub,
    });
    return { url };
  }

}
