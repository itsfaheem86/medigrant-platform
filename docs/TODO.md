# Medigrant TODO

Status after the password-reset and patient-account work. Nothing here is pushed.

## Verify in the browser

- [x] Admin doctor editor: slug field shows "Available" and "Already in use", and save is blocked while the slug is taken.
- [x] Admin doctor editor: a slug taken between checking and saving returns 409 (checked via the API).
- [x] Patient booking: a slot taken by someone else shows "That slot is not available".
- [x] Chat booking end to end: stored as `confirmed` with `source: chat`.
- [x] Booking confirmation page shows the full-screen confirmation after a manual booking.
- [ ] Hospital sign-up in the browser: steps, plan step, sign-in redirect to the plan step, and the forgot-password pages.
- [ ] Patient site: sign-up, sign-in, forgot and reset password, My bookings, cancel.

## Needs real services

- [ ] Email provider (SES or SMTP). Until then, reset links are written to the API log.
- [ ] Doctor photo upload: S3 presigned POST round trip against a real bucket (or an S3-compatible endpoint).
- [ ] Stripe: Checkout and webhook against a Stripe test account. Pro sign-up returns 503 until it is configured.
- [ ] Claude: chat against a real `ANTHROPIC_API_KEY` (only the stand-in model has been used).
- [ ] Terraform: `terraform validate` once Terraform is installed.
- [ ] Kubernetes: apply `infra/production/k8s/` to a cluster and check the migrate job runs.

## Features not built

- [x] Hospital self-registration in steps (admin portal `/register`): account created after the admin step, plan chosen on its own step. Free signs in straight away. Sign-in for a hospital with no plan opens the plan step.
- [x] Live profile-link check during hospital sign-up, and specific duplicate messages.
- [x] Password reset for every account type (admin portal and patient site), with one-time, hashed, one-hour tokens. A password change ends older sessions.
- [x] Patient accounts on the patient site: sign-up, sign-in, My bookings, cancel an upcoming appointment. Bookings made while signed in are saved to the account.
- [x] Owner Q&A UI on its own page (Marketplace Q&A).
- [x] Date exception UI for admins and doctors.
- [x] Staff deactivation (replaces hard delete). Blocked while the doctor has upcoming bookings.
- [x] `packages/shared` with roles, plan codes, statuses and the slug rule (used by the admin portal).
- [ ] Patient booking form fills in name, email and phone from the signed-in account.
- [ ] Patients change their own name, phone or password from the account page.
- [ ] Profile password change in the admin portal ends other sessions (only the reset flow does this today).
- [ ] Rate limiting on the sign-in, forgot-password and availability endpoints.
- [ ] Doctor photos in the demo seed data: blocked until the S3 upload round trip is tested.

## Known bugs

- [ ] Release the fix for the Pro upgrade webhook race. See `known-bugs.md`.

## Decisions needed

- [x] Pro plan price: $34/month (in the seed, the sign-up page and billing).
- [ ] Whether doctors should have their own logins for the chat and schedule (the build has doctor logins).
- [ ] Hosting: what runs live on AWS during the interview and what is recorded.
- [ ] Email provider to use for reset emails.

## Docs

- [x] `CLAUDE.md`: patient accounts, the sign-in and sign-up rules, password reset, and availability checks.
- [ ] Update `plan.md` for the multi-hospital design, the doctor slug change, patient accounts and password reset.

## Housekeeping

- [ ] Restart the API with the stand-in model env vars before running the e2e suite (`ANTHROPIC_BASE_URL=http://localhost:4555`).
- [ ] Stop the background dev servers when done.
- [ ] Clear the test hospitals, staff, patients and bookings from the local database before the demo.
