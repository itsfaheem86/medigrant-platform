import { Prisma, PrismaClient } from '../generated/prisma/client';
import { TenantContext } from './tenant';

// Runs fn inside a transaction whose RLS settings match ctx. The settings are
// transaction-local (third argument true), so they never leak to other requests
// that reuse the pooled connection.
// Kept free of Nest imports so tests can use it without loading the Nest runtime.
export function withTenant<T>(
  client: PrismaClient,
  ctx: TenantContext,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.role', ${ctx.role}, true), set_config('app.hospital_id', ${ctx.hospitalId ?? ''}, true)`;
    return fn(tx);
  });
}
