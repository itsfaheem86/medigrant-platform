// Runs against the seeded database as the medigrant_app role, so RLS applies.
// Run `pnpm --filter @medigrant/api prisma:seed` first. Requires DATABASE_APP_URL in .env.
import 'dotenv/config';
import { randomBytes } from 'crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { withTenant } from '../src/tenant/with-tenant';

// Uses the generated client with the same adapter as the app, and withTenant directly.
// PrismaService is not imported here because @nestjs/config is ESM-only and Jest runs CommonJS.
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_APP_URL! }),
});

describe('tenant isolation (RLS as medigrant_app)', () => {
  let riversideId: string;
  let northgateId: string;
  let northgateDoctorId: string;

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

  it('shows no staff rows when no tenant context is set', async () => {
    expect(await db.staff.count()).toBe(0);
  });

  it('lets a hospital see only its own staff', async () => {
    // Compare with the owner's view, so the test does not depend on how many rows the seed or other tests added.
    const ownerView = await withTenant(db, { role: 'owner' }, (tx) =>
      tx.staff.count({ where: { hospitalId: riversideId } }),
    );
    const count = await withTenant(db, { role: 'staff', hospitalId: riversideId }, (tx) => tx.staff.count());
    const northgateVisible = await withTenant(db, { role: 'staff', hospitalId: riversideId }, (tx) =>
      tx.staff.count({ where: { email: { endsWith: 'northgate.test' } } }),
    );
    expect(count).toBe(ownerView);
    expect(count).toBeGreaterThan(0);
    expect(northgateVisible).toBe(0);
  });

  it("blocks a hospital from changing another hospital's doctor", async () => {
    const result = await withTenant(db, { role: 'staff', hospitalId: riversideId }, (tx) =>
      tx.doctor.updateMany({ where: { id: northgateDoctorId }, data: { displayName: 'hacked' } }),
    );
    expect(result.count).toBe(0);

    const doctor = await withTenant(db, { role: 'owner' }, (tx) =>
      tx.doctor.findUniqueOrThrow({ where: { id: northgateDoctorId }, select: { displayName: true } }),
    );
    expect(doctor.displayName).not.toBe('hacked');
  });

  it('lets the owner see every hospital, including pending ones', async () => {
    const slugs = (await withTenant(db, { role: 'owner' }, (tx) =>
      tx.hospital.findMany({ select: { slug: true } }),
    )).map((h) => h.slug);
    expect(slugs).toEqual(expect.arrayContaining(['riverside-medical', 'northgate-clinic', 'pending-health']));
  });

  it('lists only active hospitals to the public', async () => {
    const slugs = (await withTenant(db, { role: 'public' }, (tx) =>
      tx.hospital.findMany({ select: { slug: true } }),
    )).map((h) => h.slug);
    expect(slugs).toEqual(expect.arrayContaining(['riverside-medical', 'northgate-clinic']));
    expect(slugs).not.toContain('pending-health');
  });

  it('returns busy time ranges without patient details', async () => {
    const bookingCreated = await withTenant(db, { role: 'booking', hospitalId: northgateId }, (tx) =>
      tx.booking.create({
        data: {
          hospitalId: northgateId,
          doctorId: northgateDoctorId,
          startUtc: new Date('2030-01-07T15:00:00Z'),
          endUtc: new Date('2030-01-07T15:30:00Z'),
          timezone: 'America/New_York',
          source: 'manual',
          patientName: 'Test Patient',
          patientEmail: 'patient@example.test',
          receiptToken: randomBytes(24).toString('hex'),
        },
        select: { id: true },
      }),
    );

    try {
      const busy = await withTenant(db, { role: 'public' }, (tx) =>
        tx.$queryRaw<Record<string, unknown>[]>`
          SELECT * FROM doctor_busy_intervals(${northgateDoctorId}, ${new Date('2030-01-07T00:00:00Z')}, ${new Date('2030-01-08T00:00:00Z')})
        `,
      );
      expect(busy).toHaveLength(1);
      expect(Object.keys(busy[0]).sort()).toEqual(['endUtc', 'startUtc']);
    } finally {
      await withTenant(db, { role: 'owner' }, (tx) => tx.booking.delete({ where: { id: bookingCreated.id } }));
    }
  });
});
