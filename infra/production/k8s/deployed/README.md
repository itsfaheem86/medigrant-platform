# Manifests as deployed

These are the manifests that were applied to the `medigrant` EKS cluster. They were generated from `../base.yaml`,
`../payments.yaml` and `../notifications.yaml` with the real values filled in. They contain no secrets: every secret is
read from the `medigrant-secrets` Kubernetes secret, which is created by hand (see docs/deployment-guide.md).

Apply order (the guide has the commands):
1. `1-base.yaml`: namespace, config map and service accounts.
2. `2-migrate.yaml`: the core and notifications database migrations. Wait for both to complete.
3. `3-services.yaml`: the API, payments and notifications services, and the ingress.

`ref-data.sql` inserts the Free and Pro plans. The sign-up flow needs them, and the production database is not seeded.

Changes from the repository templates, so they are not lost:
- Image tags `v1` (migration `v2`), ECR registry, queue URLs, bucket, role and certificate ARNs are filled in.
- Admin and patient deployments are removed (the frontends run on Cloudflare).
- Core and notifications run as user 1000 (`runAsNonRoot`), because the Node base images use the name `node`.
- Pods mount the RDS CA bundle (config map `rds-ca`), and the database URLs verify the server certificate against it.
