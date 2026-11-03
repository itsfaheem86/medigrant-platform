# Medigrant demo runbook

Use this on the day. The script is about 30 minutes. Times are a guide.

## 1. Before the demo (15 minutes, the morning of)

- [ ] Sign in to AWS (`aws login`) and check the cluster: `kubectl -n medigrant get pods` (all `Running`, `1/1`).
- [ ] Check the API: `https://medigrant-api.itsfaheem.com/api/health` returns `{"status":"ok"}`.
- [ ] Check the sites: the patient site `https://medigrant-patient.itsfaheem.com/doctors`, the admin portal
      `https://medigrant-admin.itsfaheem.com/login`, and the clinic page with the chat widget (below) all load.
- [ ] Sign in to the admin portal and to the patient site once. A cold start can take a few seconds.
- [ ] If Stripe is part of the demo: Connect is finished for Riverside, and the webhook is set. Otherwise say
      card payment is in test mode and show "pay at the hospital" instead.
- [ ] Have a backup: the local stack starts with `scripts\dev-stack.ps1` (needs Docker Desktop). Use it if the
      cloud is down.
- [ ] Open these tabs: the patient site, the admin portal, the Stripe test dashboard, `docs/medigrant-architecture.html`
      (or the shared page), and the API docs at `https://medigrant-api.itsfaheem.com/api/docs` if it is enabled.

## 2. Addresses and logins

| What | Address |
|---|---|
| Patient site | `https://medigrant-patient.itsfaheem.com` |
| Admin portal | `https://medigrant-admin.itsfaheem.com` |
| API health | `https://medigrant-api.itsfaheem.com/api/health` |
| Chat widget script | `https://medigrant-chat.itsfaheem.com/medigrant-chat.js` |
| Architecture diagram | `docs/medigrant-architecture.html` in the repo, or the shared artifact link |

Demo accounts (password for all: `Demo-Pass-123`):

| Role | Email | Use it for |
|---|---|---|
| Hospital admin | `admin@riverside.test` | the admin portal, billing, staff, doctor fees |
| Front desk | `frontdesk@riverside.test` | taking cash, the bookings list |
| Doctor | `dr.lee@riverside.test` | a doctor's view (Dr. Daniel Lee, fee $40) |
| Doctor | `dr.ahmed@riverside.test` | a free doctor (Dr. Sara Ahmed) |

Change these passwords or delete the hospital after the demo. They are weak and reachable on the internet.

## 3. The demo script

### Part 1: What it is (3 minutes)
Say: a booking platform for many hospitals. Hospitals sign up and manage their own doctors. Patients book across all
of them, on the web or by chatting with an assistant. The assistant can also run on a hospital's own website.

Show the architecture diagram: the frontends on Cloudflare, the backend on AWS in its own network, the queues, and
one database per service.

### Part 2: A hospital signs up (4 minutes)
1. Open the admin portal sign-up, or describe it: hospital name, slug, timezone, admin account, then choose a plan.
   Free is active at once. Pro waits for payment.
2. Sign in as `admin@riverside.test`.
3. Staff & doctors → show the two doctors. Open Dr. Lee, show the working hours and the fee ($40).
4. Say: the Free plan allows two doctors. The limit is enforced in the same transaction as the insert, so two
   requests cannot both add a third doctor.

### Part 3: A patient books (6 minutes)
1. Open the patient site → Doctors → **Dr. Daniel Lee**. Show the fee on the profile.
2. Pick a day and a time. Times are shown in the patient's timezone, and the clinic's time is shown too.
3. Choose **Pay at the hospital**. Fill in the name and email, then **Book appointment**.
4. The confirmation page shows the booking. The receipt shows the payment: `$40.00, pay at the hospital`.
5. Say: the confirmation email is written to an outbox in the same transaction as the booking. A relay sends it to
   SQS, and the notifications worker sends it through SES.

### Part 4: The front desk takes the cash (3 minutes)
1. Sign in as `frontdesk@riverside.test` → Bookings. Find the booking.
2. Click **Cash** on its payment cell → confirm. The booking shows **Paid**.
3. Say: the payment is recorded once. A second attempt is refused.

### Part 5: The chat assistant (5 minutes)
1. Open the clinic page: `https://medigrant-chat.itsfaheem.com/medigrant-chat.js` is the script. For the demo, open
   the clinic demo page (`packages/chatbot/demo/index.html`, or the local stack at `http://localhost:4100/demo/`).
2. Ask: "I have a stomach ache, who can I see?" It finds doctors and proposes a time.
3. Confirm the booking in the card. Say: Claude only proposes a slot. The booking happens only when the patient presses
   Confirm. The hospital comes from the embed key, never from the model.

### Part 6: Card payment, if Stripe is ready (4 minutes)
1. Patient site → Dr. Lee → **Pay now by card** → **Book and pay $40.00**.
2. Stripe's test checkout: `4242 4242 4242 4242`, any future date, any CVC, any postcode.
3. The confirmation page shows **$40.00 paid by card** within a few seconds. Say: the slot is held for 30 minutes while
   the patient pays. The payment goes to the hospital's own Stripe account, and Medigrant keeps its fee.
4. Admin → Billing → Patient payments: the payment shows the platform fee ($2.30 on the Free plan: 5% + 30 cents).

If Stripe is not ready, skip this and say so plainly.

### Part 7: The owner's view (2 minutes)
1. Sign in as `owner@medigrant.test` → Payments → **Booking fees**: the fees per hospital, card and cash.
2. Say: cash fees are invoiced to the hospital monthly through Stripe.

### Part 8: How it is built (5 minutes)
Use the architecture diagram and `docs/deployment-guide.md`:
- one VPC, two zones, public and private subnets, one NAT gateway
- three databases, one per service, so a service's data is separate
- queues with dead-letter queues, and the outbox pattern
- Pod Identity for permissions, so there are no access keys
- the cost: about $300 a month with no traffic, and the budget alternatives in `docs/presentation-notes.md`

### Questions to expect
See `docs/presentation-notes.md`, section "Questions and answers".

## 4. If something breaks during the demo

| Symptom | What to do |
|---|---|
| Patient site shows an error on the doctors page | Refresh once. Check `https://medigrant-api.itsfaheem.com/api/health`. If it fails, switch to the local stack. |
| A booking fails with "slot not available" | Pick another time. The slots are real. |
| Stripe checkout does not open | Say card payments are in test mode, and show the cash option. |
| Login fails | The seeded password is `Demo-Pass-123`. Check the account email is spelled exactly. |
| Cloud is down | Start the local stack: `scripts\dev-stack.ps1` (Docker Desktop must be running), then use `http://localhost:4000` (patient), `http://localhost:5173` (admin), and `http://localhost:4100/demo/` (clinic page). |

## 5. After the demo

- [ ] Change or delete the demo passwords.
- [ ] Decide whether to keep the cluster running. About $300 a month. To stop it, follow section 7 of the deployment guide.
