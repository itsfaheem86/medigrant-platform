import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../tenant/tenant';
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
      cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
      currentPeriodEnd: subscription.currentPeriodEnd,
      canUpdatePaymentMethod: Boolean(subscription.stripeCustomerId) && subscription.plan.code === 'pro',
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
    });
    return { url };
  }

  // Payments for this hospital, newest first. Staff read only their own hospital's rows.
  async listPayments(user: AuthUser) {
    const hospitalId = user.hospitalId!;
    return this.prisma.withTenant({ role: 'staff', hospitalId }, (tx) =>
      tx.payment.findMany({
        where: { hospitalId },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { id: true, amountCents: true, currency: true, status: true, paidAt: true, stripeInvoiceId: true, createdAt: true },
      }),
    );
  }

  // The PDF receipt for one of this hospital's payments. The payment must belong to the signed-in admin's hospital.
  async paymentReceiptUrl(user: AuthUser, paymentId: string): Promise<{ url: string }> {
    const hospitalId = user.hospitalId!;
    const payment = await this.prisma.withTenant({ role: 'staff', hospitalId }, (tx) =>
      tx.payment.findFirst({ where: { id: paymentId, hospitalId }, select: { stripeInvoiceId: true } }),
    );
    if (!payment) throw new NotFoundException('Payment not found');
    return this.stripe.invoicePdfUrl(payment.stripeInvoiceId);
  }

  // A Stripe portal link that opens straight on the card form, for an expired or replaced card.
  async paymentMethodPortalUrl(user: AuthUser): Promise<{ url: string }> {
    const hospitalId = user.hospitalId!;
    const subscription = await this.prisma.withTenant({ role: 'staff', hospitalId }, (tx) =>
      tx.subscription.findUniqueOrThrow({ where: { hospitalId }, select: { stripeCustomerId: true } }),
    );
    if (!subscription.stripeCustomerId) throw new BadRequestException('There is no saved payment method to update');
    return this.stripe.paymentMethodPortalUrl(subscription.stripeCustomerId, `${this.stripe.appUrl}/billing`);
  }

  // Undoes a pending cancellation while the paid period is still running. Nothing new is charged: the same subscription
  // carries on. Once the period has ended, the hospital is on Free, and subscribing again is a new checkout.
  async requestResume(user: AuthUser): Promise<{ cancelAtPeriodEnd: boolean }> {
    const hospitalId = user.hospitalId!;
    const subscription = await this.prisma.withTenant({ role: 'staff', hospitalId }, (tx) =>
      tx.subscription.findUniqueOrThrow({ where: { hospitalId }, include: { plan: true } }),
    );
    if (subscription.plan.code !== 'pro' || !subscription.stripeSubscriptionId || !subscription.cancelAtPeriodEnd) {
      throw new BadRequestException('There is no pending cancellation to undo');
    }

    const client = this.stripe.assertConfigured();
    await client.subscriptions.update(subscription.stripeSubscriptionId, { cancel_at_period_end: false });

    await this.prisma.withTenant({ role: 'owner' }, async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.updated_by', ${`staff:${user.sub}`}, true)`;
      await tx.subscription.update({ where: { id: subscription.id }, data: { cancelAtPeriodEnd: false } });
    });
    return { cancelAtPeriodEnd: false };
  }

  // Stripe keeps Pro until the paid period ends. The request is stored, and the audit records the admin who made it.
  async requestCancel(user: AuthUser): Promise<{ cancelAtPeriodEnd: boolean }> {
    const hospitalId = user.hospitalId!;
    const subscription = await this.prisma.withTenant({ role: 'staff', hospitalId }, (tx) =>
      tx.subscription.findUniqueOrThrow({ where: { hospitalId }, include: { plan: true } }),
    );
    if (subscription.plan.code !== 'pro' || !subscription.stripeSubscriptionId) {
      throw new BadRequestException('This hospital has no Pro subscription to cancel');
    }
    if (subscription.cancelAtPeriodEnd) return { cancelAtPeriodEnd: true };

    const client = this.stripe.assertConfigured();
    await client.subscriptions.update(subscription.stripeSubscriptionId, { cancel_at_period_end: true });

    // Staff can't write subscriptions, so the change runs as the owner. updated_by names the staff member who asked.
    await this.prisma.withTenant({ role: 'owner' }, async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.updated_by', ${`staff:${user.sub}`}, true)`;
      await tx.subscription.update({ where: { id: subscription.id }, data: { cancelAtPeriodEnd: true } });
    });
    return { cancelAtPeriodEnd: true };
  }

}
