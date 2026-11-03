# Deploy runbook

Nothing here has been applied to AWS yet. Work through the steps in order. Each step that changes AWS is a decision
for the person deploying.

## 1. Plan the infrastructure (read-only)

    cd infra/production/terraform
    terraform init
    terraform plan -out=tfplan

Review the plan. Terraform state is local and git-ignored. Do not apply until the plan matches what you expect.

## 2. Apply the infrastructure

    terraform apply tfplan

Record these outputs for the next steps: `uploads_bucket`, `api_role_arn`, `notifications_role_arn`,
`notifications_queue_url`, `ecr_repositories`, `db_endpoints` (one RDS endpoint per service: core, payments, notifications), `app_secret_name`.

## 3. Create the databases (once)

The payments service has its own database as well: `medigrant_payments`, with its own role. Its Flyway migrations run when the service starts.

The API uses `medigrant` (roles `medigrant_app` and the RDS master). The worker uses its own `medigrant_notifications`
database and role. Create the role with a password from Secrets Manager, and never write the password into a file.

## 4. Fill the secrets

Store in Secrets Manager (`app_secret_name`): `DATABASE_URL`, `DATABASE_APP_URL`, `APP_DB_PASSWORD`, `JWT_SECRET`,
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_PRICE_ID`, `ANTHROPIC_API_KEY`, `NOTIFICATIONS_DATABASE_URL`.
`infra/production/k8s/secret.example.yaml` lists the keys.

## 5. Build and push the images

    docker build -f infra/production/docker/api.Dockerfile --target api -t $ECR/medigrant-api:$TAG .
    docker build -f infra/production/docker/api.Dockerfile --target migrate -t $ECR/medigrant-migrate:$TAG .
    docker build -f infra/production/docker/notifications.Dockerfile --target notifications -t $ECR/medigrant-notifications:$TAG .
    docker build -f infra/production/docker/notifications.Dockerfile --target migrate -t $ECR/medigrant-notifications-migrate:$TAG .
    docker build -f infra/production/docker/web.Dockerfile --target admin --build-arg VITE_API_URL=https://$API/api -t $ECR/medigrant-admin:$TAG .
    docker build -f infra/production/docker/web.Dockerfile --target patient --build-arg NEXT_PUBLIC_API_URL=https://$API/api -t $ECR/medigrant-patient:$TAG .

The images must not contain `.env` files. `.dockerignore` excludes them, and you can confirm with
`docker run --rm --entrypoint sh <image> -c 'find /app -name ".env*"'`.

## 6. Migrate, then deploy

    kubectl apply -f infra/production/k8s/base.yaml              # set REGISTRY, TAG, ROLE_ARN, SQS_QUEUE_URL first
    kubectl -n medigrant apply -f infra/production/k8s/notifications.yaml   # migrate job, then the worker
    kubectl -n medigrant wait --for=condition=complete job/medigrant-notifications-migrate --timeout=5m

The API's migrate job in `base.yaml` runs before the API rolls out.

## 7. Check

- `GET https://<api>/api/health` returns `{"status":"ok"}`.
- A password reset sends an email, and the `EmailOutbox` row goes to `sent`.
- The `Notification` table in `medigrant_notifications` shows the same id as `sent`.

## Payments split: order of steps

1. Copy the billing records out of the API database, before any migration drops its payment table. Run the backfill
   script first (below). In the dev database this has already been done.
2. Run the migrations for both services. The API migration drops its payment table and the Stripe columns.
3. Make sure both services have the same JWT_SECRET, and both have ACCESS_QUEUE_URL.
4. Route /api/payments on the API host to the payments service. base.yaml does this. The admin app reads payments from there.
5. For local development, set VITE_PAYMENTS_URL=http://localhost:3003/api/payments for the admin app, and CORS_ORIGINS on the
   payments service (the admin origin).

## Copy existing billing records (once, before the first live Stripe event)

Hospitals that already have a subscription or payment in the API database must also be known to the payments service.
Otherwise their later Stripe events are ignored. Run this once, after the payments service's migrations have run, and
before the Stripe webhook is switched to the payments service. It is safe to run again.

    cd apps/services/core
    API_DATABASE_URL=<api database, owner or superuser>     PAYMENTS_DATABASE_URL=<payments database, medigrant_payments role>     node scripts/backfill-billing.js

## Stripe webhook endpoint

Stripe must now send webhooks to the payments service, through the API host:
`https://<api-host>/api/billing/webhook`. Update the endpoint in the Stripe dashboard before the first live payment, and
keep the signing secret in the payments service's secret. The old path on the API returns 404.

Events the endpoint must send: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.expired`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`,
`invoice.payment_failed`, `charge.refunded`, and `account.updated`.

## Patient payments (Stripe Connect)

Patients pay for bookings through each hospital's own Stripe account (Express), as destination charges with the
platform's fee taken by Stripe.

- Turn on Connect in the Stripe dashboard (test mode first). Account creation fails until it is on.
- `account.updated` for connected accounts only arrives on an endpoint that listens to connected accounts. Without it,
  the billing page still picks up a finished onboarding, because it asks Stripe each time it is opened.
- Platform fee per plan: `FEE_FREE_BPS`, `FEE_FREE_FIXED_CENTS`, `FEE_PRO_BPS`, `FEE_PRO_FIXED_CENTS` on the payments
  service. The defaults are 5% + 30 cents on Free and 2% + 30 cents on Pro.
- Fees on cash bookings are invoiced to each hospital monthly by the payments service (Stripe invoice, 14 days to pay).
  The owner can send them early from the Payments page.
- The patient site needs `NEXT_PUBLIC_PAYMENTS_URL` only when the payments service is not at `<api-host>/api/payments`.
  The chat widget takes `data-payments` for the same reason.

## Open decisions before step 2

- AWS account and region. The org policy allows Sydney for most services. SES is verified in Singapore.
- Domains for the API, the patient site, and the admin portal. `base.yaml` still has `example.com` placeholders.
- SES production access. Until it is granted, SES only sends to verified addresses.
- Stripe keys: test or live.
- Ingress controller and kubectl installation on the machine that will deploy.
- Commit. The working tree has many uncommitted changes, and the images are built from the working tree.
