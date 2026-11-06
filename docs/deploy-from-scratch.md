# Deploy from scratch: start to finish

How to deploy Medigrant to an AWS account that has none of its infrastructure, with the frontends on Cloudflare.
For the reasoning behind each part, see `docs/deployment-guide.md`.

Account `622946927887`, region `ap-southeast-2` (Sydney). Domain `itsfaheem.com`.
Commands are for PowerShell. Run them from the repository root unless a step says otherwise.

| Part | How it runs |
|---|---|
| Terraform, Helm, secrets, DNS, certificate (parts 1 to 6) | By hand, once. They set up what the pipeline needs |
| Backend releases (part 7) | CodePipeline, on a `backend-v*` tag |
| Frontend releases (part 9) | GitHub Actions, on `admin-v*`, `patient-v*` and `chat-v*` tags |

---

## 1. Sign in

Sign-in lasts about an hour. Repeat this whole block whenever a command reports expired or missing credentials, and
always just before a long `terraform apply`.

```powershell
aws login --region ap-southeast-2
aws sts get-caller-identity          # Account must be 622946927887
aws configure export-credentials --format powershell | Invoke-Expression
$env:AWS_REGION = "ap-southeast-2"
```

The third line is needed because Terraform cannot read the `aws login` session directly. The keys stay in that terminal
window only, so stay in the same window.

Install Helm if `helm version` fails, then open a new terminal and sign in again:

```powershell
winget install Helm.Helm
```

## 2. Check what the account still has

```powershell
aws iam list-users --query "Users[].UserName"
aws acm list-certificates --region ap-southeast-2 --query "CertificateSummaryList[].[DomainName,Status,CertificateArn]" --output table
aws sesv2 list-email-identities --region ap-southeast-1 --query "EmailIdentities[].[IdentityName,VerificationStatus]" --output table
aws sesv2 get-account --region ap-southeast-1 --query ProductionAccessEnabled
```

- **`medigrant-dev` user listed:** Terraform will fail with `EntityAlreadyExists`, because it creates that user.
  Bring it under Terraform after the `terraform init` in part 4:
  `terraform import aws_iam_user.dev_s3 medigrant-dev`
- **Certificate for `medigrant-api.itsfaheem.com` listed as `ISSUED`:** keep its ARN and skip the request in part 5.
- **`itsfaheem.com` not verified in SES:** email will not send until it is. The rest of the deploy still works.
- **`ProductionAccessEnabled` is false:** email only reaches verified addresses.

## 3. Create the Terraform state bucket

```powershell
cd infra\production\terraform\bootstrap
terraform init
terraform plan -out=tfplan
```

Expect `Plan: 5 to add, 0 to change, 0 to destroy`: the bucket, its versioning, encryption, public-access block and
policy. If it matches:

```powershell
terraform apply tfplan
```

Keep the `terraform.tfstate` this creates in the folder. It is git-ignored. Do not commit `bootstrap\tfplan`.

## 4. Create the infrastructure

Sign in again first (part 1). This apply takes about 20 to 30 minutes, and EKS and RDS take most of it.

```powershell
cd ..
terraform init
terraform validate
terraform plan -out=tfplan
```

Read the plan. Expect about 117 resources to add and **0 to destroy**. It creates the VPC, EKS cluster, three RDS
instances, SQS queues, ECR repositories, IAM roles, the uploads bucket with CloudFront, the GitHub connection,
CodeBuild and CodePipeline. It costs about $300 a month from this point on.

**Exported keys last only about 15 minutes, and this apply takes longer.** Give Terraform a profile that fetches new
keys as they expire. Add this to `~/.aws/config` once:

```ini
[profile medigrant-tf]
credential_process = aws configure export-credentials --profile default --format process
region = ap-southeast-2
```

Then, in the terminal that runs the apply:

```powershell
aws login --region ap-southeast-2
Remove-Item Env:AWS_ACCESS_KEY_ID, Env:AWS_SECRET_ACCESS_KEY, Env:AWS_SESSION_TOKEN -ErrorAction SilentlyContinue
$env:AWS_PROFILE = "medigrant-tf"
aws sts get-caller-identity
terraform apply tfplan
```

If the apply still stops with `ExpiredTokenException`, run `aws login` again, then `terraform plan -out=tfplan` and
`terraform apply tfplan`. It carries on from where it stopped.

Print the values the later parts need:

```powershell
terraform output public_base_url
terraform output db_endpoints
```

CodePipeline may show a failed first run, because the GitHub connection is not approved yet. Ignore it.

**Approve the GitHub connection.** In the AWS console, go to Developer Tools, Settings, Connections, and open
`medigrant-github`. Choose **Update pending connection** and authorize GitHub for `itsfaheem86/medigrant-platform`.
It should show `Available`.

## 5. Certificate and repository settings

**Certificate.** Skip the request if part 2 found an issued one.

```powershell
aws acm request-certificate --region ap-southeast-2 --domain-name medigrant-api.itsfaheem.com --validation-method DNS
aws acm describe-certificate --region ap-southeast-2 --certificate-arn <ARN> --query "Certificate.DomainValidationOptions[0].ResourceRecord"
```

Add the printed CNAME in Cloudflare (DNS for `itsfaheem.com`) as **DNS only**, then wait until the status is `ISSUED`:

```powershell
aws acm describe-certificate --region ap-southeast-2 --certificate-arn <ARN> --query "Certificate.Status"
```

**Two values in the repository belong to the old deployment.** The pipeline deploys what is on GitHub, so change them:

| File | Setting | New value |
|---|---|---|
| `infra/production/k8s/services/ingress.yaml` | `alb.ingress.kubernetes.io/certificate-arn` | the certificate ARN |
| `infra/production/k8s/base/config.yaml` | `S3_PUBLIC_BASE_URL` | `terraform output public_base_url` |

Commit them and get them onto `dev` on GitHub.

## 6. Prepare the cluster

These are one-time steps, and the pipeline does none of them.

```powershell
cd <repository root>
aws eks update-kubeconfig --region ap-southeast-2 --name medigrant
kubectl get nodes                    # two nodes, Ready
```

**Load balancer controller.** The ingress needs it in order to create the load balancer.

```powershell
helm repo add eks https://aws.github.io/eks-charts
helm repo update eks
$vpc = aws ec2 describe-vpcs --filters Name=tag:Name,Values=medigrant-vpc --query "Vpcs[0].VpcId" --output text
helm upgrade --install aws-load-balancer-controller eks/aws-load-balancer-controller -n kube-system `
  --set clusterName=medigrant --set serviceAccount.create=true `
  --set serviceAccount.name=aws-load-balancer-controller `
  --set region=ap-southeast-2 --set vpcId=$vpc
kubectl -n kube-system rollout status deploy/aws-load-balancer-controller
```

**Namespace and RDS certificate bundle.** Without the bundle, connections fail with
`self-signed certificate in certificate chain`.

```powershell
kubectl apply -f infra\production\k8s\base\namespace.yaml
curl.exe -sSL -o rds-ca.pem https://truststore.pki.rds.amazonaws.com/ap-southeast-2/ap-southeast-2-bundle.pem
kubectl -n medigrant create configmap rds-ca --from-file=global-bundle.pem=rds-ca.pem
Remove-Item rds-ca.pem
```

**Application secret.** The manifests read 14 keys from the Kubernetes secret `medigrant-secrets`. A missing key stops
that pod from starting. This block reads the generated database passwords from AWS and prompts for the rest, so no
value lands in a file. Do not paste your keys into a script you save.

`SES_ACCESS_KEY_ID` and `SES_SECRET_ACCESS_KEY` are an IAM access key allowed to send through SES in `ap-southeast-1`.
If you have no key to reuse, create one before this step.

```powershell
cd infra\production\terraform
$db   = terraform output -json db_endpoints | ConvertFrom-Json
$arns = terraform output -json db_master_secret_arns | ConvertFrom-Json
cd ..\..\..

function Get-DbPassword($arn) {
  (aws secretsmanager get-secret-value --secret-id $arn --query SecretString --output text | ConvertFrom-Json).password
}
function New-RandomHex {
  $b = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  ($b | ForEach-Object { $_.ToString('x2') }) -join ''
}
$ssl = 'sslmode=verify-full&sslrootcert=/etc/ssl/rds/global-bundle.pem'

$coreRaw  = Get-DbPassword $arns.core
$payRaw   = Get-DbPassword $arns.payments
$notifRaw = Get-DbPassword $arns.notifications
$core     = [uri]::EscapeDataString($coreRaw)
$notif    = [uri]::EscapeDataString($notifRaw)
$appPw    = New-RandomHex
$jwt      = New-RandomHex

$anthropic = Read-Host 'ANTHROPIC_API_KEY'
$stripeKey = Read-Host 'STRIPE_SECRET_KEY (test mode is fine)'
$stripeWh  = Read-Host 'STRIPE_WEBHOOK_SECRET (part 10; type placeholder for now)'
$stripePro = Read-Host 'STRIPE_PRO_PRICE_ID'
$sesId     = Read-Host 'SES_ACCESS_KEY_ID'
$sesKey    = Read-Host 'SES_SECRET_ACCESS_KEY'

kubectl -n medigrant create secret generic medigrant-secrets `
  --from-literal=DATABASE_URL="postgresql://medigrant_admin:$core@$($db.core):5432/medigrant?$ssl" `
  --from-literal=DATABASE_APP_URL="postgresql://medigrant_app:$appPw@$($db.core):5432/medigrant?$ssl" `
  --from-literal=APP_DB_PASSWORD="$appPw" `
  --from-literal=JWT_SECRET="$jwt" `
  --from-literal=ANTHROPIC_API_KEY="$anthropic" `
  --from-literal=PAYMENTS_DB_URL="jdbc:postgresql://$($db.payments):5432/medigrant_payments?sslmode=require" `
  --from-literal=PAYMENTS_DB_USER="medigrant_payments" `
  --from-literal=PAYMENTS_DB_PASSWORD="$payRaw" `
  --from-literal=NOTIFICATIONS_DATABASE_URL="postgresql://medigrant_notifications:$notif@$($db.notifications):5432/medigrant_notifications?$ssl" `
  --from-literal=STRIPE_SECRET_KEY="$stripeKey" `
  --from-literal=STRIPE_WEBHOOK_SECRET="$stripeWh" `
  --from-literal=STRIPE_PRO_PRICE_ID="$stripePro" `
  --from-literal=SES_ACCESS_KEY_ID="$sesId" `
  --from-literal=SES_SECRET_ACCESS_KEY="$sesKey"
```

Check it without printing values. It should show 14:

```powershell
(kubectl -n medigrant get secret medigrant-secrets -o json | ConvertFrom-Json).data.PSObject.Properties.Name.Count
```

## 7. Release the backend

From here the pipeline does the work. Tag the commit from part 5:

```powershell
git checkout dev
git pull
git tag backend-v1.0.5
git push origin backend-v1.0.5
```

Watch `medigrant-backend` in the CodePipeline console. The build pushes five images to ECR, runs both migrations,
applies the services and ingress, waits for the rollouts, and then polls the public health URL for five minutes.

**On a first deploy, the health check needs part 8 done while the build is running.** The load balancer only exists
once the build reaches the ingress, so keep part 8 ready.

## 8. Point the API hostname at the load balancer

As soon as the address appears:

```powershell
kubectl -n medigrant get ingress medigrant -w
```

In Cloudflare, add or update `CNAME medigrant-api` to that address, as **DNS only**. An older record may still point at
the deleted load balancer, so check it.

If the build fails only at the final health check, the services are already running. Check
`https://medigrant-api.itsfaheem.com/api/health` by hand. Do not press Retry on the same commit: the image tag is the
commit ID and ECR tags are immutable, so a rebuild will probably fail at `docker push`.

## 9. Release the frontends

The API address is baked into each build and has not changed, so the frontends on Cloudflare keep working once the API
is back. Tag them to ship the latest code:

```powershell
npx wrangler pages project list      # expect medigrant-admin and medigrant-chat
git tag admin-v0.1.9;   git push origin admin-v0.1.9
git tag patient-v0.1.1; git push origin patient-v0.1.1
git tag chat-v0.1.1;    git push origin chat-v0.1.1
gh run list --limit 5
```

The repository needs the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (`gh secret list`).

## 10. Stripe (card payments)

Cash bookings work without this.

1. In the Stripe dashboard, under Developers, Webhooks, make sure there is an endpoint for
   `https://medigrant-api.itsfaheem.com/api/billing/webhook` with these events: `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded`, `account.updated`.
2. Put its signing secret in the Kubernetes secret, then restart payments:

   ```powershell
   $wh = Read-Host 'Signing secret'
   $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($wh))
   '{"data":{"STRIPE_WEBHOOK_SECRET":"' + $b64 + '"}}' | Set-Content patch.json -Encoding ascii
   kubectl -n medigrant patch secret medigrant-secrets --patch-file patch.json
   Remove-Item patch.json
   kubectl -n medigrant rollout restart deploy/payments
   ```
3. Each hospital connects Stripe in the admin portal: Billing, Patient payments, Connect Stripe.

## 11. Verify and recreate the data

```powershell
curl.exe https://medigrant-api.itsfaheem.com/api/health              # {"status":"ok"}
curl.exe https://medigrant-api.itsfaheem.com/api/patient/doctors
curl.exe -s -o NUL -w "%{http_code}`n" https://medigrant-patient.itsfaheem.com/doctors
curl.exe -s -o NUL -w "%{http_code}`n" https://medigrant-admin.itsfaheem.com/login
kubectl -n medigrant get pods
```

The databases are new and empty, so the doctors list starts empty, and old logins and hospitals are gone. Migrations
add only the plans and the specialty catalog. Create hospitals through the sign-up flow (`docs/deployment-guide.md`,
step 12), then run `docs/demo-runbook.md`.

## Known gaps

- **RDS rotates its master passwords, by default every 7 days.** Core migrations, payments and notifications all use
  the master users, so their stored passwords can go stale. Check this before relying on the stack for longer than a
  week. If they do, rebuild those secret values from Secrets Manager and restart the pods.
- Dead-letter queues have no alarm.
- The notifications worker has no liveness probe and no spread rule.
- One NAT gateway and single-AZ databases are a cost choice, not high availability.
- The notifications worker uses a static SES key, not its IAM role.
- `docs/deployment-guide.md` lists 12 secret keys and `infra/production/RUNBOOK.md` says Secrets Manager. The manifests
  read the 14 keys in part 6 from the Kubernetes secret.
