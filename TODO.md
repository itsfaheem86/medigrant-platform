# Medigrant TODO

Status as of the last commit (`7af395a`). Nothing here is pushed.

## Verify in the browser

- [x] Admin doctor editor: slug field shows "Available" and "Already in use", and save is blocked while the slug is taken. ("Checking..." was not caught on screen; the check is fast.)
- [x] Admin doctor editor: a slug taken between checking and saving returns 409 with "That profile link is already in use. Try another." (checked via the API; the editor blocks the same case before save, so the UI toast for a race is not reproduced in the browser.)
- [x] Patient booking: a slot taken by someone else shows "That slot is not available" on the booking screen.
- [x] Chat booking end to end: proposal, details, Confirm shows "Booked with Dr. Sara Ahmed"; the booking is stored as `confirmed` with `source: chat` (checked via the admin bookings API, not the bookings page).
- [x] Booking confirmation page shows the full-screen "You are booked in" screen after a manual booking.

## Needs real services

- [ ] Doctor photo upload: S3 presigned POST round trip against a real bucket (or an S3-compatible endpoint).
- [ ] Stripe: Checkout and webhook against a Stripe test account.
- [ ] Claude: chat against a real `ANTHROPIC_API_KEY` (only the stand-in model has been used).
- [ ] Terraform: `terraform validate` once Terraform is installed.
- [ ] Kubernetes: apply `deploy/k8s/base.yaml` to a cluster and check the migrate job runs.

## Features not built

- [x] Hospital self-registration UI at `/register` in the admin portal (free and paid plan choice; Pro goes to Stripe Checkout).
- [x] Owner Q&A UI: marketplace Q&A table on the owner's Hospitals page.
- [x] Date override UI ("Date exceptions" card, for admins and doctors): close a day or set special hours.
- [x] Staff deactivation (replaces hard delete, which would break past bookings). Deactivated staff cannot sign in, and an open session stops working on its next request. A doctor's profile is hidden from patients. Blocked while the doctor has upcoming bookings.
- [x] `packages/shared` with roles, plan codes, statuses and the slug rule. Used by the admin portal; the API keeps its own copy of the slug rule.
- [ ] Doctor photos in the demo seed data: blocked until the S3 upload round trip is tested (see Needs real services).

## Decisions needed

- [ ] Pro plan price (currently a $29/month placeholder in the seed).
- [ ] Whether doctors should have their own logins for the chat and schedule (the build has doctor logins; `plan.md` lists this as open).
- [ ] Hosting: what runs live on AWS during the interview and what is recorded.

## Docs

- [ ] Update `plan.md` for the multi-hospital design and the doctor slug change.
- [ ] Add the slug rule and the confirmation page to `CLAUDE.md`.

## Housekeeping

- [ ] Restart the API with the stand-in model env vars before running the e2e suite (`ANTHROPIC_BASE_URL=http://localhost:4555`).
- [ ] Stop the background dev servers when done.
