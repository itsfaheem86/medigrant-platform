// Concurrency checks for the active-slot unique index. Runs as medigrant_app against the seeded database.
// Run `pnpm --filter @medigrant/api prisma:seed` first. Requires DATABASE_APP_URL in .env.
import 'dotenv/config';
import { randomBytes } from 'crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { withTenant } from '../src/tenant/with-tenant';

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_APP_URL! }),
});

const TEST_YEAR_START = new Date('2031-01-01T00:00:00Z');
const TEST_YEAR_END = new Date('2032-01-01T00:00:00Z');

describe('booking race (active slot uniqueness)', () => {
  let hospitalId: string;
  let doctorId: string;

  beforeAll(async () => {
    await db.$connect();
    const owner = { role: 'owner' as const };
    const hospital = await withTenant(db, owner, (tx) =>
      tx.hospital.findUniqueOrThrow({ where: { slug: 'northgate-clinic' } }),
    );
    hospitalId = hospital.id;
    doctorId = (await withTenant(db, owner, (tx) =>
      tx.doctor.findFirstOrThrow({ where: { hospitalId } }),
    )).id;
  });

  afterEach(async () => {
    // Remove only the rows this file creates, which all fall inside 2031.
    await withTenant(db, { role: 'owner' }, (tx) =>
      tx.booking.deleteMany({ where: { doctorId, startUtc: { gte: TEST_YEAR_START, lt: TEST_YEAR_END } } }),
    );
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  const bookSlot = (startUtc: Date) =>
    withTenant(db, { role: 'booking', hospitalId }, (tx) =>
      tx.booking.create({
        data: {
          hospitalId,
          doctorId,
          startUtc,
          endUtc: new Date(startUtc.getTime() + 30 * 60_000),
          timezone: 'America/New_York',
          source: 'manual',
          patientName: 'Race Test',
          patientEmail: 'race@example.test',
          receiptToken: randomBytes(24).toString('hex'),
        },
        select: { id: true },
      }),
    );

  it('lets exactly one of two simultaneous bookings for the same slot succeed', async () => {
    const slot = new Date('2031-03-04T15:00:00Z');
    const results = await Promise.allSettled([bookSlot(slot), bookSlot(slot)]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect((rejected[0].reason as Prisma.PrismaClientKnownRequestError).code).toBe('P2002');
  });

  it('lets a cancelled slot be booked again', async () => {
    const slot = new Date('2031-03-05T15:00:00Z');
    const first = await bookSlot(slot);

    await withTenant(db, { role: 'booking', hospitalId }, (tx) =>
      tx.booking.update({ where: { id: first.id }, data: { status: 'cancelled' } }),
    );

    const second = await bookSlot(slot);
    expect(second.id).not.toBe(first.id);
  });

  it('still blocks a second active booking after a cancelled one', async () => {
    const slot = new Date('2031-03-06T15:00:00Z');
    const first = await bookSlot(slot);
    await withTenant(db, { role: 'booking', hospitalId }, (tx) =>
      tx.booking.update({ where: { id: first.id }, data: { status: 'cancelled' } }),
    );
    await bookSlot(slot);

    await expect(bookSlot(slot)).rejects.toMatchObject({ code: 'P2002' });
  });
});
