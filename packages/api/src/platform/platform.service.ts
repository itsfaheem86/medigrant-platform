import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type Stripe from 'stripe';
import { applyStripeEvent, DuplicateSubscriptionError } from '../billing/apply-stripe-event';
import { PrismaService } from '../prisma/prisma.service';
import { QaDto } from '../admin/dto/qa.dto';
import { EmbeddingService, toVectorLiteral } from '../embeddings/embedding.service';
import { StripeService } from '../billing/stripe.service';

// Owner-only operations. Every call runs in the owner context, which sees all hospitals.
@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
    private readonly stripe: StripeService,
  ) {}

  private readonly owner = { role: 'owner' as const };

  hospitals() {
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.hospital.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          timezone: true,
          createdAt: true,
          subscription: { select: { status: true, plan: { select: { code: true, name: true } } } },
          _count: { select: { doctors: true } },
          payments: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { status: true, amountCents: true, currency: true, paidAt: true },
          },
        },
      }),
    );
  }

  // Recent payments across all hospitals, for the owner's billing view.
  payments() {
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.payment.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          amountCents: true,
          currency: true,
          status: true,
          paidAt: true,
          stripeInvoiceId: true,
          createdAt: true,
          hospital: { select: { name: true, slug: true } },
        },
      }),
    );
  }

  // The PDF receipt for any hospital's payment.
  async paymentReceiptUrl(paymentId: string): Promise<{ url: string }> {
    const payment = await this.prisma.withTenant(this.owner, (tx) =>
      tx.payment.findUnique({ where: { id: paymentId }, select: { stripeInvoiceId: true } }),
    );
    if (!payment) throw new NotFoundException('Payment not found');
    return this.stripe.invoicePdfUrl(payment.stripeInvoiceId);
  }

  // Runs a failed event again from its stored payload, for when the cause has been fixed. Stripe stops retrying after
  // about three days, so this is the way to apply an event after that.
  async retryWebhookEvent(stripeEventId: string) {
    const row = await this.prisma.withTenant(this.owner, (tx) =>
      tx.webhookEvent.findUnique({ where: { stripeEventId } }),
    );
    if (!row) throw new NotFoundException('Webhook event not found');
    if (row.status !== 'failed') throw new BadRequestException('Only a failed event can be retried');

    const event = row.payload as unknown as Stripe.Event;
    let status: 'applied' | 'ignored' | 'review' | 'failed';
    let error: string | null = null;
    try {
      status = await applyStripeEvent(this.prisma, event, this.stripe.assertConfigured());
    } catch (err) {
      status = err instanceof DuplicateSubscriptionError ? 'review' : 'failed';
      error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    }
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.webhookEvent.update({
        where: { stripeEventId },
        data: { status, error, attempts: { increment: 1 }, processedAt: new Date() },
        select: { stripeEventId: true, status: true, attempts: true, error: true },
      }),
    );
  }

  // Marks a review or failed event as handled, after the owner has dealt with it (for example, refunded a second
  // subscription in Stripe). The event leaves the queue but stays on record, with who resolved it and when.
  async resolveWebhookEvent(stripeEventId: string, ownerId: string) {
    return this.prisma.withTenant(this.owner, async (tx) => {
      const row = await tx.webhookEvent.findUnique({ where: { stripeEventId }, select: { status: true } });
      if (!row) throw new NotFoundException('Webhook event not found');
      if (row.status !== 'review' && row.status !== 'failed') {
        throw new BadRequestException('Only a review or failed event can be resolved');
      }
      return tx.webhookEvent.update({
        where: { stripeEventId },
        data: { status: 'resolved', resolvedAt: new Date(), resolvedBy: `staff:${ownerId}` },
        select: { stripeEventId: true, status: true, resolvedAt: true, resolvedBy: true },
      });
    });
  }

  // Webhook events that were not applied cleanly: a second live subscription waiting for a decision, or a failure.
  webhookEventsNeedingAttention() {
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.webhookEvent.findMany({
        where: { status: { in: ['review', 'failed'] } },
        orderBy: { receivedAt: 'desc' },
        take: 100,
        select: {
          stripeEventId: true,
          eventType: true,
          status: true,
          attempts: true,
          error: true,
          receivedAt: true,
          processedAt: true,
        },
      }),
    );
  }

  async setHospitalStatus(id: string, status: 'active' | 'suspended') {
    return this.prisma.withTenant(this.owner, async (tx) => {
      const hospital = await tx.hospital.findUnique({ where: { id }, select: { id: true } });
      if (!hospital) throw new NotFoundException('Hospital not found');
      return tx.hospital.update({ where: { id }, data: { status }, select: { id: true, status: true } });
    });
  }

  plans() {
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.plan.findMany({ orderBy: { priceCents: 'asc' } }),
    );
  }

  // Monthly recurring revenue from active Pro subscriptions, in cents.
  revenue() {
    return this.prisma.withTenant(this.owner, async (tx) => {
      const pro = await tx.plan.findUniqueOrThrow({ where: { code: 'pro' } });
      const activeProCount = await tx.subscription.count({ where: { planId: pro.id, status: 'active' } });
      return {
        currency: 'usd',
        activeProSubscriptions: activeProCount,
        monthlyRecurringCents: activeProCount * pro.priceCents,
      };
    });
  }

  qaList() {
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.qaEntry.findMany({
        where: { hospitalId: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true, question: true, answer: true },
      }),
    );
  }

  // Platform Q&A is embedded like a hospital's, so the marketplace assistant can retrieve it.
  async qaCreate(dto: QaDto) {
    const vector = await this.embeddings.embed(`${dto.question}\n${dto.answer}`);
    return this.prisma.withTenant(this.owner, async (tx) => {
      const entry = await tx.qaEntry.create({
        data: { hospitalId: null, question: dto.question, answer: dto.answer },
        select: { id: true, question: true, answer: true },
      });
      await this.storeVector(tx, entry.id, vector);
      return entry;
    });
  }

  async qaUpdate(id: string, dto: QaDto) {
    const vector = await this.embeddings.embed(`${dto.question}\n${dto.answer}`);
    return this.prisma.withTenant(this.owner, async (tx) => {
      const existing = await tx.qaEntry.findFirst({ where: { id, hospitalId: null }, select: { id: true } });
      if (!existing) throw new NotFoundException('Platform Q&A entry not found');
      const entry = await tx.qaEntry.update({
        where: { id },
        data: { question: dto.question, answer: dto.answer },
        select: { id: true, question: true, answer: true },
      });
      await this.storeVector(tx, id, vector);
      return entry;
    });
  }

  // Embeds platform Q&A saved before embeddings were on (or while the embedding service was down).
  async qaReindex() {
    // Raw SQL, because Prisma cannot filter on the vector column.
    const pending = await this.prisma.withTenant(this.owner, (tx) =>
      tx.$queryRaw<{ id: string; question: string; answer: string }[]>`
        SELECT id, question, answer FROM "QaEntry" WHERE "hospitalId" IS NULL AND "embedding" IS NULL
      `,
    );
    let embedded = 0;
    for (const entry of pending) {
      const vector = await this.embeddings.embed(`${entry.question}\n${entry.answer}`);
      if (!vector) continue;
      await this.prisma.withTenant(this.owner, (tx) => this.storeVector(tx, entry.id, vector));
      embedded += 1;
    }
    return { pending: pending.length, embedded };
  }

  // Writes the vector with raw SQL, since Prisma cannot write the pgvector type.
  private async storeVector(tx: { $executeRaw: PrismaService['$executeRaw'] }, id: string, vector: number[] | null) {
    if (!vector) return;
    await tx.$executeRaw`UPDATE "QaEntry" SET "embedding" = ${toVectorLiteral(vector)}::vector, "embeddedAt" = now() WHERE id = ${id}`;
  }

  async qaDelete(id: string) {
    return this.prisma.withTenant(this.owner, async (tx) => {
      const existing = await tx.qaEntry.findFirst({ where: { id, hospitalId: null }, select: { id: true } });
      if (!existing) throw new NotFoundException('Platform Q&A entry not found');
      await tx.qaEntry.delete({ where: { id } });
      return { deleted: true };
    });
  }
}
