# Medigrant: Multi-Hospital Appointment Booking with AI Chatbot

Demo project for the Technical Lead, AI & Application Development interview at Legacy Health LLC.
Interview: November 4, 2026, 5:00 to 5:30 PM.

## Goal

Medigrant is a platform where hospitals register, manage their own doctors and staff, and accept bookings. Patients book across all hospitals on Medigrant, either through a normal UI or through an AI chatbot that books by conversation. The chatbot also ships as an embeddable widget that a hospital adds to its own website.

Example flow: patient says "I have stomach pain", the AI finds a matching doctor across hospitals and their open slots, asks the patient to confirm a slot, and books it without the patient clicking through the app.

## Tenants and Roles

- **Medigrant owner**: runs the platform. Sees all hospitals, plans, and revenue. Not tied to a hospital.
- **Hospital**: the tenant. Self-registers, picks a plan, and manages its own data.
- Within a hospital: `hospital_admin`, `manager`, `doctor`, `front_desk` (front desk officer). Every one of them logs in with their own account.

Onboarding: a hospital self-registers and picks Free or Pro. Free is active immediately. Pro goes through Stripe Checkout and stays pending until the webhook confirms payment.

Plans (decided): Free allows 2 doctors and has no embeddable widget. Pro has unlimited doctors and the embed. Pro price is still open.

## Architecture

Monorepo (pnpm workspaces) with four packages and one shared types package:

```
/packages
  /api        NestJS (REST), Prisma, class-validator. Serves all frontends.
  /admin      React (Vite). Hospital staff portal and Medigrant owner portal.
  /patient    Next.js (App Router). Public marketplace for patients.
  /chatbot    React widget (Vite library mode), one JS bundle loaded by script tag.
  /shared     TypeScript types generated from the API's OpenAPI spec.
```

Database: one PostgreSQL instance, shared schema, tenant isolation with row-level security (RLS).

### Multi-tenancy and RLS

- Every tenant table carries `hospital_id`: staff, working hours, date overrides, bookings, Q&A, subscriptions.
- `Specialty` is a global catalog owned by Medigrant. `QaEntry.hospital_id` is nullable: null means platform-wide Q&A used by the marketplace chatbot.
- RLS policies compare `hospital_id` to a per-transaction setting (`app.hospital_id`). Policies are raw SQL in Prisma migrations.
- The application connects as a normal database role without `BYPASSRLS` and is not the table owner. Migrations use a separate privileged role.
- A request context (AsyncLocalStorage via `nestjs-cls`) holds `hospitalId` and `role` from the JWT. A Prisma client extension sets them with `set_config` at the start of each transaction.
- The owner role sees all rows. The public marketplace context is SELECT-only on active hospitals and their doctors.
- Services also filter by `hospitalId` explicitly, so a missing policy is caught by tests rather than leaking data.

### Backend

- NestJS, REST, Prisma, class-validator and class-transformer with a global `ValidationPipe` (`whitelist`, `transform`), `@nestjs/swagger` for OpenAPI.
- Admin auth: JWT in an httpOnly cookie. Claims: `userId`, `role`, `hospitalId`.
- Patients can have accounts. The `Patient` table is not tied to a hospital, and only the owner context reads it. A booking made while signed in is saved to the patient's account. Guest bookings still work and capture details at booking time.
- Role-based field filtering happens in the Prisma `select` inside the service, not in the controller after fetching.

Route prefixes come from separate feature controllers:

```
/api/platform/*   owner: hospitals, plans, revenue, platform Q&A
/api/admin/*      hospital staff: staff, bookings, Q&A, dashboard, profile, billing
/api/auth/*       login, logout, hospital registration (public)
/api/billing/*    Stripe webhook (signature verified)
/api/patient/*    public: hospitals, doctors, slots, manual booking, Q&A
/api/chat/*       public: chatbot message endpoint
```

### Frontend libraries

- **Admin (React)**: Tailwind CSS, shadcn/ui, Redux Toolkit with RTK Query, React Hook Form with Zod.
- **Patient (Next.js)**: Tailwind CSS, shadcn/ui, Zustand, server components for initial page data, SSR for SEO, React Hook Form with Zod.
- **Chatbot widget (React)**: Tailwind CSS in a shadow DOM so styles do not leak either way. Floating bubble in the bottom corner. Calls `/api/chat/*`.

Validation is split: class-validator on the API, Zod in the frontends. The OpenAPI spec is the contract between them.

### Slot generation

Slots are computed at request time from working hours. They are not stored as rows. This follows the approach Cal.com uses:

- Slot interval (how often a slot starts) and slot length are set per doctor by the doctor or a hospital admin, in the style of Cal.com. The exact settings UI is pending a Cal.com flow screenshot from the user.
- Bookable time is the intersection of the weekly schedule (in the hospital's timezone), date overrides that replace the weekly rule on specific days, existing bookings, minimum notice, and the slot interval.
- Weekly rules are expanded into UTC intervals per day (DST handled there), busy intervals are subtracted in one sweep, and the remainder is stepped on a fixed interval grid.
- Bookings are fetched in one batch and grouped in memory, so the calculation makes no per-slot database calls.
- One shared `getOpenSlots(doctorId, range)` serves the patient API and the chatbot.

Skipped for the demo (mention as future work): external calendar sync, round-robin, booking limits, and Cal.com's Optimized Slots.

Double-booking guard: a unique constraint on `(doctor_id, start_time)`. Booking creation re-checks the slot inside a transaction and returns 409 if it was taken.

### Chatbot

- Claude uses tool calls and is called only from the backend, so the API key never reaches the browser or the widget.
- Tools: `find_doctors(specialty, hospitalId?)`, `get_open_slots(doctorId)`, `create_booking(...)`.
- Two modes:
  - **Marketplace** (patient app): searches across all hospitals.
  - **Embed** (widget on a hospital site): scoped to that hospital. The hospital ID comes from the key, never from the model.
- Q&A retrieval: each Q&A entry is embedded (Amazon Titan Text Embeddings V2 on Bedrock) and stored in Postgres with pgvector. For each patient message, the assistant receives the closest entries from the hospital and the platform-wide list, plus any entry not yet embedded. Schedules are never retrieved: doctors and open times come from live tools, so availability is always current.
- Without embeddings (`EMBEDDINGS_ENABLED` off), the assistant receives up to 40 Q&A entries as context, as before.
- Entries saved before embeddings were turned on are embedded by the hospital admin's reindex action.
- The server enforces confirmation, not the model: `create_booking` runs only after an explicit patient confirm turn, and the slot is re-checked at booking time.
- Guardrails: no diagnosis or medical advice, emergency situations get a "call emergency services" message, and a clarifying question when intent is unclear.

### Embed

- A hospital copies a script tag containing its public key: `data-hospital-key`.
- The key is checked server-side against the hospital's allowed-origins list. A request from any other origin is rejected.
- Free-plan hospitals get no working key.

## Data Model (first pass)

- `Hospital`: id, name, slug, address, timezone, status (pending, active, suspended), publicKey, allowedOrigins
- `Plan`, `Subscription`: plan limits, Stripe IDs, status, current period end
- `Staff`: id, hospitalId (null for owner), role (owner, hospital_admin, manager, doctor), name, email, passwordHash
- `Doctor`: staffId, hospitalId, displayName (public), slotIntervalMinutes, durationMinutes, bufferMinutes, minNoticeMinutes. One row per Staff with role doctor, edited by the doctor or a hospital admin. Public pages read `Doctor` and never `Staff`, since `Staff` holds emails and password hashes
- `Specialty` (global), `DoctorSpecialty`
- `WorkingHours`: doctorId, hospitalId, weekday, startTime, endTime
- `DateOverride`: doctorId, hospitalId, date, startTime, endTime, unavailable
- `Booking`: id, hospitalId, doctorId, startUtc, endUtc, status, patientName, patientPhone or email, reason, source (manual or chat)
- `QaEntry`: hospitalId (nullable), question, answer

Doctors are staff records with their own logins. Nurses are not part of the model.

## Folder Structure

Rule for all frontends: code used across features goes in the global `components/` or `hooks/` folder. Code used by one feature stays inside that feature's folder.

### apps/services/core

```
src/
  main.ts                    ValidationPipe, CORS, cookie-parser, Swagger
  app.module.ts
  config/                    env validation, config service
  prisma/                    PrismaService, tenant-context extension (RLS settings)
  common/
    guards/                  jwt-auth, roles, hospital-key, plan
    decorators/              @Roles, @CurrentUser
    filters/                 HTTP exception filter
    select/                  per-role Prisma select maps
  auth/                      login, logout, registration, JWT strategy
  hospitals/                 hospital CRUD, key and origin lookup
  billing/                   plans, subscriptions, Stripe checkout and webhook, plan limits
  platform/                  owner-only endpoints
  staff/                     doctors, managers
  specialties/
  schedules/                 working hours and date overrides
  slots/                     SlotService.getOpenSlots (pure functions plus service)
  bookings/
  qna/
  dashboard/
  chat/                      controller, service, tools, prompts
prisma/                      schema.prisma, migrations (including RLS SQL), seed.ts
test/                        e2e and cross-tenant isolation specs
```

### apps/client/admin

```
src/
  main.tsx, App.tsx, router.tsx     routes gated by role
  app/                              Redux store, typed hooks
  services/api/                     RTK Query base API and endpoint slices
  features/
    auth/                           login, hospital registration, plan picker
    billing/                        current plan, upgrade
    platform/                       owner only: hospitals, revenue, plans
    staff/                          staff table, form, schedule editor
    bookings/
    qna/
    dashboard/
    profile/
  components/                       global: ui (shadcn), layout, shared
  hooks/                            global: cross-feature only
  lib/                              Zod schemas, utils
```

### apps/client/patient

```
src/
  app/                              pages: home, hospitals, doctors search, doctor profile,
                                    booking, confirmation, FAQ
  features/
    hospitals/                      components
    doctors/                        components (cards, list, slot picker, filters)
    booking/                        components, hooks
    chat/                           wrapper around the chatbot package
  components/                       global: ui (shadcn), layout
  hooks/                            global: useDebounce
  lib/                              server and client fetch wrappers, Zod schemas
  stores/                           Zustand (booking draft, chat state)
```

### packages/chatbot

```
src/
  main.tsx                          reads data-hospital-key, mounts into a shadow root
  Widget.tsx                        floating bubble
  components/
  hooks/                            useChat, useWidgetState
  api/chatClient.ts
  styles.css                        Tailwind, injected into the shadow root
vite.config.ts                      library mode, single IIFE bundle
demo/index.html                     sample hospital website with the script tag
```

## Build Order

1. Monorepo scaffold, NestJS API, Postgres in Docker, Prisma schema with RLS migration, seed (owner, two hospitals, specialties, doctors)
2. Tenant context and cross-tenant isolation tests
3. `SlotService` with unit tests (weekly hours, overrides, bookings, timezone and DST, minimum notice)
4. Booking creation with a concurrent-booking test
5. Auth, hospital registration, billing (Stripe test mode and webhook), plan limits
6. Hospital staff endpoints, then owner `platform` endpoints
7. Patient marketplace: browse, slots, manual booking
8. Chat endpoint (marketplace and embed modes), widget, embed demo page
9. Admin UI

Tests come first for tenant isolation, slot generation, booking creation, and chat.

## Verification

- Isolation: hospital A's admin cannot read or write hospital B's staff, bookings, or Q&A. Confirm with the non-owner database role that RLS blocks the query even when a service omits its filter.
- Slot and booking unit tests, including two concurrent bookings of the same slot (one succeeds, one gets 409).
- Role-based field filtering: admin and public responses return different columns.
- Billing: a Free signup is active immediately. A Pro signup stays pending until the Stripe test webhook. Adding a doctor over the Free limit is blocked.
- Chat: "I have stomach pain" in marketplace mode returns doctors from more than one hospital. In embed mode it returns only the key's hospital. Confirming creates a booking with `source = chat`.
- Embed: the sample page shows the bubble. A non-allowed origin is rejected. A Free hospital's key is rejected.
- Run the full demo script end to end before November 4.

## Demo Script (30 minutes, to re-balance)

1. Hospital registers on Medigrant (Free), then upgrades to Pro (3 min)
2. Hospital admin adds a doctor with a specialty and sets slots (3 min)
3. Hospital admin adds a Q&A entry and shows the bookings dashboard (2 min)
4. Medigrant owner view: all hospitals, plans, revenue (2 min)
5. Patient browses across hospitals and books manually (4 min)
6. Patient opens the chatbot, describes stomach pain, confirms a slot (6 min)
7. Embed script on a sample hospital website (3 min)
8. Architecture walkthrough: multi-tenancy with RLS, slot generation, key decisions (7 min)

## Deployment

Stack stays as designed (NestJS, Prisma, Postgres, React, Next.js). Hosting is AWS, with Cloudflare in front.

- **Compute**: Amazon EKS (Kubernetes). One Deployment each for `api`, `admin`, and `patient`. `chatbot` is a static bundle, not a service.
- **Ingress**: AWS Load Balancer Controller creates an ALB per ingress. Cloudflare sits in front for DNS, TLS, WAF, and caching.
- **Scaling**: HorizontalPodAutoscaler on the API and patient pods (CPU and request rate). Cluster Autoscaler or Karpenter for nodes.
- **Database**: Amazon RDS for PostgreSQL in private subnets, Multi-AZ for production. Migrations run as a Kubernetes Job using the master user. The `medigrant_app` role is created by the same Job, equivalent to `infra/local/postgres/init/01-app-role.sql`.
- **Images**: Amazon ECR, built by CI on push. Images are scanned on push.
- **Secrets**: AWS Secrets Manager, synced into pods with the Secrets Store CSI driver. Nothing in images or in the repo.
- **Identity for pods**: EKS Pod Identity or IRSA, least privilege per service.
- **Billing**: Stripe webhooks reach the API through the same ingress, with signature checks.
- **Infrastructure as code**: Terraform (not decided in plan, chosen here; change if you prefer CDK).
- **Observability**: CloudWatch Logs and Container Insights, plus the `/api/health` endpoint for probes.
- **Security baseline**: private subnets for EKS nodes and RDS, security groups limited to the ALB, encryption at rest (RDS, EBS, S3) and in transit, WAF rules on Cloudflare.

The interview presentation uses recordings of the flows that cannot be shown reliably live. The live deployment is the end-to-end demo.

The job description asks for Azure, Spring Boot, and MS SQL. This demo is deliberately AWS, NestJS, and Postgres. Be ready to explain that choice in the interview.

## Open Questions

- Doctor slot settings UI: Cal.com screenshot received. Its event settings are title, duration, location, calendar, and the booker's timezone. Slot interval and buffer are not in that screenshot, so they stay as designed
- Default slot length and interval for new doctors (suggest 30 minutes)

Decided since the last revision:
- Pro price is $34/month.
- Doctors have their own logins (staff role `doctor`), scoped to their own schedule and bookings.
- Hospital sign-up is in steps. The hospital and admin account are created after the admin step, and the plan is chosen on its own step. Free signs in straight away. Signing in before a plan is chosen opens the plan step.
- Patients can sign up, sign in, reset their password, see their bookings, cancel upcoming ones, and change their name, phone and password. A password change ends the other sessions.
- Password reset works for every account type. Tokens are stored as hashes, last one hour, and work once.
- Sign-in, password reset, patient sign-up and the availability checks are rate limited.
- Stripe is the payment provider.
- Slot times are computed in the hospital's timezone. The viewer's timezone only changes display, so every patient sees the same availability.
