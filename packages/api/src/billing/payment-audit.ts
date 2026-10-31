import type { Prisma } from '../generated/prisma/client';

// One row per payment change. Write it inside the same transaction as the change, so the two commit or roll back together.
export type PaymentAuditEntry = {
  hospitalId?: string | null;
  source: 'api' | 'stripe_webhook';
  action: 'checkout_started' | 'checkout_completed' | 'subscription_updated' | 'subscription_deleted' | 'webhook_failed';
  status: 'created' | 'applied' | 'failed';
  eventType?: string | null;
  stripeEventId?: string | null;
  stripeObjectId?: string | null;
  planBefore?: string | null;
  planAfter?: string | null;
  subscriptionStatusBefore?: string | null;
  subscriptionStatusAfter?: string | null;
  actorStaffId?: string | null;
  error?: string | null;
  detail?: Prisma.InputJsonValue;
};

export function recordPaymentAudit(tx: Prisma.TransactionClient, entry: PaymentAuditEntry) {
  return tx.paymentAudit.create({ data: entry });
}
