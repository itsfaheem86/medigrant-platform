// Sets a random consultation fee for every doctor, between 5 and 50 dollars (whole dollars, stored in cents).
// Writes one line per doctor to the file named by FEES_OUT. Run inside the cluster: the production database is private.
import 'dotenv/config';
import { writeFileSync } from 'fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  const doctors = await prisma.doctor.findMany({
    select: { id: true, displayName: true, hospital: { select: { name: true, currency: true } } },
    orderBy: [{ hospital: { name: 'asc' } }, { displayName: 'asc' }],
  });

  const lines: string[] = [];
  for (const d of doctors) {
    const dollars = 5 + Math.floor(Math.random() * 46); // 5..50 inclusive
    await prisma.doctor.update({ where: { id: d.id }, data: { feeCents: dollars * 100 } });
    lines.push(`${d.hospital.name} | ${d.displayName} | $${dollars}.00 ${d.hospital.currency.toUpperCase()}`);
  }

  const out = process.env.FEES_OUT;
  if (out) writeFileSync(out, lines.join('\n') + '\n');
  console.log(`Updated ${doctors.length} doctors.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
