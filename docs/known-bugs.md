# Known bugs

## Pro upgrade can be overwritten by a Stripe webhook race

**Status:** fixed in code and tested on 2026-11-06, but not released yet. Until a `backend-v*` release ships it, a new Pro upgrade in production can still hit this. Riverside's record was repaired by hand on the same day.

**Service:** payments, `billing/BillingEventProcessor.java`

### What the user sees

A hospital pays for Pro and Stripe shows an active subscription, but the billing page still offers "Upgrade to Pro". The hospital stays on the Free plan's limits, and its chat widget gets a 403.

### Cause

Stripe sends `checkout.session.completed` and `invoice.paid` within the same second, and they can be handled at the same time. Each handler loads the whole subscription row, changes it in memory, and saves every column. Nothing locks the row, so the last save wins.

1. `invoice.paid` calls `findOrLink`. The subscription isn't linked yet, so it reads the hospital's row, which is still `free`.
2. `checkout.session.completed` sets the row to `pro` and commits (version 2).
3. `findOrLink` links the subscription and saves its stale copy (version 3), which puts `plan` back to `free` and clears `current_period_end`.
4. Both events are recorded as `applied`, and both plan messages reach core, so core also ends on Free.

No error is logged, and the event does not appear on the owner's webhook page, because both handlers succeeded.

### The occurrence on 2026-11-06

| Time (UTC) | Event | Row after it |
|---|---|---|
| 11:08:16 | `checkout.session.completed` | `pro`, version 2 |
| 11:08:16 | `invoice.paid` | `free`, version 3 |

### How to spot it

Stripe has an active subscription, but this query in the payments database returns its hospital:

```sql
SELECT hospital_id, version, updated_at
FROM subscriptions
WHERE plan = 'free' AND status = 'active' AND stripe_subscription_id IS NOT NULL;
```

`subscription_history` shows a `pro` row followed by a `free` row a moment later, with no `customer.subscription.deleted` event.

### Fix

Concurrent events are now handled one at a time for each hospital:

1. `SubscriptionStore` has locking reads, using `SELECT ... FOR UPDATE`.
2. `checkoutCompleted` and `findOrLink` use them. `subscriptionChanged` gets its row through `findOrLink`. Each runs inside a transaction, so the second handler waits for the first to commit, then reads the new values.
3. `findOrLink` saves nothing if the row was linked while it waited for the lock.

`checkoutAndInvoiceArrivingTogetherLeaveTheHospitalOnPro` in `BillingFlowsTest` runs both events at once, 40 times. It failed with `free:false` before the fix.

**Not covered:** staff cancel and resume in `BillingOperations`, and `SubscriptionExpiryJob`, still read a row, call Stripe, then save the whole row. A webhook landing in that gap could be overwritten. It is much less likely, because those paths do not run alongside the upgrade events.

### Repairing a hospital by hand

Resending the Stripe events does not help, because each event ID is already recorded and is skipped as a duplicate. The repair is one transaction in the payments database:

1. Update only the affected row, and only while it is linked to the live Stripe subscription and `plan = 'free'`. Set `plan = 'pro'`, `status = 'active'`, `stripe_customer_id`, `current_period_end` from Stripe, `cancel_at_period_end = false`, and `version = version + 1`.
2. Add a matching `subscription_history` row.
3. Add a `billing` row to `outbox` with type `subscription.updated`, carrying the new version. The relay publishes it, and core updates its plan copy.

Then check that the plan is `pro` in both services, and that the billing dead-letter queue is empty.

Riverside's repair used event ID `manual-repair-webhook-race` and updated by `manual:repair`, so it can be found in the history.
