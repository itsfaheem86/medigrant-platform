// Adds one Gastroenterology doctor to Riverside Medical Center, for the demo. Additive: it does not reset anything.
// It respects the Free plan limit (2 doctors): it stops if the hospital already has 2 doctor rows.
// The login password is random and written to the file named by CREDENTIALS_OUT, not printed.
//
// Run inside the cluster (see the demo notes): the production database is private.
import 'dotenv/config';
import { randomBytes } from 'crypto';
import { appendFileSync } from 'fs';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import { PrismaClient } from '../src/generated/prisma/client';
import { newDoctorSlug } from '../src/doctors/slug';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const HOSPITAL_SLUG = 'riverside-medical-center';
const DOCTOR = {
  name: 'Sara Ahmed',
  email: 'dr.ahmed@riverside.test',
  specialtySlug: 'gastroenterology',
  feeCents: 0,
};
const WEEKDAYS = [1, 2, 3, 4, 5];
const WORK_START = 9 * 60;
const WORK_END = 17 * 60;

async function main() {
  const hospital = await prisma.hospital.findUnique({
    where: { slug: HOSPITAL_SLUG },
    include: { subscription: { include: { plan: true } } },
  });
  if (!hospital) throw new Error(`No hospital with slug ${HOSPITAL_SLUG}`);

  const doctorCount = await prisma.doctor.count({ where: { hospitalId: hospital.id } });
  const maxDoctors = hospital.subscription?.plan.maxDoctors ?? null;
  console.log(`Riverside doctors now: ${doctorCount}, plan limit: ${maxDoctors ?? 'none'}`);
  if (maxDoctors !== null && doctorCount >= maxDoctors) {
    console.log('Plan limit reached. Nothing added.');
    return;
  }

  const existing = await prisma.staff.findUnique({ where: { email: DOCTOR.email } });
  if (existing) {
    console.log(`A login for ${DOCTOR.email} already exists. Nothing added.`);
    return;
  }

  const specialty = await prisma.specialty.findUnique({ where: { slug: DOCTOR.specialtySlug } });
  if (!specialty) throw new Error(`Missing specialty ${DOCTOR.specialtySlug}`);

  const password = `Dm-${randomBytes(9).toString('base64url')}9`;
  const staff = await prisma.staff.create({
    data: {
      hospitalId: hospital.id,
      role: 'doctor',
      name: DOCTOR.name,
      email: DOCTOR.email,
      passwordHash: await bcrypt.hash(password, 10),
    },
  });
  const doctor = await prisma.doctor.create({
    data: {
      hospitalId: hospital.id,
      staffId: staff.id,
      displayName: `Dr. ${DOCTOR.name}`,
      slug: newDoctorSlug(`Dr ${DOCTOR.name}`),
      feeCents: DOCTOR.feeCents,
    },
  });
  await prisma.doctorSpecialty.create({
    data: { doctorId: doctor.id, specialtyId: specialty.id, hospitalId: hospital.id },
  });
  for (const weekday of WEEKDAYS) {
    await prisma.workingHours.create({
      data: { hospitalId: hospital.id, doctorId: doctor.id, weekday, startMinute: WORK_START, endMinute: WORK_END },
    });
  }

  const out = process.env.CREDENTIALS_OUT;
  if (out) {
    appendFileSync(out, `\nRiverside Medical Center doctor (gastroenterology), added for the demo\nEmail: ${DOCTOR.email}\nPassword: ${password}\n`);
  }
  console.log(`Added Dr. ${DOCTOR.name} (${DOCTOR.specialtySlug}). Login written to CREDENTIALS_OUT.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
