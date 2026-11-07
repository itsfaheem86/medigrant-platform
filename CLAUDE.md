# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Source of truth

`docs/plan.md` is the design document, and it is imported below so every session starts with it loaded. Its rules are binding for all work, not only architectural decisions, including libraries and patterns such as React Hook Form with Zod for forms. It covers scope, roles, the data model, the slot logic, the chatbot flow, and the folder structure. If this file and `docs/plan.md` disagree, `docs/plan.md` wins and this file should be fixed.

@docs/plan.md

## What this project is

Medigrant is a multi-hospital appointment booking platform. Hospitals self-register on a Free or Pro plan, manage their own doctors and staff, and accept bookings. Patients book across all hospitals through a web marketplace or an AI chatbot. The chatbot also ships as an embeddable script-tag widget that a hospital adds to its own site. It's built as a demo for a Legacy Health LLC technical interview (Nov 4, 2026), and it is meant to run live on AWS (EKS, RDS) with Cloudflare in front.

## Tenancy rules

- The hospital is the tenant. Every tenant table has `hospitalId`. Isolation is enforced by Postgres row-level security (RLS) on top of service-level filters.
- Policies compare `hospitalId` to `app.hospital_id`, set per transaction. Policies are raw SQL in Prisma migrations.
- The app connects as `medigrant_app`, a role without `BYPASSRLS` that owns no tables. Migrations run as a separate privileged role.
- Services also filter by `hospitalId` explicitly. Don't rely on RLS alone.
- Roles: `owner` (Medigrant, no hospital), `hospital_admin`, `manager`, `doctor`, `front_desk`. Nurses are not part of the model.
- Doctors log in. A doctor may edit only their own schedule and see only their own bookings.
- Front desk officers see the whole hospital's bookings and Q&A, can change booking status and see the dashboard. They cannot edit schedules, manage staff, or see billing.

## Architecture

pnpm workspace. Root `package.json` has scripts only. Install each package's dependencies inside that package (or with `pnpm --filter`), never at the root.

- `apps/services/core`: NestJS 12, REST under `/api`, Prisma 7, class-validator, Anthropic SDK. Holds no Stripe key.
- `apps/services/payments`: Spring Boot 4 (Java 21), REST under `/api`. Owns Stripe: checkout, the webhook, the billing portal, subscriptions and payments. Its own database (`medigrant_payments`). Holds the Stripe key.
- `apps/services/notifications`: worker, no HTTP. Reads the SQS notification queue, sends email through SES, and records each email in its own database (`medigrant_notifications`, separate from the API's). Failed sends stay on the queue and move to the dead-letter queue after 5 tries.
- `apps/client/admin`: React + Vite portal. Hospital staff views and the owner's platform view. Redux Toolkit with RTK Query. Routes are gated by role in `src/App.tsx`, and the API enforces the same rules.
- `apps/client/patient`: Next.js 16 (App Router) marketplace. Server components fetch from the API. Imports `ChatPanel` from `@medigrant/chatbot/panel`.
- `packages/chatbot`: React widget. Builds to one IIFE script (`dist/medigrant-chat.js`). Renders in a shadow DOM, with Tailwind compiled into it. `src/main.tsx` is the entry, and `src/Widget.tsx` is the component. Do not create a lowercase `widget.tsx`: Windows treats it as the same file.
- `packages/shared`: not created yet. Planned for types generated from the OpenAPI spec.
- `infra/production/`: Dockerfiles (`docker/`), Kubernetes manifests (`k8s/`), and Terraform (`terraform/`).
- `infra/local/`: local development only. `docker-compose.yml` (Postgres and ElasticMQ), the Postgres init scripts, and the ElasticMQ queues. The compose project name is pinned to `intreview` so the data volume survives the move.

Rules that span files:

- Role-based column filtering is done in the Prisma `select` inside services, not in controllers after fetching.
- Slots are computed at request time from working hours, date overrides, existing bookings, and each doctor's slot settings. They are not stored as rows. `SlotsService.getOpenSlots` serves the patient API, the chatbot, and the booking check.
- Slot math runs in the hospital's timezone. The viewer's timezone only changes display. Constants live in `src/slots/slots.constants.ts`.
- Double-booking: one active booking per `(doctorId, startUtc)`, enforced by a partial unique index (`WHERE status <> 'cancelled'`). The booking check is `SlotsService`. The index is the final guard.
- Plan limits are enforced in the same transaction as the insert, using `assertCanAddDoctor` in `src/billing/plan-limits.ts`, which locks the hospital row.
- Patients can have accounts. The `Patient` table is not a tenant table: it has RLS, and only the owner context reads it. Patient API routes always filter by the signed-in patient's id. A guest booking has no `patientId`.
- Patient sessions use their own `patient_token` cookie, with a `purpose: 'patient'` claim. `PatientAuthGuard` rejects staff tokens.

### Accounts and sign-in

- Staff sign-in: `POST /auth/login`, cookie `access_token`. The guard reloads the staff row and hospital on every request. It rejects a deactivated person, a hospital that is not `active` (except for owners), and any session issued before `passwordChangedAt`.
- Hospital sign-up is two steps. `POST /auth/register-hospital` creates the pending hospital and admin, and returns a setup token. `POST /auth/register-hospital/plan` activates Free (and sets the session cookie) or returns a Stripe checkout link for Pro. Sign-in for an admin whose hospital has no plan returns `409` with `code: PLAN_REQUIRED` and a setup token, and the admin UI resumes at the plan step.
- Password reset (staff and patients): `POST .../password/forgot` always answers the same way. The token is random, stored only as a SHA-256 hash, valid for one hour, and works once. Emails go through an outbox. `MailerService` writes the email into `EmailOutbox` inside the same transaction as the change that caused it (booking, reset token, webhook status). `EmailRelay` in the API publishes pending rows to the SQS notification queue after the commit, with backoff on failure. Outbox rows are owner-only under RLS, and the reset link is cleared once sent. Without `SQS_QUEUE_URL` rows wait in the outbox.
- Availability checks: `GET /auth/hospital-slug-available` (hospital profile link) and `GET /admin/doctors/slug-available` (doctor profile link).

### Chatbot

- Claude is called only from the backend. The API key never reaches a browser or the widget.
- The model has three tools: `find_doctors`, `get_open_slots`, and `propose_booking`. Each tool checks that the doctor is in scope. In embed mode the hospital comes from the key, never from the model.
- `propose_booking` only shows the patient a slot. The booking happens only when the patient presses Confirm, which calls `POST /api/chat/confirm`. That endpoint is the only place a chat booking is created.
- Chat is stateless. The client sends the recent turns each time.
- The bot never gives medical advice. Emergencies get a "call emergency services" message. An unclear intent gets a clarifying question.
- Embed mode needs a valid key, an active hospital on a plan with `chatbotEmbed`, and an `Origin` header on the hospital's allowed list. Checked by `hospital_embed_scope` in SQL.

### Doctor photos

- Photos go to S3 with a presigned POST. The browser uploads directly, and the API never receives the file. Flow: `POST /admin/doctors/:id/photo/presign` returns the policy, the browser posts to S3, then `POST /admin/doctors/:id/photo/confirm` checks the object and stores its key in `Doctor.photoKey`.
- The policy caps size at 2 MB and fixes the content type. Keys are generated server-side under `doctors/<doctorId>/`.
- Public URLs are built from `S3_PUBLIC_BASE_URL`. In production that is a CloudFront domain in front of a private bucket.
- Env: `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL`, and `S3_ENDPOINT` for S3-compatible local storage. Photo endpoints return 503 until these are set.

### Billing

- Payments live in the payments service only: Stripe, invoices, the card on file, renewal and cancellation, and the owner's payment and revenue views. Core holds no payment data.
- Core keeps a plan copy (plan code, status, activation) because its own checks need it: plan limits, sign-in (the plan step), and the chatbot's embed permission. It is updated from the billing queue, and each row carries the payments version (syncedVersion).
- The admin app calls the payments service directly, under /api/payments, through the same host. Reads and writes both go there. The admin's session cookie is checked by the payments service itself, against the same JWT secret. Core's plan page is still /api/admin/billing.
- The payments service refuses a session that was issued before the person's access was removed, or whose hospital is not active. Core publishes those changes to the access queue, in the same transaction as the change (AccessOutbox, relayed by AccessRelay).
- Stripe sends webhooks to POST /api/billing/webhook on the payments service. It checks the Stripe signature over the raw body. The state changes live in BillingEventProcessor.
- Sign-up for Pro: the admin app takes the setup token from the sign-up step and asks the payments service for the checkout link (POST /api/payments/signup/checkout).
- Each payments change is written to an outbox in the same transaction, and published to the billing queue (plan copy) or the notifications queue (email) after the commit.

### Patient payments

- A doctor has a consultation fee (`Doctor.feeCents`, in `Hospital.currency`). Zero means free, and nothing below applies.
- Booking with a fee: the patient chooses card or cash (cash is the default, and the only option for front desk bookings). The price is copied onto the booking (`priceCents`, `currency`, `paymentMethod`, `paymentStatus`).
- Card: the booking is `pending_payment` and holds its slot for 30 minutes (`holdExpiresAt`). Holds count as busy time and against the active-slot index. `BookingPaymentsService` releases unpaid holds every minute, five minutes after they end. The confirmation email goes out when the payment arrives.
- Core never calls Stripe. It signs a payment token (JWT, `purpose: 'booking-payment'`) with the amount, hospital and return links. The browser hands it to the payments service: `POST /api/payments/bookings/checkout` (no session, open to any origin) for the patient, `/api/payments/hospital/bookings/cash` and `/card-link` for staff.
- Card payments are Stripe Connect destination charges to the hospital's Express account, with `application_fee_amount` as the platform's cut. The cut depends on the hospital's plan (`FeeSchedule`, `payments.fees.*`).
- Stripe returns the patient with `session_id` in the link. The confirmation page sends it to `POST /api/payments/bookings/confirm`, which asks Stripe and records the payment at once, so the page does not wait for the webhook. Both paths run the same idempotent `checkoutCompleted`.
- Cash is recorded by staff in payments. The platform's fee on cash bookings is invoiced to the hospital monthly by `CashFeeInvoiceJob`.
- Payments tells core through the billing queue: `booking.paid`, `booking.refunded`, and `hospital.card_payments` (which turns the card option on). A payment that lands after its hold was released puts the booking back if the slot is free, and marks it `refund_due` if not.

## Commands

Run from the repo root unless noted. Copy `apps/services/core/.env.example` to `apps/services/core/.env` first.

- Start Postgres: `pnpm db:up` (Docker Desktop must be running)
- Apply migrations: `pnpm --filter @medigrant/api prisma:deploy` (`prisma:migrate` creates a new one, but see the Booking note under RLS rules)
- Seed demo data: `pnpm --filter @medigrant/api prisma:seed`. It resets the tables. The demo password for every seeded login is `Demo-Pass-123`.
- Regenerate the Prisma client: `pnpm --filter @medigrant/api prisma:generate`
- API: `pnpm --filter @medigrant/api dev` (port 3001, Swagger at `/api/docs`)
- API build and tests: `pnpm --filter @medigrant/api build`, `pnpm --filter @medigrant/api test`. The slot, origin, and tool-loop tests are pure. The isolation, booking race, and webhook tests need the database running and seeded.
- Chat widget: `pnpm --filter @medigrant/chatbot build` (type-checks, then writes `dist/medigrant-chat.js`)
- Admin portal: `pnpm --filter @medigrant/admin dev` (port 5173), `build` for production
- Patient site: `pnpm --filter @medigrant/patient dev` (port 4000), `build` for production

Health check: `GET /api/health` runs `SELECT 1` as the app role.

End-to-end checks (run after `prisma:seed` and with the API running):

- Start the stand-in model: `node apps/services/core/test/support/fake-anthropic.cjs` (port 4555). It is a script, not Claude.
- Notification queue (local): `docker compose -f infra/local/docker-compose.yml up -d elasticmq` (SQS API on port 9324). Start the worker with `pnpm --filter @medigrant/notifications dev`. Its database needs `prisma migrate deploy` run from `apps/services/notifications` first. It logs emails unless `EMAIL_TRANSPORT=ses` is set.
- Start the API with `ANTHROPIC_BASE_URL=http://localhost:4555 ANTHROPIC_API_KEY=anything`.
- Run: `E2E_API_URL=http://localhost:3001/api pnpm --filter @medigrant/api test -- e2e`
- Browser pass (manual): patient site on port 4000, admin portal on 5173, sample clinic page `packages/chatbot/demo/index.html` served on port 4100 (`python -m http.server 4100` from `packages/chatbot`, after `pnpm --filter @medigrant/chatbot build`).

Two database URLs exist. `DATABASE_URL` is the superuser, for migrations and seeds only, and it bypasses RLS. `DATABASE_APP_URL` is `medigrant_app`, which the API uses and which RLS applies to.

Container images (build from the repo root, `.dockerignore` excludes `node_modules`):

- API: `docker build -f infra/production/docker/api.Dockerfile --target api -t medigrant-api .` (`--target migrate` for the migration job)
- Frontends (admin, patient, chat widget) have no container images. They deploy to Cloudflare Pages and Workers from GitHub Actions (`.github/workflows/deploy-*.yml`).
- pnpm 11 needs `--legacy` on `pnpm deploy`. The Dockerfiles already pass it.

Deploy: CodePipeline applies `infra/production/k8s/` (base, then migrations, then services). Terraform is in `infra/production/terraform`. It has not been validated because Terraform is not installed on the build machine.

## RLS rules

- A new tenant table needs `ENABLE ROW LEVEL SECURITY`, policies, and grants in a migration. A table without them is unprotected.
- Set `app.role` and `app.hospital_id` per transaction through `withTenant` (`src/tenant/with-tenant.ts`). Never query tenant tables outside it. The default role is `public`.
- `SECURITY DEFINER` functions are the only narrow exceptions: `doctor_busy_intervals` (busy times, no patient data), `staff_login_lookup` (login by exact email), and `hospital_embed_scope` (embed key check). Keep them narrow.
- `Booking` has a partial unique index, not a `@@unique`. Prisma cannot express it, so `prisma migrate dev` may try to drop it. Use `prisma migrate deploy` and hand-written SQL for changes to `Booking`.
- Prisma created the original unique as an index, so drop it with `DROP INDEX`, not `DROP CONSTRAINT`.
- The migration `20261025000050_app_role` creates `medigrant_app` if it is missing, with no login. The migrate job sets its password from a secret.
- The full migration chain has been run on an empty database. All 11 tenant tables have RLS.

## Gotchas

- Git on Windows is case-insensitive. Two files that differ only in case cannot coexist in the working tree.
- Shell heredocs have failed in this environment. Write files with the file tools when a heredoc errors.
