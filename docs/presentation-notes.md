# Presentation notes: cost, budget options and questions

For the presentation. The numbers are estimates from list prices in the Sydney region, at no traffic unless stated.
Check them against the AWS billing console before quoting them as exact.

## 1. What the deployment costs

| Item | Per month | Notes |
|---|---|---|
| EKS control plane | $73 | charged whether or not anything runs |
| Worker nodes, 2 × `t3.medium` | $77 | the node group can grow to 4 |
| Node disks, 2 × 20 GB | $4 | |
| NAT gateway | $43 | one, shared by all private subnets |
| Load balancer and its public addresses | $35 | |
| RDS, 3 × `db.t4g.micro` (one per service) | $63 | about $21 each, single-AZ, 20 GB |
| Public IPv4 addresses | $11 | |
| KMS, Secrets Manager, ECR, SQS, S3 | under $5 | SQS and S3 are almost free at demo volume |
| **Total with no traffic** | **about $300** | roughly $10 a day |

Usage costs on top, small at demo volume: data out (first 100 GB free), SES ($0.10 per 1,000 emails), Claude for the
chat assistant (depends on use, cents per conversation), and Stripe (free in test mode).

At 10,000 bookings a day, the earlier estimate was about $1,450 to $2,500 a month including Claude. Claude is the
biggest single line at that scale, so prompt caching matters more than the hosting choice.

## 2. Budget alternatives

| Option | Idle cost, about | What it gives up | Effort to change |
|---|---|---|---|
| **Current: EKS, RDS per service** | $300 | nothing: full Kubernetes, separate databases | — |
| EKS with one RDS instance for all three | $255 | separate servers for each service | low: change Terraform |
| EKS with Spot nodes and a 1-year Savings Plan | about $200 | some node interruptions with Spot | low to medium |
| ECS Fargate (containers, no cluster to run) | about $155 | Kubernetes skills and portability | medium: rewrite manifests as task definitions |
| Serverless: Lambda, API Gateway, Aurora Serverless v2 | about $5 at idle, $150 to $250 at 10,000 bookings a day | cold starts, connection limits, more vendor lock-in | high: adapters for each service |
| One EC2 instance running Docker Compose | about $30 to $40 | no high availability, manual operations | low, but a step backwards |
| Lightsail containers plus a managed database | about $50 to $80 | fewer options for scaling | low to medium |

Our recommendation: EKS now, for a demo that shows the real architecture. For a pilot with a few hospitals, move to
ECS Fargate or the serverless option, once the cost of idle time matters more than the Kubernetes skills.

The break-even point between serverless and EKS is roughly 30,000 to 50,000 bookings a day. That is an estimate from a
rough model, and a load test would pin it down.

## 3. Design decisions, and why

| Decision | Why | What it cost |
|---|---|---|
| Frontends on Cloudflare, backend on AWS | Cloudflare hosts static and edge-rendered sites cheaply, with no servers to run | two hosting providers to manage |
| One database per service | each service's data is separate, and a fault or heavy query in one does not affect the others | about $21 a month per extra instance |
| Queues with dead-letter queues | a message is never lost while a worker is down, and a message that keeps failing is kept for inspection | one more queue per service |
| Outbox pattern | a change and its message are saved together, so a crash cannot lose one without the other | a relay process per service |
| EKS Pod Identity instead of OIDC | the organization blocks creating OIDC providers; Pod Identity needs none | slightly newer, but supported |
| No access keys anywhere | roles are assumed by the pods, so there are no long-lived keys to leak | setup in Terraform |
| Sign-up creates the hospital through the product's own flow | demo data goes through the same checks as a real hospital | — |
| Single NAT gateway and single-AZ databases | cost | no high availability for those parts |

## 4. Honest status (say this before someone asks)

- Card payments need Stripe Connect onboarding, which the hospital completes in Stripe, and a webhook. Cash works without them.
- Dead-letter queues have no alarm yet. The plan is an SNS email on each one.
- The end-to-end tests ran locally, not against the production stack.
- The demo passwords are weak, and the demo accounts are on the internet.
- The notifications worker has no health check, and its two replicas are not spread across nodes.
- SES may be in its sandbox, so it only sends to verified addresses.
- The production deployment was built and checked over several sessions, so the guide lists every problem we hit.

## 5. Questions and answers

**Why EKS for a demo of this size?**
The demo has to show the real architecture: separate services, separate databases, queues and permissions. EKS runs
that as it would run in production. The cost is about $300 a month, which we'd cut for a pilot (section 2).

**Why three databases? Would one be cheaper?**
One instance with three databases is cheaper, about $42 a month less. It separates the data but not the server. We chose
separate instances so that a fault or a heavy query in one service cannot affect the others. We can merge them back in
Terraform if cost matters more.

**How are the secrets kept?**
The database passwords are generated by AWS and stored in Secrets Manager. The application secrets are in a
Kubernetes secret, which is not in the repository. The services get AWS permissions through Pod Identity, so there are
no access keys anywhere.

**What happens if a service crashes?**
Kubernetes restarts it. Messages wait in the queue and are retried. A message that fails five times moves to its
dead-letter queue.

**What if the database is down?**
The API returns errors until it is back. The outbox keeps changes that were saved, and the relays send their messages
when the database returns. Nothing is lost that was committed.

**How do you stop one hospital seeing another's data?**
Every tenant table has a hospital id, and Postgres row-level security checks it on each query. The application role cannot
bypass that. The services also filter by hospital.

**Is card data safe?**
Card details are typed into Stripe's own checkout page, never into our system. We only store Stripe's ids and amounts.

**Why is the chat assistant safe to use?**
Claude is called only from the backend, and its key never reaches a browser. It can only propose a slot. The booking
happens when the patient presses Confirm. The hospital comes from the embed key, never from the model's output.

**How long does a deployment take?**
About a day for a first deploy, including the account setup, and minutes for a release, since each app has its own
tagged workflow. Infrastructure changes go through a plan that is reviewed before it is applied.

**What would you do next?**
Alarms on the dead-letter queues, the end-to-end tests against production, a health check on the notifications worker,
the Stripe onboarding for the hospitals, and a load test to find the real break-even point.
