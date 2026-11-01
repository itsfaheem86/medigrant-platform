import { randomUUID } from 'crypto';
import { Prisma } from '../generated/prisma/client';

// Adds one access change to the outbox, inside the caller's transaction, so the change and its event are saved together.
// A plain INSERT: Prisma's create would add RETURNING, which the outbox does not allow tenant contexts to read.
export async function queueAccessEvent(tx: Prisma.TransactionClient, body: Record<string, unknown>): Promise<void> {
  const message = { id: randomUUID(), ...body };
  await tx.$executeRaw`INSERT INTO "AccessOutbox" (id, body) VALUES (${message.id}, ${JSON.stringify(message)}::jsonb)`;
}

// A person's sessions issued before now stop working in the payments service.
export function revokeStaffSessions(tx: Prisma.TransactionClient, staffId: string): Promise<void> {
  return queueAccessEvent(tx, { type: 'access.revoke_staff', staffId, at: new Date().toISOString() });
}

// A hospital is suspended or reactivated. Its staff lose or regain access to payments.
export function hospitalStatusChanged(tx: Prisma.TransactionClient, hospitalId: string, status: string): Promise<void> {
  return queueAccessEvent(tx, { type: 'access.hospital_status', hospitalId, status, at: new Date().toISOString() });
}
