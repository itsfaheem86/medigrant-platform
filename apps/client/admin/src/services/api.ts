import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import type { Role } from '@medigrant/shared';

// Session lives in an httpOnly cookie set by the API, so every request sends credentials.
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api';
// Payments (invoices, receipts, card, plan changes) are served by the payments service. In production that is the same
// host as the API, under /api/payments. In development it runs on its own port, so set VITE_PAYMENTS_URL.
// With no setting and the local API, the local payments service on port 3003 is used.
export const PAYMENTS_URL =
  import.meta.env.VITE_PAYMENTS_URL ??
  (API_URL === 'http://localhost:3001/api' ? 'http://localhost:3003/api/payments' : `${API_URL}/payments`);

export type { Role };
// timezone is the zone this person sees times in: their own choice, or the hospital's. hospitalTimezone is the
// hospital's own zone, which working hours always use. Both are null for the owner, who has no hospital.
export type Me = {
  id: string;
  role: Role;
  hospitalId: string | null;
  doctorId: string | null;
  timezone: string | null;
  hospitalTimezone: string | null;
};

export type PhotoPresign = { url: string; fields: Record<string, string>; key: string; maxBytes: number };

// A doctor's note after a visit, and the files attached to it. url is null until the storage bucket is configured.
export type VisitNote = {
  text: string;
  attachments: { id: string; filename: string; contentType: string; url: string | null }[];
};
// What the browser needs to join an Agora channel for a video visit.
export type CallSession = { appId: string; channel: string; uid: number; token: string };

// Front desk booking: the doctors they can book with, their open slots, and the printable receipt.
export type BookableDoctor = {
  id: string;
  displayName: string;
  offersInPerson: boolean;
  offersVideo: boolean;
  durationMinutes: number;
  // Consultation fee in the hospital's currency, in cents. Zero is free.
  feeCents: number;
  currency: string;
};
export type SlotsResponse = { hospitalTimezone: string; slots: { startUtc: string; endUtc: string }[] };
export type StaffBookingBody = {
  doctorId: string;
  startUtc: string;
  patientName: string;
  patientEmail?: string;
  patientPhone?: string;
  reason?: string;
  visitType?: 'in_person' | 'video';
};
export type BookingDetailsBody = {
  patientName?: string;
  patientEmail?: string | null;
  patientPhone?: string | null;
  reason?: string | null;
};
export type Receipt = {
  receiptNumber: string;
  issuedAt: string;
  hospital: { name: string; address: string | null; logoUrl: string | null };
  booking: {
    startUtc: string;
    endUtc: string;
    timezone: string;
    status: 'confirmed' | 'completed' | 'cancelled';
    visitType: 'in_person' | 'video';
    patientName: string;
    patientEmail: string | null;
    patientPhone: string | null;
    reason: string | null;
    doctorName: string;
  };
  // null for a free booking.
  payment: {
    amountCents: number;
    currency: string;
    method: BookingPaymentMethod;
    status: BookingPaymentStatus;
    paidAt: string | null;
    summary: string;
  } | null;
};

// How a booking with a fee is paid, and how that stands. Card bookings wait in pending until Stripe confirms.
export type BookingPaymentMethod = 'none' | 'card' | 'cash';
export type BookingPaymentStatus = 'not_required' | 'pending' | 'paid' | 'due' | 'expired' | 'refund_due' | 'refunded';

// The hospital's own profile. The timezone is set at sign-up and cannot be changed here.
export type HospitalProfile = {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  timezone: string;
  logoUrl: string | null;
  // Doctor fees and booking prices are in this currency.
  currency: string;
  // True once the hospital's Stripe account can take card payments.
  cardPaymentsEnabled: boolean;
  // Key that identifies this hospital to the website assistant (sent in the embed snippet).
  publicKey: string;
  // Websites the assistant may run on, as origins.
  allowedOrigins: string[];
};

export type DoctorDetail = DoctorSettings & {
  photoUrl: string | null;
  hospital: { currency: string };
  workingHours: WorkingWindow[];
  dateOverrides: { id: string; date: string; unavailable: boolean; startMinute: number | null; endMinute: number | null }[];
  specialties: { specialty: { id: string; name: string } }[];
};

export type StaffRow = {
  id: string;
  name: string;
  email: string;
  role: Role;
  deactivatedAt: string | null;
  doctor: { id: string; displayName: string } | null;
};

export type DoctorSettings = {
  id: string;
  displayName: string;
  slug: string;
  slotIntervalMinutes: number;
  durationMinutes: number;
  bufferMinutes: number;
  minNoticeMinutes: number;
  offersInPerson: boolean;
  offersVideo: boolean;
  // Consultation fee in cents, in the hospital's currency. Only admins and managers can change it.
  feeCents: number;
};

export type WorkingWindow = { weekday: number; startMinute: number; endMinute: number };

export type BookingRow = {
  id: string;
  startUtc: string;
  endUtc: string;
  // The timezone the hospital had when the booking was made. Times for this booking are read in this zone.
  timezone: string;
  // pending_payment: a card booking holding its slot until the payment arrives.
  status: 'confirmed' | 'completed' | 'cancelled' | 'pending_payment';
  source: 'manual' | 'chat';
  patientName: string;
  patientEmail: string | null;
  patientPhone: string | null;
  reason: string | null;
  visitType: 'in_person' | 'video';
  videoRoom: string | null;
  videoRequestedAt: string | null;
  videoAcceptedAt: string | null;
  priceCents: number;
  currency: string;
  paymentMethod: BookingPaymentMethod;
  paymentStatus: BookingPaymentStatus;
  paidAt: string | null;
  holdExpiresAt: string | null;
  doctor: { id: string; displayName: string };
};

export type QaRow = { id: string; question: string; answer: string };

export type RegisterHospitalBody = {
  hospitalName: string;
  slug: string;
  timezone: string;
  address?: string;
  adminName: string;
  adminEmail: string;
  password: string;
};
// Step 1 creates the hospital. The setup token links it to the plan step.
export type RegisterHospitalResult = { hospitalId: string; slug: string; setupToken: string };
export type ChoosePlanBody = { setupToken: string; plan: 'free' | 'pro' };
export type ChoosePlanResult = { hospitalId: string; plan: 'free' | 'pro'; checkoutUrl?: string };

export type DateOverrideBody = {
  date: string;
  unavailable: boolean;
  startMinute?: number;
  endMinute?: number;
};

export type Dashboard = {
  doctorCount: number;
  upcomingThisWeek: number;
  bookingsByStatus: Record<string, number>;
  nextBookings: { id: string; startUtc: string; patientName: string; doctor: { displayName: string } }[];
};

export type CurrentPlan = {
  plan: 'free' | 'pro';
  status: string;
  maxDoctors: number | null;
  doctorCount: number;
  chatbotEmbed: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  canUpdatePaymentMethod: boolean;
};

export type PaymentStatus = 'paid' | 'failed' | 'refunded';

export type PaymentRow = {
  // The Stripe invoice id. The payments service uses it as the payment id.
  id: string;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  paidAt: string | null;
  createdAt: string;
};

export type PlatformPaymentRow = PaymentRow & { hospital: { name: string; slug: string } };

export type WebhookEventRow = {
  stripeEventId: string;
  eventType: string;
  status: 'review' | 'failed';
  attempts: number;
  error: string | null;
  receivedAt: string;
  processedAt: string | null;
};

export type PlatformHospital = {
  id: string;
  name: string;
  slug: string;
  status: 'pending' | 'active' | 'suspended';
  timezone: string;
  subscription: { status: string; plan: { code: string; name: string } } | null;
  _count: { doctors: number };
  payments: { status: PaymentStatus; amountCents: number; currency: string; paidAt: string | null }[];
};

// The hospital's own Stripe account for patient card payments, and the platform's fee on its plan.
export type ConnectStatus = {
  connected: boolean;
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
  plan: 'free' | 'pro';
  feeBps: number;
  feeFixedCents: number;
};

export type BookingPaymentRow = {
  bookingId: string;
  method: 'card' | 'cash';
  status: 'pending' | 'paid' | 'refunded' | 'expired';
  amountCents: number;
  currency: string;
  platformFeeCents: number;
  paidAt: string | null;
  feeInvoiceId: string | null;
  createdAt: string;
};

// The platform's booking fees for one hospital, with its name joined in.
export type BookingFeeRow = {
  hospitalId: string;
  hospital: { name: string; slug: string };
  currency: string;
  paidBookings: number;
  volumeCents: number;
  cardFeesCents: number;
  cashFeesInvoicedCents: number;
  cashFeesOwedCents: number;
};

export type Revenue = { currency: string; activeProSubscriptions: number; monthlyRecurringCents: number };

const coreBase = fetchBaseQuery({ baseUrl: API_URL, credentials: 'include' });
const paymentsBase = fetchBaseQuery({ baseUrl: PAYMENTS_URL, credentials: 'include' });

// Paths that start with /payments go to the payments service, with the prefix removed. Everything else goes to the API.
// Both use the same session cookie.
const baseQuery: typeof coreBase = (args, api, extra) => {
  if (typeof args === 'string') {
    return args.startsWith('/payments/') ? paymentsBase(args.slice('/payments'.length), api, extra) : coreBase(args, api, extra);
  }
  return args.url.startsWith('/payments/')
    ? paymentsBase({ ...args, url: args.url.slice('/payments'.length) }, api, extra)
    : coreBase(args, api, extra);
};

export const api = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: ['Me', 'Staff', 'Bookings', 'Qa', 'PlatformQa', 'Billing', 'Platform', 'HospitalProfile', 'Visit', 'BookingPayments'],
  endpoints: (build) => ({
    me: build.query<Me, void>({ query: () => '/auth/me', providesTags: ['Me'] }),
    login: build.mutation<{ id: string; role: Role }, { email: string; password: string }>({
      query: (body) => ({ url: '/auth/login', method: 'POST', body }),
      invalidatesTags: ['Me'],
    }),
    logout: build.mutation<{ ok: boolean }, void>({
      query: () => ({ url: '/auth/logout', method: 'POST' }),
      invalidatesTags: ['Me'],
    }),

    dashboard: build.query<Dashboard, void>({ query: () => '/admin/dashboard', providesTags: ['Bookings'] }),

    staff: build.query<StaffRow[], void>({ query: () => '/admin/staff', providesTags: ['Staff'] }),
    createStaff: build.mutation<
      StaffRow,
      { name: string; email: string; password: string; role: 'manager' | 'doctor' | 'front_desk'; displayName?: string }
    >({
      query: (body) => ({ url: '/admin/staff', method: 'POST', body }),
      invalidatesTags: ['Staff'],
    }),
    setStaffActive: build.mutation<{ id: string; active: boolean }, { id: string; active: boolean }>({
      query: ({ id, active }) => ({ url: `/admin/staff/${id}/active`, method: 'PATCH', body: { active } }),
      invalidatesTags: ['Staff'],
    }),
    addDateOverride: build.mutation<DoctorDetail['dateOverrides'][number], { doctorId: string } & DateOverrideBody>({
      query: ({ doctorId, ...body }) => ({ url: `/admin/doctors/${doctorId}/date-overrides`, method: 'POST', body }),
      invalidatesTags: ['Staff'],
    }),
    deleteDateOverride: build.mutation<{ deleted: boolean }, string>({
      query: (id) => ({ url: `/admin/date-overrides/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Staff'],
    }),
    // Is a profile link free? The check spans all hospitals, and the doctor being edited is excluded.
    slugAvailable: build.query<{ available: boolean }, { slug: string; doctorId: string }>({
      query: ({ slug, doctorId }) => ({ url: '/admin/doctors/slug-available', params: { slug, doctorId } }),
    }),
    doctor: build.query<DoctorDetail, string>({
      query: (id) => `/admin/doctors/${id}`,
      providesTags: ['Staff'],
    }),
    updateDoctor: build.mutation<DoctorSettings, { id: string } & Partial<Omit<DoctorSettings, 'id'>>>({
      query: ({ id, ...body }) => ({ url: `/admin/doctors/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Staff'],
    }),
    setWorkingHours: build.mutation<WorkingWindow[], { doctorId: string; windows: WorkingWindow[] }>({
      query: ({ doctorId, windows }) => ({
        url: `/admin/doctors/${doctorId}/working-hours`,
        method: 'PUT',
        body: { windows },
      }),
    }),
    setDoctorSpecialties: build.mutation<void, { doctorId: string; specialtyIds: string[] }>({
      query: ({ doctorId, specialtyIds }) => ({
        url: `/admin/doctors/${doctorId}/specialties`,
        method: 'PUT',
        body: { specialtyIds },
      }),
    }),
    specialties: build.query<{ id: string; name: string; slug: string }[], void>({
      query: () => ({ url: '/patient/specialties' }),
    }),

    bookings: build.query<BookingRow[], { from?: string; to?: string; status?: string }>({
      query: (params) => ({ url: '/admin/bookings', params }),
      providesTags: ['Bookings'],
    }),
    // The doctor (their own visits) or an admin lets a patient into a video visit.
    acceptVideo: build.mutation<BookingRow, string>({
      query: (id) => ({ url: `/admin/bookings/${id}/video/accept`, method: 'PATCH' }),
      invalidatesTags: ['Bookings'],
    }),
    updateBooking: build.mutation<BookingRow, { id: string; status: BookingRow['status'] }>({
      query: ({ id, status }) => ({ url: `/admin/bookings/${id}`, method: 'PATCH', body: { status } }),
      invalidatesTags: ['Bookings'],
    }),

    qa: build.query<QaRow[], void>({ query: () => '/admin/qa', providesTags: ['Qa'] }),
    createQa: build.mutation<QaRow, { question: string; answer: string }>({
      query: (body) => ({ url: '/admin/qa', method: 'POST', body }),
      invalidatesTags: ['Qa'],
    }),
    updateQa: build.mutation<QaRow, { id: string; question: string; answer: string }>({
      query: ({ id, ...body }) => ({ url: `/admin/qa/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Qa'],
    }),
    presignPhoto: build.mutation<PhotoPresign, { doctorId: string; contentType: string }>({
      query: ({ doctorId, contentType }) => ({
        url: `/admin/doctors/${doctorId}/photo/presign`,
        method: 'POST',
        body: { contentType },
      }),
    }),
    confirmPhoto: build.mutation<{ photoUrl: string | null }, { doctorId: string; key: string }>({
      query: ({ doctorId, key }) => ({ url: `/admin/doctors/${doctorId}/photo/confirm`, method: 'POST', body: { key } }),
      invalidatesTags: ['Staff'],
    }),
    removePhoto: build.mutation<{ photoUrl: null }, string>({
      query: (doctorId) => ({ url: `/admin/doctors/${doctorId}/photo`, method: 'DELETE' }),
      invalidatesTags: ['Staff'],
    }),
    hospitalProfile: build.query<HospitalProfile, void>({ query: () => '/admin/hospital', providesTags: ['HospitalProfile'] }),
    updateHospital: build.mutation<
      HospitalProfile,
      { name: string; address: string; timezone: string; currency?: string; allowedOrigins?: string[] }
    >({
      query: (body) => ({ url: '/admin/hospital', method: 'PATCH', body }),
      invalidatesTags: ['HospitalProfile'],
    }),
    presignLogo: build.mutation<PhotoPresign, { contentType: string }>({
      query: (body) => ({ url: '/admin/hospital/logo/presign', method: 'POST', body }),
    }),
    confirmLogo: build.mutation<{ logoUrl: string | null }, { key: string }>({
      query: (body) => ({ url: '/admin/hospital/logo/confirm', method: 'POST', body }),
      invalidatesTags: ['HospitalProfile'],
    }),
    removeLogo: build.mutation<{ logoUrl: null }, void>({
      query: () => ({ url: '/admin/hospital/logo', method: 'DELETE' }),
      invalidatesTags: ['HospitalProfile'],
    }),
    bookableDoctors: build.query<BookableDoctor[], void>({ query: () => '/admin/bookings/doctors', providesTags: ['Staff'] }),
    doctorSlots: build.query<SlotsResponse, { doctorId: string; from: string; to: string }>({
      query: ({ doctorId, from, to }) => `/admin/bookings/doctors/${doctorId}/slots?from=${from}&to=${to}`,
    }),
    createBooking: build.mutation<{ id: string; startUtc: string }, StaffBookingBody>({
      query: (body) => ({ url: '/admin/bookings', method: 'POST', body }),
      invalidatesTags: ['Bookings'],
    }),
    updateBookingDetails: build.mutation<BookingRow, { id: string } & BookingDetailsBody>({
      query: ({ id, ...body }) => ({ url: `/admin/bookings/${id}/details`, method: 'PATCH', body }),
      invalidatesTags: ['Bookings'],
    }),
    moveBooking: build.mutation<{ id: string; startUtc: string; endUtc: string; timezone: string }, { id: string; startUtc: string }>({
      query: ({ id, startUtc }) => ({ url: `/admin/bookings/${id}/time`, method: 'PATCH', body: { startUtc } }),
      invalidatesTags: ['Bookings'],
    }),
    bookingReceipt: build.query<Receipt, string>({ query: (id) => `/admin/bookings/${id}/receipt` }),
    // Taking a booking's fee. The API signs a payment token for the booking; the payments service records the cash or
    // opens the card link with it. The booking list catches up when the payments service's copy reaches the API.
    takeCashPayment: build.mutation<{ status: string; platformFeeCents: number }, string>({
      queryFn: async (id, _api, _extra, baseQuery) => {
        const token = await baseQuery({ url: `/admin/bookings/${id}/payment-token`, method: 'POST' });
        if (token.error) return { error: token.error };
        const paid = await baseQuery({
          url: '/payments/hospital/bookings/cash',
          method: 'POST',
          body: { paymentToken: (token.data as { paymentToken: string }).paymentToken },
        });
        if (paid.error) return { error: paid.error };
        return { data: paid.data as { status: string; platformFeeCents: number } };
      },
      invalidatesTags: ['BookingPayments'],
    }),
    cardPaymentLink: build.mutation<{ url: string }, string>({
      queryFn: async (id, _api, _extra, baseQuery) => {
        const token = await baseQuery({ url: `/admin/bookings/${id}/payment-token`, method: 'POST' });
        if (token.error) return { error: token.error };
        const link = await baseQuery({
          url: '/payments/hospital/bookings/card-link',
          method: 'POST',
          body: { paymentToken: (token.data as { paymentToken: string }).paymentToken },
        });
        if (link.error) return { error: link.error };
        return { data: link.data as { url: string } };
      },
    }),
    bookingNote: build.query<VisitNote, string>({ query: (id) => `/admin/bookings/${id}/note`, providesTags: ['Visit'] }),
    saveBookingNote: build.mutation<VisitNote, { id: string; text: string }>({
      query: ({ id, text }) => ({ url: `/admin/bookings/${id}/note`, method: 'PUT', body: { text } }),
      invalidatesTags: ['Visit'],
    }),
    videoSession: build.mutation<CallSession, string>({
      query: (id) => ({ url: `/admin/bookings/${id}/video/session`, method: 'POST' }),
    }),
    presignNoteAttachment: build.mutation<PhotoPresign, { id: string; contentType: string }>({
      query: ({ id, contentType }) => ({ url: `/admin/bookings/${id}/note/attachments/presign`, method: 'POST', body: { contentType } }),
    }),
    confirmNoteAttachment: build.mutation<VisitNote, { id: string; key: string; filename: string }>({
      query: ({ id, key, filename }) => ({ url: `/admin/bookings/${id}/note/attachments/confirm`, method: 'POST', body: { key, filename } }),
      invalidatesTags: ['Visit'],
    }),
    removeNoteAttachment: build.mutation<VisitNote, { id: string; attachmentId: string }>({
      query: ({ id, attachmentId }) => ({ url: `/admin/bookings/${id}/note/attachments/${attachmentId}`, method: 'DELETE' }),
      invalidatesTags: ['Visit'],
    }),
    deleteQa: build.mutation<{ deleted: boolean }, string>({
      query: (id) => ({ url: `/admin/qa/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Qa'],
    }),

    profile: build.query<{ id: string; name: string; email: string; role: Role; timezone: string | null }, void>({
      query: () => '/admin/profile',
      providesTags: ['Me'],
    }),
    updateProfile: build.mutation<
      { id: string; name: string; email: string; role: Role; timezone: string | null },
      { name?: string; timezone?: string; currentPassword?: string; newPassword?: string }
    >({
      query: (body) => ({ url: '/admin/profile', method: 'PATCH', body }),
      invalidatesTags: ['Me'],
    }),

    // The plan comes from the API. The renewal date and the card status come from the payments service. One screen, two calls.
    currentPlan: build.query<CurrentPlan, void>({
      queryFn: async (_arg, _api, _extra, baseQuery) => {
        const plan = await baseQuery('/admin/billing');
        if (plan.error) return { error: plan.error };
        const sub = await baseQuery('/payments/hospital/subscription');
        if (sub.error) return { error: sub.error };
        const details = sub.data as { cancelAtPeriodEnd: boolean; currentPeriodEnd: string; canUpdatePaymentMethod: boolean };
        return {
          data: {
            ...(plan.data as CurrentPlan),
            cancelAtPeriodEnd: details.cancelAtPeriodEnd,
            currentPeriodEnd: details.currentPeriodEnd || null,
            canUpdatePaymentMethod: details.canUpdatePaymentMethod,
          },
        };
      },
      providesTags: ['Billing'],
    }),
    startCheckout: build.mutation<{ url: string }, void>({
      query: () => ({ url: '/payments/hospital/checkout', method: 'POST' }),
    }),
    startSignupCheckout: build.mutation<{ url: string }, { setupToken: string }>({
      query: (body) => ({ url: '/payments/signup/checkout', method: 'POST', body }),
    }),
    connectStatus: build.query<ConnectStatus, void>({ query: () => '/payments/hospital/connect', providesTags: ['Billing'] }),
    startConnectOnboarding: build.mutation<{ url: string }, void>({
      query: () => ({ url: '/payments/hospital/connect/onboard', method: 'POST' }),
    }),
    hospitalBookingPayments: build.query<BookingPaymentRow[], void>({
      query: () => '/payments/hospital/booking-payments',
      providesTags: ['BookingPayments'],
    }),
    billingPayments: build.query<PaymentRow[], void>({ query: () => '/payments/hospital/payments', providesTags: ['Billing'] }),
    // Stripe's receipt links expire, so these are never cached.
    paymentReceipt: build.query<{ url: string }, string>({
      query: (id) => `/payments/hospital/payments/${id}/receipt`,
      keepUnusedDataFor: 0,
    }),
    requestCancel: build.mutation<{ cancelAtPeriodEnd: boolean }, void>({
      query: () => ({ url: '/payments/hospital/cancel', method: 'POST' }),
      invalidatesTags: ['Billing'],
    }),
    paymentMethodPortal: build.mutation<{ url: string }, void>({
      query: () => ({ url: '/payments/hospital/payment-method', method: 'POST' }),
    }),
    requestResume: build.mutation<{ cancelAtPeriodEnd: boolean }, void>({
      query: () => ({ url: '/payments/hospital/resume', method: 'POST' }),
      invalidatesTags: ['Billing'],
    }),

    // Each hospital's latest payment comes from the payments service, joined here, so the page keeps its shape.
    platformHospitals: build.query<PlatformHospital[], void>({
      queryFn: async (_arg, _api, _extra, baseQuery) => {
        const hospitals = await baseQuery('/platform/hospitals');
        if (hospitals.error) return { error: hospitals.error };
        const list = hospitals.data as PlatformHospital[];
        const ids = list.map((h) => h.id).join(',');
        const latest = ids
          ? await baseQuery(`/payments/platform/payments/latest?hospitalIds=${encodeURIComponent(ids)}`)
          : { data: {} };
        if (latest.error) return { error: latest.error };
        const byHospital = latest.data as Record<string, PaymentRow & { hospitalId: string }>;
        return {
          data: list.map((h) => {
            const p = byHospital[h.id];
            return { ...h, payments: p ? [{ status: p.status, amountCents: p.amountCents, currency: p.currency, paidAt: p.paidAt }] : [] };
          }),
        };
      },
      providesTags: ['Platform'],
    }),
    setHospitalStatus: build.mutation<{ id: string; status: string }, { id: string; status: 'active' | 'suspended' }>({
      query: ({ id, status }) => ({ url: `/platform/hospitals/${id}/status`, method: 'PATCH', body: { status } }),
      invalidatesTags: ['Platform'],
    }),
    revenue: build.query<Revenue, void>({ query: () => '/payments/platform/revenue', providesTags: ['Platform'] }),
    // Each payment's hospital name comes from the platform hospital list, joined here.
    platformPayments: build.query<PlatformPaymentRow[], void>({
      queryFn: async (_arg, _api, _extra, baseQuery) => {
        const payments = await baseQuery('/payments/platform/payments');
        if (payments.error) return { error: payments.error };
        const hospitals = await baseQuery('/platform/hospitals');
        if (hospitals.error) return { error: hospitals.error };
        const names = new Map((hospitals.data as PlatformHospital[]).map((h) => [h.id, { name: h.name, slug: h.slug }]));
        const rows = payments.data as (PaymentRow & { hospitalId: string })[];
        return {
          data: rows.map((p) => ({
            ...p,
            hospital: names.get(p.hospitalId) ?? { name: 'Unknown hospital', slug: '' },
          })),
        };
      },
      providesTags: ['Platform'],
    }),
    // Booking fee totals per hospital from the payments service, with names from the hospital list.
    platformBookingFees: build.query<BookingFeeRow[], void>({
      queryFn: async (_arg, _api, _extra, baseQuery) => {
        const fees = await baseQuery('/payments/platform/booking-fees');
        if (fees.error) return { error: fees.error };
        const hospitals = await baseQuery('/platform/hospitals');
        if (hospitals.error) return { error: hospitals.error };
        const names = new Map((hospitals.data as PlatformHospital[]).map((h) => [h.id, { name: h.name, slug: h.slug }]));
        return {
          data: (fees.data as Omit<BookingFeeRow, 'hospital'>[]).map((f) => ({
            ...f,
            hospital: names.get(f.hospitalId) ?? { name: 'Unknown hospital', slug: '' },
          })),
        };
      },
      providesTags: ['Platform'],
    }),
    invoiceCashFees: build.mutation<{ invoices: number; failed: number }, void>({
      query: () => ({ url: '/payments/platform/booking-fees/invoice', method: 'POST' }),
      invalidatesTags: ['Platform'],
    }),
    platformPaymentReceipt: build.query<{ url: string }, string>({
      query: (id) => `/payments/platform/payments/${id}/receipt`,
      keepUnusedDataFor: 0,
    }),
    platformWebhookEvents: build.query<WebhookEventRow[], void>({
      query: () => '/payments/platform/webhook-events',
      providesTags: ['Platform'],
    }),
    retryWebhookEvent: build.mutation<{ stripeEventId: string; status: string; error: string | null }, string>({
      query: (id) => ({ url: `/payments/platform/webhook-events/${id}/retry`, method: 'POST' }),
      invalidatesTags: ['Platform'],
    }),
    resolveWebhookEvent: build.mutation<{ stripeEventId: string; status: string }, string>({
      query: (id) => ({ url: `/payments/platform/webhook-events/${id}/resolve`, method: 'POST' }),
      invalidatesTags: ['Platform'],
    }),

    platformQa: build.query<QaRow[], void>({ query: () => '/platform/qa', providesTags: ['PlatformQa'] }),
    createPlatformQa: build.mutation<QaRow, { question: string; answer: string }>({
      query: (body) => ({ url: '/platform/qa', method: 'POST', body }),
      invalidatesTags: ['PlatformQa'],
    }),
    updatePlatformQa: build.mutation<QaRow, { id: string; question: string; answer: string }>({
      query: ({ id, ...body }) => ({ url: `/platform/qa/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['PlatformQa'],
    }),
    deletePlatformQa: build.mutation<{ deleted: boolean }, string>({
      query: (id) => ({ url: `/platform/qa/${id}`, method: 'DELETE' }),
      invalidatesTags: ['PlatformQa'],
    }),

    // Public: a hospital signs up. Pro returns a Stripe checkout URL to send the admin to.
    registerHospital: build.mutation<RegisterHospitalResult, RegisterHospitalBody>({
      query: (body) => ({ url: '/auth/register-hospital', method: 'POST', body }),
    }),
    // Public. Used while the admin types the hospital's profile link.
    hospitalSlugAvailable: build.query<{ available: boolean }, { slug: string }>({
      query: ({ slug }) => ({ url: '/auth/hospital-slug-available', params: { slug } }),
    }),
    // Public. Always answers the same way, so it cannot show which emails have accounts.
    forgotPassword: build.mutation<{ ok: boolean }, { email: string }>({
      query: (body) => ({ url: '/auth/password/forgot', method: 'POST', body }),
    }),
    resetPassword: build.mutation<{ ok: boolean }, { token: string; password: string }>({
      query: (body) => ({ url: '/auth/password/reset', method: 'POST', body }),
    }),
    choosePlan: build.mutation<ChoosePlanResult, ChoosePlanBody>({
      query: (body) => ({ url: '/auth/register-hospital/plan', method: 'POST', body }),
    }),
  }),
});

export const {
  useMeQuery,
  useLoginMutation,
  useLogoutMutation,
  useDashboardQuery,
  useStaffQuery,
  useDoctorQuery,
  useSlugAvailableQuery,
  useCreateStaffMutation,
  useUpdateDoctorMutation,
  useSetWorkingHoursMutation,
  useSetDoctorSpecialtiesMutation,
  useSpecialtiesQuery,
  useBookingsQuery,
  useUpdateBookingMutation,
  useAcceptVideoMutation,
  useQaQuery,
  useCreateQaMutation,
  useUpdateQaMutation,
  useDeleteQaMutation,
  usePresignPhotoMutation,
  useConfirmPhotoMutation,
  useRemovePhotoMutation,
  useProfileQuery,
  useUpdateProfileMutation,
  useHospitalProfileQuery,
  useUpdateHospitalMutation,
  usePresignLogoMutation,
  useConfirmLogoMutation,
  useRemoveLogoMutation,
  useBookableDoctorsQuery,
  useDoctorSlotsQuery,
  useCreateBookingMutation,
  useUpdateBookingDetailsMutation,
  useMoveBookingMutation,
  useBookingReceiptQuery,
  useTakeCashPaymentMutation,
  useCardPaymentLinkMutation,
  useConnectStatusQuery,
  useStartConnectOnboardingMutation,
  useHospitalBookingPaymentsQuery,
  usePlatformBookingFeesQuery,
  useInvoiceCashFeesMutation,
  useBookingNoteQuery,
  useSaveBookingNoteMutation,
  useVideoSessionMutation,
  usePresignNoteAttachmentMutation,
  useConfirmNoteAttachmentMutation,
  useRemoveNoteAttachmentMutation,
  useCurrentPlanQuery,
  useStartCheckoutMutation,
  useStartSignupCheckoutMutation,
  useBillingPaymentsQuery,
  useLazyPaymentReceiptQuery,
  useRequestCancelMutation,
  usePaymentMethodPortalMutation,
  useRequestResumeMutation,
  usePlatformHospitalsQuery,
  useSetHospitalStatusMutation,
  useRevenueQuery,
  usePlatformPaymentsQuery,
  useLazyPlatformPaymentReceiptQuery,
  usePlatformWebhookEventsQuery,
  useRetryWebhookEventMutation,
  useResolveWebhookEventMutation,
  useSetStaffActiveMutation,
  useAddDateOverrideMutation,
  useDeleteDateOverrideMutation,
  usePlatformQaQuery,
  useCreatePlatformQaMutation,
  useUpdatePlatformQaMutation,
  useDeletePlatformQaMutation,
  useRegisterHospitalMutation,
  useChoosePlanMutation,
  useHospitalSlugAvailableQuery,
  useForgotPasswordMutation,
  useResetPasswordMutation,
} = api;
