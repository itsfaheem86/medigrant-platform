// Development seed. Resets the tables, then loads two active hospitals (Free and Pro),
// one pending hospital, the Medigrant owner, staff logins, doctors and working hours.
// Runs as the superuser (DATABASE_URL), so RLS does not apply.
//
// Demo password for every seeded login: Demo-Pass-123 (local only, never deploy this).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import { PrismaClient } from '../src/generated/prisma/client';
import { newDoctorSlug } from '../src/doctors/slug';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const DEMO_PASSWORD = 'Demo-Pass-123';

// Monday to Friday, 09:00 to 17:00, as minutes from local midnight
const WEEKDAYS = [1, 2, 3, 4, 5];
const WORK_START = 9 * 60;
const WORK_END = 17 * 60;

async function resetTables() {
  // Visit notes and their files hang off bookings, so they go first.
  await prisma.visitAttachment.deleteMany();
  await prisma.visitNote.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.dateOverride.deleteMany();
  await prisma.workingHours.deleteMany();
  await prisma.doctorSpecialty.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.qaEntry.deleteMany();
  await prisma.subscription.deleteMany();
  await prisma.staff.deleteMany();
  await prisma.hospital.deleteMany();
  await prisma.specialty.deleteMany();
  await prisma.plan.deleteMany();
}

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  await resetTables();

  const free = await prisma.plan.create({
    data: { code: 'free', name: 'Free', maxDoctors: 2, chatbotEmbed: false, priceCents: 0 },
  });
  const pro = await prisma.plan.create({
    // Pro price: $34/month.
    data: { code: 'pro', name: 'Pro', maxDoctors: null, chatbotEmbed: true, priceCents: 3400 },
  });

  const gp = await prisma.specialty.create({ data: { name: 'General Practice', slug: 'general-practice' } });
  const gi = await prisma.specialty.create({ data: { name: 'Gastroenterology', slug: 'gastroenterology' } });
  const cardio = await prisma.specialty.create({ data: { name: 'Cardiology', slug: 'cardiology' } });
  const derm = await prisma.specialty.create({ data: { name: 'Dermatology', slug: 'dermatology' } });

  await prisma.staff.create({
    data: {
      role: 'owner',
      name: 'Medigrant Owner',
      email: 'owner@medigrant.test',
      passwordHash,
      hospitalId: null,
    },
  });

  const riverside = await prisma.hospital.create({
    data: {
      name: 'Riverside Medical Center',
      slug: 'riverside-medical',
      address: '12 River Road',
      timezone: 'America/New_York',
      status: 'active',
      publicKey: 'pk_demo_riverside',
      allowedOrigins: ['http://localhost:4100'],
      subscription: { create: { planId: free.id, status: 'active' } },
    },
  });

  const northgate = await prisma.hospital.create({
    data: {
      name: 'Northgate Clinic',
      slug: 'northgate-clinic',
      address: '88 North Avenue',
      timezone: 'America/New_York',
      status: 'active',
      publicKey: 'pk_demo_northgate',
      allowedOrigins: ['http://localhost:4100'],
      subscription: { create: { planId: pro.id, status: 'active' } },
    },
  });

  await prisma.hospital.create({
    data: {
      name: 'Pending Health',
      slug: 'pending-health',
      timezone: 'America/New_York',
      status: 'pending',
      publicKey: 'pk_demo_pending',
      allowedOrigins: [],
      subscription: { create: { planId: free.id, status: 'active' } },
    },
  });

  // Riverside is on Free, so it gets exactly two doctors.
  await addStaff({
    hospitalId: riverside.id,
    staff: { name: 'Riverside Admin', email: 'admin@riverside.test', role: 'hospital_admin' },
    displayName: 'Riverside Admin',
    specialtyIds: [],
    passwordHash,
    skipDoctor: true,
  });
  await addStaff({
    hospitalId: riverside.id,
    staff: { name: 'Sara Ahmed', email: 'dr.ahmed@riverside.test', role: 'doctor' },
    displayName: 'Dr. Sara Ahmed',
    specialtyIds: [gi.id],
    passwordHash,
  });
  await addStaff({
    hospitalId: riverside.id,
    staff: { name: 'Daniel Lee', email: 'dr.lee@riverside.test', role: 'doctor' },
    displayName: 'Dr. Daniel Lee',
    specialtyIds: [gp.id],
    passwordHash,
    // A paid visit. Dr. Ahmed stays free, so both kinds of booking can be shown.
    feeCents: 4000,
  });

  // Front desk officer: sees all bookings and Q&A, cannot edit schedules or staff.
  await prisma.staff.create({
    data: {
      hospitalId: riverside.id,
      role: 'front_desk',
      name: 'Riverside Front Desk',
      email: 'frontdesk@riverside.test',
      passwordHash,
    },
  });

  await addStaff({
    hospitalId: northgate.id,
    staff: { name: 'Northgate Admin', email: 'admin@northgate.test', role: 'hospital_admin' },
    displayName: 'Northgate Admin',
    specialtyIds: [],
    passwordHash,
    skipDoctor: true,
  });
  await addStaff({
    hospitalId: northgate.id,
    staff: { name: 'Omar Khan', email: 'dr.khan@northgate.test', role: 'doctor' },
    displayName: 'Dr. Omar Khan',
    specialtyIds: [cardio.id],
    passwordHash,
    feeCents: 8000,
  });
  await addStaff({
    hospitalId: northgate.id,
    staff: { name: 'Priya Patel', email: 'dr.patel@northgate.test', role: 'doctor' },
    displayName: 'Dr. Priya Patel',
    specialtyIds: [derm.id],
    passwordHash,
    feeCents: 6000,
  });

  await prisma.qaEntry.create({
    data: {
      hospitalId: null,
      question: 'What is Medigrant?',
      answer: 'Medigrant is a platform where hospitals list their doctors and patients book appointments online.',
    },
  });
  await prisma.qaEntry.create({
    data: {
      hospitalId: riverside.id,
      question: 'Do you accept walk-ins?',
      answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.',
    },
  });

  console.log('Seed complete. Demo login password for all accounts: ' + DEMO_PASSWORD);
}

type AddStaffInput = {
  hospitalId: string;
  staff: { name: string; email: string; role: 'hospital_admin' | 'doctor' };
  displayName: string;
  specialtyIds: string[];
  passwordHash: string;
  skipDoctor?: boolean;
  // Consultation fee in cents. Free when left out.
  feeCents?: number;
};

// Creates a staff login. Doctors also get a Doctor row, specialties, and working hours.
async function addStaff(input: AddStaffInput) {
  const staff = await prisma.staff.create({
    data: {
      hospitalId: input.hospitalId,
      role: input.staff.role,
      name: input.staff.name,
      email: input.staff.email,
      passwordHash: input.passwordHash,
    },
  });

  if (input.skipDoctor) return staff;

  const doctor = await prisma.doctor.create({
    data: {
      hospitalId: input.hospitalId,
      staffId: staff.id,
      displayName: input.displayName,
      slug: newDoctorSlug(input.displayName),
      feeCents: input.feeCents ?? 0,
    },
  });

  for (const specialtyId of input.specialtyIds) {
    await prisma.doctorSpecialty.create({
      data: { doctorId: doctor.id, specialtyId, hospitalId: input.hospitalId },
    });
  }

  for (const weekday of WEEKDAYS) {
    await prisma.workingHours.create({
      data: {
        hospitalId: input.hospitalId,
        doctorId: doctor.id,
        weekday,
        startMinute: WORK_START,
        endMinute: WORK_END,
      },
    });
  }

  return staff;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
