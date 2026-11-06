# Infrastructure

This document describes the AWS infrastructure for Medigrant as it is defined in `infra/production/terraform/`, what must be
set up by hand, and what to watch out for. The step-by-step deploy is in [deployment-guide.md](deployment-guide.md) and
[../infra/production/RUNBOOK.md](../infra/production/RUNBOOK.md). This document explains the parts those steps refer to.

## 1. Overview

Medigrant runs on AWS in `ap-southeast-2` (Sydney). The frontends run on Cloudflare, outside AWS. The backend runs on
EKS, with managed databases, queues, storage and email around it.

```
Browser ──► Cloudflare (admin portal, patient site, chat widget, DNS)
   │
   ├──► ALB (HTTPS, from the ingress) ──► EKS cluster "medigrant"
   │                                        ├─ api              (NestJS, port 3001)
   │                                        ├─ payments         (Spring Boot, port 3003)
   │                                        └─ notifications    (SQS worker, no HTTP)
   │                                              │
   │                                              ├─► RDS PostgreSQL x3 (core, payments, notifications)
   │                                              ├─► SQS queues (notifications, billing, access) + DLQs
   │                                              ├─► SES (email, Singapore identity)
   │                                              ├─► S3 uploads bucket (private)
   │                                              └─► Bedrock (Titan embeddings for Q&A)
   │
   └──► CloudFront ──► S3 uploads bucket (public prefixes only: doctors/, hospitals/)

GitHub (tag backend-v*) ──► CodePipeline ──► CodeBuild ──► ECR images + EKS deploy
```

## Terms used in this document

| Term | Meaning |
|---|---|
| **Region** | A geographic area of AWS. Here it is `ap-southeast-2` (Sydney). A region contains several Availability Zones. |
| **Availability Zone (AZ)** | One or more separate data centers inside a region, with their own power and networking. A failure in one usually leaves the others running. The VPC uses the first two AZs of the region. |
| **VPC** | A private network in AWS. The cluster, databases and other resources sit inside it. |
| **Subnet** | A block of IP addresses inside the VPC, placed in one AZ. Private subnets have no direct route to the internet. Public subnets do. |
| **NAT gateway** | Lets resources in private subnets reach the internet (for example to pull images or call Stripe) without being reachable from it. Here there is one, in one AZ. |
| **Multi-AZ** | A database option that keeps a standby copy in another AZ and fails over automatically. Off here, to save cost. |
| **EKS** | Amazon's managed Kubernetes. AWS runs the control plane. The worker machines (nodes) are EC2 instances in a node group. |
| **Pod Identity** | How a Kubernetes pod gets an AWS IAM role, so no access keys are stored in the cluster. |
| **DLQ (dead-letter queue)** | Where an SQS message goes after it has failed too many times. Nothing removes messages from it automatically. |
| **ECR** | Amazon's Docker image registry. The backend images are stored here. |
| **OAC (Origin Access Control)** | Lets CloudFront read a private S3 bucket, so the bucket can stay private. |

## 2. Accounts, region and naming

| Item | Value |
|---|---|
| AWS region | `ap-southeast-2` (Sydney). Most services must stay here by organization policy. |
| SES region | `ap-southeast-1` (Singapore). The SES identity is verified there, outside the Sydney-only policy. |
| Cluster name | `medigrant` (variable `cluster_name`). Used as a prefix for most resources. |
| Kubernetes version | `1.33` (variable `cluster_version`). Keep it in standard support to avoid the extended-support fee. |
| Account ID | `622946927887` (also hardcoded in the Kubernetes manifests and the ECR image names). |
| Tags on every resource | `project = medigrant`, `managed_by = terraform` |

## 3. Terraform layout and state

| File | Creates |
|---|---|
| `main.tf` | Provider, VPC, EKS cluster and node group, RDS instances, database security group, ECR repositories, app secret |
| `iam.tf` | Service roles for api, notifications and payments, the dev IAM user, the load balancer controller role, Pod Identity bindings |
| `storage.tf` | Uploads S3 bucket: ownership, public access block, encryption, CORS |
| `cloudfront.tf` | CloudFront distribution in front of the uploads bucket, and the bucket policy that lets it read the public prefixes |
| `sqs.tf` | Three queues (notifications, billing, access), each with a dead-letter queue |
| `observability.tf` | CloudWatch Container Insights add-on, its roles, and four log groups |
| `codepipeline.tf` | GitHub connection, artifact bucket, CodeBuild project and role, CodePipeline and its role |
| `outputs.tf` | Values to copy into the Kubernetes manifests and the API config (see section 14) |
| `variables.tf` | Inputs, with defaults that must match the Kubernetes manifests (see section 15) |
| `backend.tf` | The S3 state backend |
| `lb-controller-policy.json` | AWS's published policy for the load balancer controller, loaded by `iam.tf` |
| `.terraform.lock.hcl` | Provider versions. Committed so everyone uses the same providers. |
| `bootstrap/main.tf` | The S3 bucket that holds the state. Separate stack, with its own local state. |
| `state/` | Local copies of the state from before the S3 move. Fallback only. Git-ignored. |

### State

State lives in the S3 bucket `medigrant-tfstate-622946927887` under the key `production/terraform.tfstate`. The
backend uses `use_lockfile = true`, so the state is locked during a run without a DynamoDB table.

The bucket is created by `bootstrap/`, which must be applied before the main stack can use its backend. It has versioning
(every earlier state can be restored), AES-256 encryption, public access blocked, a policy that refuses non-HTTPS
requests, and `prevent_destroy`. The state of `bootstrap/` stays local in `bootstrap/terraform.tfstate`, because the bucket
cannot store its own state. Keep that file safe.

Terraform 1.10 or newer is required (the S3 lock needs it). The main stack's `required_version` is `>= 1.10.0`.

### Apply order

1. `bootstrap/`: `terraform init`, then `terraform apply`. Creates the state bucket.
2. `infra/production/terraform/`: `terraform init -migrate-state` the first time (copies the local state into S3).
   After that, `terraform init`.
3. `terraform plan -out=tfplan`, review it, then `terraform apply tfplan`. Plan files contain sensitive values, so
   delete them after use.

## 4. Network (VPC)

Created by the community module `terraform-aws-modules/vpc/aws` (version `~> 5.13`).

| Subnet type | CIDR | Used for |
|---|---|---|
| Private (2, one per AZ) | `10.20.1.0/24`, `10.20.2.0/24` | EKS worker nodes, RDS |
| Public (2, one per AZ) | `10.20.101.0/24`, `10.20.102.0/24` | Load balancer, NAT gateway |

- The VPC is `10.20.0.0/16`, in the first two available AZs of the region.
- **One NAT gateway** serves both private subnets. If its AZ fails, nodes lose outbound access. This is a cost choice.
- DNS hostnames are enabled.
- Subnet tags let the load balancer controller pick subnets: `kubernetes.io/role/elb` on public,
  `kubernetes.io/role/internal-elb` on private.

## 5. Cluster (EKS)

Created by the community module `terraform-aws-modules/eks/aws` (version `~> 20.31`).

- **API endpoint:** public. Access is still limited by IAM, because `kubectl` needs a valid AWS login.
- **Cluster admin:** the account that runs Terraform is made a cluster admin (`enable_cluster_creator_admin_permissions`).
- **No OIDC provider.** `enable_irsa = false`. Services get AWS permissions through **EKS Pod Identity** instead
  (section 9), because the organization policy allows it.
- **Add-ons:** `coredns`, `kube-proxy`, `vpc-cni`, `eks-pod-identity-agent`, each at the newest version for the cluster.
- **Node group `default`:** `t3.medium`, desired 2, min 2, max 4.

The `kubeconfig_command` output gives the command to point `kubectl` at the cluster.

## 6. Databases (RDS PostgreSQL)

One RDS instance per service, so each service has its own server, database and role.

| Instance | Database | Role | Used by |
|---|---|---|---|
| `medigrant-core-db` | `medigrant` | `medigrant_admin` (master). The API uses `medigrant_app`, which row-level security applies to. | api, core migration job |
| `medigrant-payments-db` | `medigrant_payments` | `medigrant_payments` | payments |
| `medigrant-notifications-db` | `medigrant_notifications` | `medigrant_notifications` | notifications, notifications migration job |

All three use:

- PostgreSQL **16**, `db.t4g.micro`, 20 GB `gp3`, encrypted at rest.
- **Single AZ** (`multi_az = false`). Turn on for production.
- **Not publicly accessible.** Port 5432 is open only from the EKS node security group (`aws_security_group.db`).
- **Master password managed by RDS** in Secrets Manager (`manage_master_user_password`), so it is never in state.
  Read the secret ARNs from the `db_master_secret_arns` output.
- **Backups:** retention 1 day (the free tier allows at most one day). `skip_final_snapshot = true`, so destroying an
  instance loses its data.

The application's own role passwords (`medigrant_app`, the payments and notifications roles) are set by the migration
jobs or by hand, not by Terraform. See the deployment guide.

## 7. Container registry (ECR)

Five repositories, one per image the buildspec pushes:

- `medigrant-api`
- `medigrant-migrate`
- `medigrant-payments`
- `medigrant-notifications`
- `medigrant-notifications-migrate`

Tags are **immutable**, so a pushed tag can never be overwritten. Every push is scanned for known vulnerabilities. The
buildspec tags each image with the commit ID.

## 8. Secrets

- **`medigrant/app`** (Secrets Manager): an empty container for the application secrets (JWT, Stripe, Anthropic, the
  migration passwords). Terraform creates the container only, so the values are set outside Terraform and never appear in
  state. Set them with the AWS CLI or console (see the RUNBOOK, step 4).
- **RDS master passwords:** created and rotated by RDS, listed in the `db_master_secret_arns` output.
- **Kubernetes `medigrant-secrets`:** created by hand in the `medigrant` namespace (deployment guide). The manifests read
  it through `secretKeyRef`. Nothing in this folder syncs it from Secrets Manager (see section 17).

## 9. Permissions (IAM)

Each service has its own role. Pods get the role through **EKS Pod Identity**, using `aws_eks_pod_identity_association`.
The exception is the notifications worker, which still reads static SES keys from `medigrant-secrets` (section 17).

| Role | Bound to (namespace / service account) | Permissions |
|---|---|---|
| `medigrant-api` | `medigrant` / `medigrant-api` | S3 `PutObject`, `GetObject`, `DeleteObject`, `GetBucketLocation` on the uploads bucket. SQS send to the notifications and access queues. SQS receive, delete and attribute reads on the billing queue. Bedrock `InvokeModel` for Titan Text Embeddings V2. |
| `medigrant-notifications` | `medigrant` / `medigrant-notifications` | SQS receive and delete on the notifications queue. SES `SendEmail` and `SendRawEmail` on the verified identity only. No database or S3 access. **Not used yet:** the pod sends with static SES keys from `medigrant-secrets`, so this role has no effect until those keys are removed (section 17). |
| `medigrant-payments` | `medigrant` / `medigrant-payments` | SQS send to the notifications and billing queues. SQS receive and delete on the access queue. |
| `medigrant-lb-controller` | `kube-system` / `aws-load-balancer-controller` | AWS's published load balancer controller policy (`lb-controller-policy.json`). |
| `medigrant-cloudwatch-agent` | `amazon-cloudwatch` / `cloudwatch-agent` and `fluent-bit` | AWS's managed `CloudWatchAgentServerPolicy`. |
| `medigrant-backend-codebuild` | Used by CodeBuild | ECR login, push and pull on the five repositories, `eks:DescribeCluster`, CloudWatch Logs, the artifact bucket. Also a cluster admin (section 12). |
| `medigrant-backend-pipeline` | Used by CodePipeline | Use the GitHub connection, start and read CodeBuild builds, the artifact bucket. |
| `medigrant-dev` (IAM user) | None. For laptops only. | The same S3 and Bedrock permissions as the API role. Terraform creates no access key; create one by hand if you need it, and rotate it. |

## 10. Storage

### Uploads bucket (`medigrant-uploads`)

Holds doctor photos, hospital logos and visit attachments. It is private.

- Ownership is `BucketOwnerEnforced` (ACLs are ignored), and all public access is blocked.
- Encrypted at rest with S3-managed keys (AES-256).
- **CORS:** `GET` and `POST` are allowed from the admin portal, the patient site, and the local dev ports `5173` and
  `4000`. This list is the `cors_origins` variable. Browsers upload straight to S3 with presigned POST, so the API never
  receives the file.

Uploads go to `doctors/<id>/`, `hospitals/`, and `visits/`. Only `doctors/` and `hospitals/` are public (below).
`visits/` holds patient records and is reachable only through the API's signed links.

### CloudFront (public images)

- Origin Access Control (`sigv4`), so CloudFront signs its requests and the bucket stays private.
- Only `GET` and `HEAD` are allowed. The AWS managed `CachingOptimized` policy is used, with compression on.
- Price class `PriceClass_200`, which includes Asian edge locations.
- The default `*.cloudfront.net` certificate is used. To use a custom domain, add an ACM certificate and an alias here.
- The bucket policy allows `s3:GetObject` only on `doctors/*` and `hospitals/*`, and only for this one distribution
  (`AWS:SourceArn` condition). The domain is written to the `public_base_url` output.

## 11. Queues (SQS)

Three queues. Each has a dead-letter queue (DLQ). A message that fails five receives moves to its DLQ. Nothing is deleted
from a DLQ automatically, so someone must look at it.

| Queue | Publishes | Reads | Purpose |
|---|---|---|---|
| `medigrant-notifications` | api, payments | notifications worker | Email requests |
| `medigrant-billing` | payments | api | Subscription and payment changes, to keep the API's copy current |
| `medigrant-access` | api | payments | Access changes: removed people, suspended hospitals |

Settings on every main queue: visibility timeout 60 seconds, retention 4 days (345600 seconds), long polling of 20
seconds, SQS-managed encryption. The DLQs keep messages for the maximum 14 days.

**There are no alarms on the DLQs yet.** The plan is an SNS topic with an email subscription. See section 17.

## 12. CI/CD

Backend releases run through **CodePipeline**, not GitHub Actions. The frontends use GitHub Actions and Cloudflare.

### The flow

1. A tag matching `backend-v*` is pushed to `itsfaheem86/medigrant-platform`.
2. CodePipeline pipeline `medigrant-backend` starts (pipeline type V2, which supports tag triggers). The trigger is in
   `codepipeline.tf`. Branch pushes don't start it.
3. **Source stage:** pulls the repo at the tagged commit through the GitHub connection and passes it on as a zip.
   `BranchName` is `dev`, but it is not used for tag triggers. `DetectChanges` is off.
4. **BuildAndDeploy stage:** runs the CodeBuild project `medigrant-backend` on `infra/production/codebuild/buildspec.yml`.
   It builds five images, pushes them to ECR, applies `k8s/base`, runs the migrations, applies `k8s/services`, and waits
   for the rollouts and the health check. See the buildspec for the full steps.

### CodeBuild project

- Image `aws/codebuild/standard:7.0`, `BUILD_GENERAL1_MEDIUM`, Linux, Docker enabled (`privileged_mode`).
- Build timeout 60 minutes.
- Environment variables: `AWS_DEFAULT_REGION`, `CLUSTER_NAME`, `ECR_REGISTRY` (`<account>.dkr.ecr.<region>.amazonaws.com`).
- Logs go to `/codebuild/medigrant-backend`, kept 30 days.
- Artifacts go to the artifact bucket `medigrant-pipeline-artifacts-<account>`, which has `force_destroy` set.

### GitHub connection

`medigrant-github` is created in **PENDING** state. Terraform cannot finish it. Open the AWS console, go to Developer
Tools, then Connections, select the connection, and choose **Update pending connection** to authorize GitHub. The pipeline
cannot pull code until this is done.

### Cluster access for CodeBuild

The CodeBuild role has an EKS access entry with the **AmazonEKSClusterAdminPolicy** across the whole cluster. This is
broad. It is needed because the deploy applies manifests in several namespaces and runs jobs. A narrower policy scoped to
the `medigrant` namespace would also work (section 17).

## 13. Observability

- The **amazon-cloudwatch-observability** add-on runs the CloudWatch agent and Fluent Bit on each node. They ship pod logs
  and metrics to CloudWatch. The add-on is installed at the newest version for the cluster, with conflicts overwritten.
- Pod Identity bindings are created before the add-on, so its pods get credentials when they start.
- Four Container Insights log groups, kept **14 days**: `/aws/containerinsights/medigrant/{application,dataplane,host,performance}`.

## 14. Outputs

`terraform output` prints these after an apply. Each one goes somewhere specific:

| Output | Goes into |
|---|---|
| `cluster_name`, `kubeconfig_command` | The `kubectl` setup on the machine that deploys |
| `db_endpoints` | `DATABASE_URL` and `DATABASE_APP_URL` (per service) |
| `db_master_secret_arns` | The RDS master password, when needed |
| `ecr_repositories` | Image names in the deploy steps |
| `uploads_bucket` | `S3_BUCKET` in the API config map |
| `public_base_url` | `S3_PUBLIC_BASE_URL` in the API config map |
| `api_role_arn` | The `eks.amazonaws.com/role-arn` annotation on `medigrant-api` |
| `notifications_role_arn` | The annotation on `medigrant-notifications` |
| `payments_role_arn` | The annotation on `medigrant-payments` |
| `notifications_queue_url` | `SQS_QUEUE_URL` and `NOTIFICATIONS_QUEUE_URL` |
| `billing_queue_url` | `BILLING_QUEUE_URL` |
| `access_queue_url` | `ACCESS_QUEUE_URL` |
| `app_secret_name` | The Secrets Manager secret to fill with the application values |

## 15. Variables

Defaults are in `variables.tf`. Several must match the Kubernetes manifests, because namespaces and service account names
are shared. Change both sides together.

| Variable | Default | Must match |
|---|---|---|
| `region` | `ap-southeast-2` | Everything in AWS |
| `ses_region` | `ap-southeast-1` | Where the SES identity is verified |
| `ses_domain` | `itsfaheem.com` | The verified SES domain in the `from` address |
| `cors_origins` | Admin, patient, `localhost:5173`, `localhost:4000` | Origins that upload to the bucket |
| `cluster_name` | `medigrant` | Resource names |
| `cluster_version` | `1.33` | The buildspec's `kubectl` version |
| `db_name` | `medigrant` | The core database name |
| `db_username` | `medigrant_admin` | The core master user in the migrations |
| `api_namespace`, `api_service_account` | `medigrant`, `medigrant-api` | `k8s/base/` and `k8s/services/` |
| `notifications_namespace`, `notifications_service_account` | `medigrant`, `medigrant-notifications` | `k8s/base/` and `k8s/services/notifications-depl.yaml` |
| `payments_namespace`, `payments_service_account` | `medigrant`, `medigrant-payments` | `k8s/base/` and `k8s/services/payments-depl.yaml` |

## 16. Set up by hand (not in Terraform)

These must be done outside Terraform, in order:

1. **GitHub connection:** authorize the pending `medigrant-github` connection in the console (section 12).
2. **Application secret values:** fill `medigrant/app` in Secrets Manager (JWT, Stripe keys and price ID, Anthropic key,
   the migration passwords, `NOTIFICATIONS_DATABASE_URL`).
3. **Kubernetes secret:** create `medigrant-secrets` in the `medigrant` namespace (deployment guide, step 7).
4. **RDS CA bundle:** create the `rds-ca` config map from AWS's RDS certificate bundle (deployment guide, step 8).
5. **AWS Load Balancer Controller:** installed in the cluster. Terraform creates its role and Pod Identity binding, but not
   the controller itself.
6. **ACM certificate:** the ALB's HTTPS listener uses a certificate ARN written into `k8s/services/ingress.yaml`. The
   certificate is not created by Terraform.
7. **SES:** verify the identity (`itsfaheem.com` in `ap-southeast-1`) and request production access. Until then, SES sends
   only to verified addresses.
8. **Bedrock:** enable access to the Titan Text Embeddings V2 model in the account.
9. **DNS and frontends:** Cloudflare DNS for the API, admin, patient and chat hosts, and the Cloudflare Pages and Worker
   projects.
10. **Stripe:** the webhook endpoint and the Connect setup (RUNBOOK).
11. **Reference data:** run the `ref-data` job once (deployment guide, step 9).

## 17. Known issues and risks

These are known from the code. Fix them before any production use.

- **Stale comment in `main.tf`:** the header says the EKS and VPC resources "are not applied yet" and that the stack was
  validated against "the sandbox account". Check whether it is still true before relying on it.
- **Kubernetes secret is not synced.** A comment in `main.tf` says the Kubernetes secret is synced from Secrets Manager.
  Nothing in Terraform does this. The secret is created by hand (section 8). Either add External Secrets Operator or fix
  the comment.
- **Static SES keys.** The notifications pod reads `SES_ACCESS_KEY_ID` and `SES_SECRET_ACCESS_KEY` from
  `medigrant-secrets`, so it does not use its IAM role. Remove the two variables from `notifications-depl.yaml`, check that
  the pod still sends email through the role, then rotate and delete the keys.
- **CodeBuild is a cluster admin.** It can do anything in the cluster (section 12).
- **Demo sizing and single points of failure:** one NAT gateway, single-AZ databases, one day of backups, no final
  snapshot when a database is destroyed, and two nodes. These are documented choices for the demo, not production
  settings.
- **No DLQ alarms.** Messages can sit in a dead-letter queue unnoticed (section 11).
- **Public EKS endpoint.** Access is limited by IAM, but the endpoint is reachable from the internet.
- **Dev IAM user.** `medigrant-dev` has S3 and Bedrock access. Keep its keys out of the repo and rotate them.
- **No deletion protection on RDS.** Only the state bucket has `prevent_destroy`. A `terraform destroy` removes the
  databases, and `skip_final_snapshot` means their data is gone with them.
- **CodePipeline `BranchName` is `dev`** while the trigger uses tags. Check which commit the first tagged run builds
  before relying on it.

## 18. Operating notes

- Run `terraform plan` before any apply. Review the plan. Keep plan files out of git (they are git-ignored).
- Back up `bootstrap/terraform.tfstate` and the `state/` folder before any destroy or major change.
- To restore an earlier state, use the S3 object versions of `production/terraform.tfstate`.
- After any change to an output, update the places listed in section 14. The manifests and the API config depend on them.
- To change a namespace or service account name, change `variables.tf`, the manifests in `k8s/`, and the pod identity
  bindings together.
