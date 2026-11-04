// Adds ten Free-plan hospitals for local testing. Unlike seed.ts, this does NOT reset the tables, so existing data stays.
// Each hospital gets: an active Free subscription, one hospital admin, two doctors (the Free limit), working hours
// Monday to Friday 09:00 to 17:00, three example Q&A entries.
//
// Every login gets its own random password. The passwords are appended to the gitignored owner-credentials.txt at the
// repo root. Local development only. Never run this against a deployed database.
//
// Run: pnpm --filter @medigrant/api exec tsx prisma/seed-free-hospitals.ts
import 'dotenv/config';
import { randomBytes } from 'crypto';
import { appendFileSync } from 'fs';
import { resolve } from 'path';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import { PrismaClient } from '../src/generated/prisma/client';
import { newDoctorSlug } from '../src/doctors/slug';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

// Monday to Friday, 09:00 to 17:00, as minutes from local midnight.
const WEEKDAYS = [1, 2, 3, 4, 5];
const WORK_START = 9 * 60;
const WORK_END = 17 * 60;

// Repo root: apps/services/core/prisma -> four levels up.
// CREDENTIALS_OUT overrides the path, for runs inside the cluster where the repo root is not available.
const CREDENTIALS_FILE = process.env.CREDENTIALS_OUT ?? resolve(__dirname, '../../../../owner-credentials.txt');

const SPECIALTY_SLUGS = ['general-practice', 'gastroenterology', 'cardiology', 'dermatology'];

type Clinic = {
  name: string;
  slug: string;
  address: string;
  timezone: string;
  adminEmail: string;
  doctors: { name: string; email: string; specialty: string; feeCents: number }[];
  qa: { question: string; answer: string }[];
};

const CLINICS: Clinic[] = [
  {
    name: 'Harbor View Clinic', slug: 'harbor-view-clinic', address: '1 Harbor Way', timezone: 'America/New_York',
    adminEmail: 'admin@harborview.test',
    doctors: [
      { name: 'Ana Silva', email: 'dr.silva@harborview.test', specialty: 'general-practice', feeCents: 0 },
      { name: 'Ben Carter', email: 'dr.carter@harborview.test', specialty: 'cardiology', feeCents: 5000 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Where are you located?', answer: 'We are at 1 Harbor Way.' },
    ],
  },
  {
    name: 'Maple Health Centre', slug: 'maple-health-centre', address: '24 Maple Street', timezone: 'America/Toronto',
    adminEmail: 'admin@maple.test',
    doctors: [
      { name: 'Chloe Martin', email: 'dr.martin@maple.test', specialty: 'dermatology', feeCents: 6000 },
      { name: 'David Nguyen', email: 'dr.nguyen@maple.test', specialty: 'general-practice', feeCents: 0 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Do you offer video consultations?', answer: 'Not at the moment. All visits are in person.' },
    ],
  },
  {
    name: 'Cedar Park Medical', slug: 'cedar-park-medical', address: '77 Cedar Lane', timezone: 'America/Chicago',
    adminEmail: 'admin@cedarpark.test',
    doctors: [
      { name: 'Eva Rossi', email: 'dr.rossi@cedarpark.test', specialty: 'gastroenterology', feeCents: 7000 },
      { name: 'Frank Owens', email: 'dr.owens@cedarpark.test', specialty: 'general-practice', feeCents: 0 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Where are you located?', answer: 'We are at 77 Cedar Lane.' },
    ],
  },
  {
    name: 'Summit Care Hospital', slug: 'summit-care-hospital', address: '500 Summit Drive', timezone: 'America/Denver',
    adminEmail: 'admin@summitcare.test',
    doctors: [
      { name: 'Grace Kim', email: 'dr.kim@summitcare.test', specialty: 'cardiology', feeCents: 9000 },
      { name: 'Hassan Ali', email: 'dr.ali@summitcare.test', specialty: 'gastroenterology', feeCents: 0 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Where are you located?', answer: 'We are at 500 Summit Drive.' },
    ],
  },
  {
    name: 'Bayside Family Clinic', slug: 'bayside-family-clinic', address: '9 Bayside Road', timezone: 'America/Los_Angeles',
    adminEmail: 'admin@bayside.test',
    doctors: [
      { name: 'Isla Brown', email: 'dr.brown@bayside.test', specialty: 'general-practice', feeCents: 0 },
      { name: 'Jonah Park', email: 'dr.park@bayside.test', specialty: 'dermatology', feeCents: 4500 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Do you offer video consultations?', answer: 'Not at the moment. All visits are in person.' },
    ],
  },
  {
    name: 'Riverbend Health', slug: 'riverbend-health', address: '36 Riverbend Close', timezone: 'Europe/London',
    adminEmail: 'admin@riverbend.test',
    doctors: [
      { name: 'Kara Evans', email: 'dr.evans@riverbend.test', specialty: 'dermatology', feeCents: 5500 },
      { name: 'Liam Scott', email: 'dr.scott@riverbend.test', specialty: 'cardiology', feeCents: 0 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Where are you located?', answer: 'We are at 36 Riverbend Close.' },
    ],
  },
  {
    name: 'Oakridge Medical Group', slug: 'oakridge-medical-group', address: '210 Oak Ridge Avenue', timezone: 'America/New_York',
    adminEmail: 'admin@oakridge.test',
    doctors: [
      { name: 'Maya Patel', email: 'dr.patel@oakridge.test', specialty: 'general-practice', feeCents: 0 },
      { name: 'Noah Brooks', email: 'dr.brooks@oakridge.test', specialty: 'gastroenterology', feeCents: 6500 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Where are you located?', answer: 'We are at 210 Oak Ridge Avenue.' },
    ],
  },
  {
    name: 'Lakeside Heart & Skin', slug: 'lakeside-heart-skin', address: '15 Lakeside Boulevard', timezone: 'America/Chicago',
    adminEmail: 'admin@lakeside.test',
    doctors: [
      { name: 'Omar Haddad', email: 'dr.haddad@lakeside.test', specialty: 'cardiology', feeCents: 8500 },
      { name: 'Priya Iyer', email: 'dr.iyer@lakeside.test', specialty: 'dermatology', feeCents: 5000 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Do you offer video consultations?', answer: 'Not at the moment. All visits are in person.' },
    ],
  },
  {
    name: 'Sunrise Community Clinic', slug: 'sunrise-community-clinic', address: '62 Sunrise Parade', timezone: 'Australia/Sydney',
    adminEmail: 'admin@sunrise.test',
    doctors: [
      { name: 'Quinn Turner', email: 'dr.turner@sunrise.test', specialty: 'general-practice', feeCents: 0 },
      { name: 'Ruby Wright', email: 'dr.wright@sunrise.test', specialty: 'gastroenterology', feeCents: 0 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Where are you located?', answer: 'We are at 62 Sunrise Parade.' },
    ],
  },
  {
    name: 'Valley Wellness Hospital', slug: 'valley-wellness-hospital', address: '400 Valley Road', timezone: 'America/Phoenix',
    adminEmail: 'admin@valleywellness.test',
    doctors: [
      { name: 'Sam Foster', email: 'dr.foster@valleywellness.test', specialty: 'dermatology', feeCents: 4000 },
      { name: 'Tara Hughes', email: 'dr.hughes@valleywellness.test', specialty: 'cardiology', feeCents: 7500 },
    ],
    qa: [
      { question: 'What are your opening hours?', answer: 'We are open Monday to Friday, 9am to 5pm.' },
      { question: 'Do you accept walk-ins?', answer: 'Walk-ins are welcome during opening hours. Booking online guarantees a slot.' },
      { question: 'Where are you located?', answer: 'We are at 400 Valley Road.' },
    ],
  },
];

// A random password with letters and digits, and at least one of each kind of character the policy might ask for.
function newPassword(): string {
  return `Dm-${randomBytes(9).toString('base64url')}9`;
}

type Issued = { label: string; email: string; password: string };

async function main() {
  const specialties = await prisma.specialty.findMany({ where: { slug: { in: SPECIALTY_SLUGS } } });
  const specialtyBySlug = new Map(specialties.map((s) => [s.slug, s.id]));
  for (const slug of SPECIALTY_SLUGS) {
    if (!specialtyBySlug.has(slug)) throw new Error(`Missing specialty "${slug}". Run prisma:seed once first.`);
  }

  const free = await prisma.plan.findUnique({ where: { code: 'free' } });
  if (!free) throw new Error('Missing the Free plan. Run prisma:seed once first.');

  const issued: Issued[] = [];
  let created = 0;

  for (const clinic of CLINICS) {
    const existing = await prisma.hospital.findUnique({ where: { slug: clinic.slug } });
    if (existing) {
      console.log(`skip ${clinic.name}: already exists`);
      continue;
    }

    const adminPassword = newPassword();
    const hospital = await prisma.hospital.create({
      data: {
        name: clinic.name,
        slug: clinic.slug,
        address: clinic.address,
        timezone: clinic.timezone,
        status: 'active',
        publicKey: `pk_${clinic.slug.replace(/-/g, '_')}`,
        allowedOrigins: [],
        subscription: { create: { planId: free.id, status: 'active' } },
      },
    });

    await prisma.staff.create({
      data: {
        hospitalId: hospital.id,
        role: 'hospital_admin',
        name: `${clinic.name} Admin`,
        email: clinic.adminEmail,
        passwordHash: await bcrypt.hash(adminPassword, 10),
      },
    });
    issued.push({ label: `${clinic.name} admin`, email: clinic.adminEmail, password: adminPassword });

    for (const d of clinic.doctors) {
      const password = newPassword();
      const staff = await prisma.staff.create({
        data: {
          hospitalId: hospital.id,
          role: 'doctor',
          name: d.name,
          email: d.email,
          passwordHash: await bcrypt.hash(password, 10),
        },
      });
      const doctor = await prisma.doctor.create({
        data: {
          hospitalId: hospital.id,
          staffId: staff.id,
          displayName: `Dr. ${d.name}`,
          slug: newDoctorSlug(`Dr ${d.name}`),
          feeCents: d.feeCents,
        },
      });
      await prisma.doctorSpecialty.create({
        data: { doctorId: doctor.id, specialtyId: specialtyBySlug.get(d.specialty)!, hospitalId: hospital.id },
      });
      for (const weekday of WEEKDAYS) {
        await prisma.workingHours.create({
          data: { hospitalId: hospital.id, doctorId: doctor.id, weekday, startMinute: WORK_START, endMinute: WORK_END },
        });
      }
      issued.push({ label: `${clinic.name} doctor (${d.specialty})`, email: d.email, password });
    }

    for (const qa of clinic.qa) {
      await prisma.qaEntry.create({ data: { hospitalId: hospital.id, question: qa.question, answer: qa.answer } });
    }

    created += 1;
    console.log(`created ${clinic.name}`);
  }

  if (issued.length === 0) {
    console.log('Nothing to add. All ten clinics already exist.');
    return;
  }

  const stamp = new Date().toISOString();
  const lines = [
    '',
    `Free-tier demo hospitals (added by prisma/seed-free-hospitals.ts at ${stamp})`,
    'Each login has its own password. Local development only.',
    '',
    ...issued.flatMap((i) => [i.label, `Email: ${i.email}`, `Password: ${i.password}`, '']),
  ];
  appendFileSync(CREDENTIALS_FILE, lines.join('\n'));
  console.log(`Added ${created} hospitals. Logins appended to owner-credentials.txt.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
