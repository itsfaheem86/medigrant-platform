# Deploy runbook

Nothing here has been applied to AWS yet. Work through the steps in order. Each step that changes AWS is a decision
for the person deploying.

## 1. Plan the infrastructure (read-only)

    cd deploy/terraform
    terraform init
    terraform plan -out=tfplan

Review the plan. Terraform state is local and git-ignored. Do not apply until the plan matches what you expect.

## 2. Apply the infrastructure

    terraform apply tfplan

Record these outputs for the next steps: `uploads_bucket`, `api_role_arn`, `notifications_role_arn`,
`notifications_queue_url`, `ecr_repositories`, `db_endpoint`, `app_secret_name`.

## 3. Create the databases (once)

The API uses `medigrant` (roles `medigrant_app` and the RDS master). The worker uses its own `medigrant_notifications`
database and role. Create the role with a password from Secrets Manager, and never write the password into a file.

## 4. Fill the secrets

Store in Secrets Manager (`app_secret_name`): `DATABASE_URL`, `DATABASE_APP_URL`, `APP_DB_PASSWORD`, `JWT_SECRET`,
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_PRICE_ID`, `ANTHROPIC_API_KEY`, `NOTIFICATIONS_DATABASE_URL`.
`deploy/k8s/secret.example.yaml` lists the keys.

## 5. Build and push the images

    docker build -f deploy/docker/api.Dockerfile --target api -t $ECR/medigrant-api:$TAG .
    docker build -f deploy/docker/api.Dockerfile --target migrate -t $ECR/medigrant-migrate:$TAG .
    docker build -f deploy/docker/notifications.Dockerfile --target notifications -t $ECR/medigrant-notifications:$TAG .
    docker build -f deploy/docker/notifications.Dockerfile --target migrate -t $ECR/medigrant-notifications-migrate:$TAG .
    docker build -f deploy/docker/web.Dockerfile --target admin --build-arg VITE_API_URL=https://$API/api -t $ECR/medigrant-admin:$TAG .
    docker build -f deploy/docker/web.Dockerfile --target patient --build-arg NEXT_PUBLIC_API_URL=https://$API/api -t $ECR/medigrant-patient:$TAG .

The images must not contain `.env` files. `.dockerignore` excludes them, and you can confirm with
`docker run --rm --entrypoint sh <image> -c 'find /app -name ".env*"'`.

## 6. Migrate, then deploy

    kubectl apply -f deploy/k8s/base.yaml              # set REGISTRY, TAG, ROLE_ARN, SQS_QUEUE_URL first
    kubectl -n medigrant apply -f deploy/k8s/notifications.yaml   # migrate job, then the worker
    kubectl -n medigrant wait --for=condition=complete job/medigrant-notifications-migrate --timeout=5m

The API's migrate job in `base.yaml` runs before the API rolls out.

## 7. Check

- `GET https://<api>/api/health` returns `{"status":"ok"}`.
- A password reset sends an email, and the `EmailOutbox` row goes to `sent`.
- The `Notification` table in `medigrant_notifications` shows the same id as `sent`.

## Open decisions before step 2

- AWS account and region. The org policy allows Sydney for most services. SES is verified in Singapore.
- Domains for the API, the patient site, and the admin portal. `base.yaml` still has `example.com` placeholders.
- SES production access. Until it is granted, SES only sends to verified addresses.
- Stripe keys: test or live.
- Ingress controller and kubectl installation on the machine that will deploy.
- Commit. The working tree has many uncommitted changes, and the images are built from the working tree.
