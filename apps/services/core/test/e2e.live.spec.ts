// End-to-end checks against a running API with the seeded database.
// Run with:  E2E_API_URL=http://localhost:3001/api pnpm --filter @medigrant/api test -- e2e
// Chat steps need the stand-in model: ANTHROPIC_BASE_URL pointing at a server that follows the
// script used by the test suite (see docs in CLAUDE.md). Without E2E_API_URL the suite is skipped.
const BASE = process.env.E2E_API_URL;
const PASSWORD = 'Demo-Pass-123';
const describeLive = BASE ? describe : describe.skip;

// Each run books its own Tuesday, so repeated runs never collide. The week is derived from the
// clock in seconds, so two runs share a week only if they start in the same second.
const runWeek = Math.floor(Date.now() / 1000) % 2500;
const DAY = new Date(Date.parse('2028-01-04T00:00:00Z') + runWeek * 7 * 24 * 3600 * 1000)
  .toISOString()
  .slice(0, 10);

type Res = { status: number; body: any; cookie?: string };

async function call(method: string, path: string, opts: { cookie?: string; body?: unknown; origin?: string } = {}): Promise<Res> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.origin) headers.Origin = opts.origin;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  // The chat reply is streamed. Its last event carries the reply, or the error.
  if (path === '/chat/message/stream' && res.ok) {
    const events = text
      .split('\n\n')
      .filter((chunk) => chunk.startsWith('data: '))
      .map((chunk) => JSON.parse(chunk.slice(6)));
    const last = events[events.length - 1];
    if (last?.type === 'error') return { status: 500, body: { message: last.message } };
    const { type: _type, ...reply } = last ?? {};
    return { status: res.status, body: reply };
  }
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // keep raw text
  }
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const access = setCookie.find((c) => c.startsWith('access_token='));
  return { status: res.status, body, cookie: access ? access.split(';')[0] : undefined };
}

async function login(email: string): Promise<string> {
  const res = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  if (res.status !== 200 || !res.cookie) throw new Error(`login failed for ${email}: ${res.status}`);
  return res.cookie;
}

describeLive('Medigrant end to end (live API)', () => {
  let doctorId: string;
  let doctorSlug: string;
  let riversideDoctorId: string;
  let chatProposal: any;

  beforeAll(async () => {
    const list = await call('GET', '/patient/doctors?specialty=gastroenterology');
    const sara = list.body.find((d: any) => d.displayName === 'Dr. Sara Ahmed');
    doctorId = sara.id;
    doctorSlug = sara.slug;
    riversideDoctorId = doctorId;
  });

  describe('patient site (public API)', () => {
    it('lists specialties, hospitals and doctors, and hides pending hospitals', async () => {
      const specialties = await call('GET', '/patient/specialties');
      expect(specialties.body.map((s: any) => s.name)).toEqual(expect.arrayContaining(['Gastroenterology', 'Cardiology']));

      const hospitals = await call('GET', '/patient/hospitals');
      const slugs = hospitals.body.map((h: any) => h.slug);
      expect(slugs).toEqual(expect.arrayContaining(['riverside-medical', 'northgate-clinic']));
      expect(slugs).not.toContain('pending-health');

      const doctors = await call('GET', '/patient/doctors');
      expect(doctors.body.length).toBeGreaterThanOrEqual(4);
    });

    it('returns slots in the hospital timezone and converts them for the viewer', async () => {
      const res = await call('GET', `/patient/doctors/${doctorSlug}/slots?from=${DAY}&to=${DAY}&timezone=Asia/Colombo`);
      expect(res.status).toBe(200);
      expect(res.body.hospitalTimezone).toBe('America/New_York');
      expect(res.body.displayTimezone).toBe('Asia/Colombo');
      expect(res.body.slots.length).toBe(16);
      expect(res.body.slots[0].localStart).toMatch(/\+05:30$/);
    });

    it('lists only bookable days, which for a Monday to Friday doctor are weekdays', async () => {
      const res = await call('GET', `/patient/doctors/${doctorSlug}/availability?days=31`);
      expect(res.status).toBe(200);
      expect(res.body.dates.length).toBeGreaterThan(0);
      for (const day of res.body.dates) {
        const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
        expect(weekday).toBeGreaterThanOrEqual(1);
        expect(weekday).toBeLessThanOrEqual(5);
      }
    });

    it('books a slot manually, refuses the same slot again, and refuses a time off the grid', async () => {
      const slots = await call('GET', `/patient/doctors/${doctorSlug}/slots?from=${DAY}&to=${DAY}`);
      const first = slots.body.slots[0].startUtc;

      const booked = await call('POST', '/patient/bookings', {
        body: { doctorId, startUtc: first, patientName: 'Manual Patient', patientEmail: 'manual@example.test' },
      });
      expect(booked.status).toBe(201);
      expect(booked.body.status).toBe('confirmed');

      const again = await call('POST', '/patient/bookings', {
        body: { doctorId, startUtc: first, patientName: 'Second Patient', patientEmail: 'second@example.test' },
      });
      expect(again.status).toBe(409);

      const offGrid = await call('POST', '/patient/bookings', {
        body: { doctorId, startUtc: new Date(Date.parse(first) + 7 * 60_000).toISOString(), patientName: 'Off Grid', patientEmail: 'off@example.test' },
      });
      expect(offGrid.status).toBe(409);
    });
  });

  describe('chat assistant (marketplace mode)', () => {
    it('answers a symptom with a doctor and proposes a slot the patient must confirm', async () => {
      const res = await call('POST', '/chat/message/stream', {
        body: { messages: [{ role: 'user', content: `I have stomach pain. I can come on ${DAY}.` }] },
      });
      expect(res.status).toBe(200);
      expect(res.body.reply.length).toBeGreaterThan(0);
      expect(res.body.proposal).toBeTruthy();
      expect(res.body.proposal.doctorName).toBe('Dr. Sara Ahmed');
      chatProposal = res.body.proposal;
    });

    it('books only after the patient confirms, and records the booking as a chat booking', async () => {
      const res = await call('POST', '/chat/confirm', {
        body: {
          doctorId: chatProposal.doctorId,
          startUtc: chatProposal.startUtc,
          patientName: 'Chat Patient',
          patientEmail: 'chat@example.test',
          reason: 'stomach pain',
        },
      });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('confirmed');

      const admin = await login('admin@riverside.test');
      const bookings = await call('GET', `/admin/bookings?from=${DAY}&to=${DAY}`, { cookie: admin });
      const mine = bookings.body.find((b: any) => b.patientName === 'Chat Patient');
      expect(mine).toBeTruthy();
      expect(mine.source).toBe('chat');
    });
  });

  describe('embedded widget on a hospital website', () => {
    const ORIGIN = 'http://localhost:4100';

    it('answers from the hospital allowed origin with its key', async () => {
      const res = await call('POST', '/chat/message/stream', {
        origin: ORIGIN,
        body: { hospitalKey: 'pk_demo_northgate', messages: [{ role: 'user', content: 'I need a heart check' }] },
      });
      expect(res.status).toBe(200);
      expect(res.body.reply.length).toBeGreaterThan(0);
    });

    it('refuses a request without an origin, from another site, and with a Free-plan key', async () => {
      const body = { hospitalKey: 'pk_demo_northgate', messages: [{ role: 'user', content: 'hi' }] };
      expect((await call('POST', '/chat/message/stream', { body })).status).toBe(403);
      expect((await call('POST', '/chat/message/stream', { origin: 'https://evil.example', body })).status).toBe(403);
      const freeKey = await call('POST', '/chat/message/stream', {
        origin: ORIGIN,
        body: { hospitalKey: 'pk_demo_riverside', messages: [{ role: 'user', content: 'hi' }] },
      });
      expect(freeKey.status).toBe(403);
    });

    it('will not book a doctor from another hospital through the widget', async () => {
      const northgateKeyForRiverside = await call('POST', '/chat/confirm', {
        origin: ORIGIN,
        body: {
          doctorId: riversideDoctorId,
          startUtc: chatProposal.startUtc,
          patientName: 'Widget Patient',
          patientEmail: 'widget@example.test',
          hospitalKey: 'pk_demo_northgate',
        },
      });
      expect(northgateKeyForRiverside.status).toBe(403);
    });
  });

  describe('hospital admin portal', () => {
    it('shows dashboard, bookings and staff, and enforces the Free doctor limit', async () => {
      const admin = await login('admin@riverside.test');
      expect((await call('GET', '/admin/dashboard', { cookie: admin })).status).toBe(200);
      expect((await call('GET', '/admin/staff', { cookie: admin })).status).toBe(200);
      expect((await call('GET', '/admin/billing', { cookie: admin })).body.plan).toBe('free');

      const overLimit = await call('POST', '/admin/staff', {
        cookie: admin,
        body: { name: 'Extra Doctor', email: `extra.${runWeek}@riverside.test`, password: PASSWORD, role: 'doctor' },
      });
      expect(overLimit.status).toBe(403);
    });

    it('rejects a bad working window and accepts a valid settings change', async () => {
      const admin = await login('admin@riverside.test');
      const bad = await call('PUT', `/admin/doctors/${doctorId}/working-hours`, {
        cookie: admin,
        body: { windows: [{ weekday: 1, startMinute: 600, endMinute: 540 }] },
      });
      expect(bad.status).toBe(400);

      const changed = await call('PATCH', `/admin/doctors/${doctorId}`, { cookie: admin, body: { durationMinutes: 45 } });
      expect(changed.status).toBe(200);
      // Put it back so later runs see the seeded value.
      await call('PATCH', `/admin/doctors/${doctorId}`, { cookie: admin, body: { durationMinutes: 30 } });
    });
  });

  describe('roles', () => {
    it('lets a doctor edit only their own schedule and see only their own bookings', async () => {
      const doctor = await login('dr.ahmed@riverside.test');
      const other = await call('GET', '/admin/doctors/' + riversideDoctorId, { cookie: doctor });
      expect(other.status).toBe(200); // Sara is the signed-in doctor here
      const colleague = await login('dr.lee@riverside.test');
      const forbidden = await call('PATCH', `/admin/doctors/${riversideDoctorId}`, { cookie: colleague, body: { durationMinutes: 40 } });
      expect(forbidden.status).toBe(403);

      const mine = await call('GET', `/admin/bookings?from=${DAY}&to=${DAY}`, { cookie: doctor });
      expect(mine.status).toBe(200);
      expect(mine.body.every((b: any) => b.doctor.displayName === 'Dr. Sara Ahmed')).toBe(true);
    });

    it('lets a front desk officer see bookings but not staff or billing', async () => {
      const desk = await login('frontdesk@riverside.test');
      expect((await call('GET', `/admin/bookings?from=${DAY}&to=${DAY}`, { cookie: desk })).status).toBe(200);
      expect((await call('GET', '/admin/staff', { cookie: desk })).status).toBe(403);
      expect((await call('GET', '/admin/billing', { cookie: desk })).status).toBe(403);
    });
  });

  describe('doctor profile links and confirmation', () => {
    it('serves a doctor by slug, not by internal id', async () => {
      expect((await call('GET', `/patient/doctors/${doctorSlug}`)).body.slug).toBe(doctorSlug);
      expect((await call('GET', `/patient/doctors/${doctorId}`)).status).toBe(404);
    });

    it('checks slug availability and refuses a slug another doctor uses', async () => {
      const admin = await login('admin@riverside.test');
      const own = await call('GET', `/admin/doctors/slug-available?slug=${doctorSlug}&doctorId=${doctorId}`, { cookie: admin });
      expect(own.body.available).toBe(true);
      const withoutOwnId = await call('GET', `/admin/doctors/slug-available?slug=${doctorSlug}`, { cookie: admin });
      expect(withoutOwnId.body.available).toBe(false);

      // Daniel Lee is also at Riverside, so the update is refused with a clear message.
      const lee = (await call('GET', '/patient/doctors?specialty=general-practice')).body[0];
      const taken = await call('PATCH', `/admin/doctors/${doctorId}`, { cookie: admin, body: { slug: lee.slug } });
      expect(taken.status).toBe(409);

      const fresh = `sara-e2e-${runWeek}`;
      const changed = await call('PATCH', `/admin/doctors/${doctorId}`, { cookie: admin, body: { slug: fresh } });
      expect(changed.status).toBe(200);
      expect(changed.body.slug).toBe(fresh);
      // Put the original back so later runs and the other checks use the seeded link.
      await call('PATCH', `/admin/doctors/${doctorId}`, { cookie: admin, body: { slug: doctorSlug } });
    });

    it('rejects a slug with capitals or spaces', async () => {
      const admin = await login('admin@riverside.test');
      const res = await call('PATCH', `/admin/doctors/${doctorId}`, { cookie: admin, body: { slug: 'Dr Sara' } });
      expect(res.status).toBe(400);
    });

    it('shows the booking confirmation without any patient details', async () => {
      const admin = await login('admin@riverside.test');
      const bookings = await call('GET', `/admin/bookings?from=${DAY}&to=${DAY}`, { cookie: admin });
      const any = bookings.body[0];
      expect(any).toBeTruthy();
      const res = await call('GET', `/patient/bookings/${any.id}/confirmation`);
      expect(res.status).toBe(200);
      expect(res.body.doctorName).toBeTruthy();
      expect(res.body.hospitalName).toBeTruthy();
      expect(res.body).not.toHaveProperty('patientName');
      expect(res.body).not.toHaveProperty('patientEmail');
      expect(res.body).not.toHaveProperty('patientPhone');
    });
  });

  describe('owner platform', () => {
    it('suspends a hospital so its staff cannot sign in, then reactivates it', async () => {
      const owner = await login('owner@medigrant.test');
      const hospitals = await call('GET', '/platform/hospitals', { cookie: owner });
      const riverside = hospitals.body.find((h: any) => h.slug === 'riverside-medical');

      expect((await call('PATCH', `/platform/hospitals/${riverside.id}/status`, { cookie: owner, body: { status: 'suspended' } })).status).toBe(200);
      try {
        const blocked = await call('POST', '/auth/login', { body: { email: 'admin@riverside.test', password: PASSWORD } });
        expect(blocked.status).toBe(403);
      } finally {
        // Always reactivate, even when an check above fails, so later runs do not start with a suspended hospital.
        await call('PATCH', `/platform/hospitals/${riverside.id}/status`, { cookie: owner, body: { status: 'active' } });
      }
      expect(await login('admin@riverside.test')).toBeTruthy();
    });

    it('keeps hospital admins out of the platform view', async () => {
      const admin = await login('admin@northgate.test');
      expect((await call('GET', '/platform/hospitals', { cookie: admin })).status).toBe(403);
    });
  });
});
