import { randomUUID } from 'crypto';
import { Prisma } from '../generated/prisma/client';

// Adds one email to the outbox, inside the caller's transaction. A plain INSERT: Prisma's create would add RETURNING,
// which needs a SELECT policy, and the outbox must not be readable by tenant contexts (its rows can hold a password
// reset link). Kept free of Nest imports so the tests can use it.
export async function insertOutboxRow(
  tx: Prisma.TransactionClient,
  row: { hospitalId: string | null; type: string; to: string; data: Record<string, unknown> },
): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "EmailOutbox" (id, "hospitalId", type, "to", data)
    VALUES (${randomUUID()}, ${row.hospitalId}, ${row.type}, ${row.to}, ${JSON.stringify(row.data)}::jsonb)`;
}
