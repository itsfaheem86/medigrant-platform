import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

// Enforces the doctor cap for the hospital's plan. Call it inside the same transaction as the
// doctor insert. The FOR UPDATE lock on the hospital row stops two concurrent adds from both
// passing the check.
export async function assertCanAddDoctor(tx: Prisma.TransactionClient, hospitalId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Hospital" WHERE id = ${hospitalId} FOR UPDATE`;

  const subscription = await tx.subscription.findUniqueOrThrow({ where: { hospitalId }, include: { plan: true } });
  const doctorCount = await tx.doctor.count({ where: { hospitalId } });
  const { plan } = subscription;

  if (plan.maxDoctors !== null && doctorCount >= plan.maxDoctors) {
    throw new ForbiddenException(`The ${plan.name} plan allows ${plan.maxDoctors} doctors. Upgrade to Pro to add more.`);
  }
}
