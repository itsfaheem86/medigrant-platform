// Runs against the seeded database as the medigrant_app role, so RLS applies.
// Run `pnpm --filter @medigrant/api prisma:seed` first. Requires DATABASE_APP_URL in .env.
import 'dotenv/config';
import { randomBytes, randomUUID } from 'crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { withTenant } from '../src/tenant/with-tenant';
import { insertOutboxRow } from '../src/mail/outbox';

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_APP_URL! }),
});

describe('email outbox (same transaction as the change)', () => {
  let riversideId: string;
  let northgateId: string;
  let northgateDoctorId: string;
  const probeEmail = `outbox-probe-${randomUUID()}@example.test`;

  beforeAll(async () => {
    await db.$connect();
    const owner = { role: 'owner' as const };
    riversideId = (await withTenant(db, owner, (tx) =>
      tx.hospital.findUniqueOrThrow({ where: { slug: 'riverside-medical' } }),
    )).id;
    northgateId = (await withTenant(db, owner, (tx) =>
      tx.hospital.findUniqueOrThrow({ where: { slug: 'northgate-clinic' } }),
    )).id;
    northgateDoctorId = (await withTenant(db, owner, (tx) =>
      tx.doctor.findFirstOrThrow({ where: { hospitalId: northgateId } }),
    )).id;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it('saves neither the booking nor its email when the transaction fails', async () => {
    await expect(
      withTenant(db, { role: 'booking', hospitalId: northgateId }, async (tx) => {
        await tx.booking.create({
          data: {
            hospitalId: northgateId,
            doctorId: northgateDoctorId,
            startUtc: new Date('2031-03-04T10:00:00Z'),
            endUtc: new Date('2031-03-04T10:30:00Z'),
            timezone: 'America/New_York',
            receiptToken: randomBytes(24).toString('hex'),
            source: 'manual',
            patientName: 'Outbox Probe',
            patientEmail: probeEmail,
          },
        });
        await insertOutboxRow(tx, { hospitalId: northgateId, type: 'booking_confirmation', to: probeEmail, data: {} });
        throw new Error('simulated failure after both writes');
      }),
    ).rejects.toThrow('simulated failure after both writes');

    const bookings = await withTenant(db, { role: 'owner' }, (tx) =>
      tx.booking.count({ where: { patientEmail: probeEmail } }),
    );
    const emails = await withTenant(db, { role: 'owner' }, (tx) =>
      tx.emailOutbox.count({ where: { to: probeEmail } }),
    );
    expect(bookings).toBe(0);
    expect(emails).toBe(0);
  });

  it('will not let a hospital queue an email for another hospital', async () => {
    await expect(
      withTenant(db, { role: 'booking', hospitalId: riversideId }, (tx) =>
        insertOutboxRow(tx, { hospitalId: northgateId, type: 'booking_confirmation', to: probeEmail, data: {} }),
      ),
    ).rejects.toThrow();
  });

  it('hides the outbox from staff and patients', async () => {
    const visible = await withTenant(db, { role: 'staff', hospitalId: northgateId }, (tx) =>
      tx.emailOutbox.count(),
    );
    expect(visible).toBe(0);
  });
});
