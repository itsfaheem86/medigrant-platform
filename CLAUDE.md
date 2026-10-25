# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Source of truth

`plan.md` is the design document. Read it before making architectural decisions. It covers scope, roles, the data model, the slot logic, the chatbot flow, and the folder structure. If this file and `plan.md` disagree, `plan.md` wins and this file should be fixed.

## What this project is

Medigrant is a multi-hospital appointment booking platform. Hospitals self-register on a Free or Pro plan, manage their own doctors and staff, and accept bookings. Patients book across all hospitals through a web marketplace or an AI chatbot. The chatbot also ships as an embeddable script-tag widget that a hospital adds to its own site. It's built as a demo for a Legacy Health LLC technical interview (Nov 4, 2026), and it will be deployed live on AWS with Cloudflare in front.

## Tenancy rules

- The hospital is the tenant. Every tenant table has `hospital_id`. Isolation is enforced by Postgres row-level security (RLS) on top of service-level filters.
- Policies compare `hospital_id` to `app.hospital_id`, set per transaction. Policies are raw SQL in Prisma migrations.
- The app connects as a role without `BYPASSRLS` that does not own the tables. Migrations run under a separate privileged role.
- Services also filter by `hospitalId` explicitly. Don't rely on RLS alone.
- Roles: `owner` (Medigrant, no hospital), `hospital_admin`, `manager`, `doctor`. Nurses are not part of the model.

## Architecture

Monorepo with pnpm workspaces. Packages:

- `packages/api`: NestJS, REST, Prisma, class-validator. Serves all frontends.
- `packages/admin`: React (Vite) portal for hospital staff and the Medigrant owner.
- `packages/patient`: Next.js (App Router) public marketplace.
- `packages/chatbot`: React widget built as a single IIFE bundle, mounted in a shadow DOM. The patient app imports its chat UI as a library.
- `packages/shared`: types generated from the API's OpenAPI spec.

Rules that span files:

- Role-based column filtering is done in the Prisma `select` inside services, not in controllers after fetching. Keep this when adding endpoints.
- Slots are computed at request time from working hours, date overrides, existing bookings, and each doctor's slot settings. They are not stored as rows. One shared `getOpenSlots` serves both the patient API and the chatbot.
- Double-booking is blocked by a unique constraint on `(doctor_id, start_time)`. Booking creation re-checks the slot inside a transaction and returns 409 if it was taken.
- Plan limits are enforced in services (for example, Free allows 2 doctors), not only in the UI.
- Patients have no accounts and there is no patient table. Patient details are captured at booking time only.

### Chatbot

- Claude is called only from the backend, so the API key never reaches a browser or the widget.
- Tools: `find_doctors`, `get_open_slots`, `create_booking`. In embed mode the hospital is taken from the key, never from the model.
- `create_booking` runs only after an explicit patient confirmation, and the server re-checks the slot at that point.
- The bot never gives medical advice. Emergencies get a "call emergency services" message. An unclear intent gets a clarifying question.

## Commands

Run from the repo root. Copy `packages/api/.env.example` to `packages/api/.env` first.

- Start Postgres: `pnpm db:up` (Docker Desktop must be running)
- Install: `pnpm install`
- Apply migrations: `pnpm --filter @medigrant/api prisma:deploy` (use `prisma:migrate` to create a new one)
- Seed demo data: `pnpm --filter @medigrant/api prisma:seed`. Resets tables. Demo password is `Demo-Pass-123`.
- Regenerate Prisma client: `pnpm --filter @medigrant/api prisma:generate`
- API dev server: `pnpm --filter @medigrant/api dev` (port 3001, prefix `/api`, Swagger at `/api/docs`)
- Build: `pnpm --filter @medigrant/api build`
- Test: `pnpm --filter @medigrant/api test`. Slot-math tests are pure. Isolation tests in `test/` need the database running and seeded first.

Health check: `GET /api/health` runs `SELECT 1` as the app role.

Two database URLs exist. `DATABASE_URL` is the superuser, for migrations and seeds only, and it bypasses RLS. `DATABASE_APP_URL` is `medigrant_app`, which the API uses and which RLS applies to.

## RLS rules

- A new tenant table needs `ENABLE ROW LEVEL SECURITY`, policies, and grants in a migration. A table without them is unprotected.
- Set `app.role` and `app.hospital_id` per transaction through `withTenant` (`src/tenant/with-tenant.ts`). Never query tenant tables outside it. The default role is `public`.
- Public slot lookups use `doctor_busy_intervals`. Login uses `staff_login_lookup`. Both are `SECURITY DEFINER`. Keep them narrow.
- `Booking` has a unique `(doctorId, startUtc)` that blocks a slot even after cancellation. This is a known gap; see the comment in `schema.prisma`.
