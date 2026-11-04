# Values printed after `terraform apply`. The deploy runbook copies these into the Kubernetes manifests and the
# API config. Run `terraform output` to see them again, or `terraform output <name>` for one value.

# Cluster name, used for the kubectl and deploy commands.
output "cluster_name" {
  value = module.eks.cluster_name
}

# Command that points kubectl at this cluster. Run it once on the machine that will deploy.
output "kubeconfig_command" {
  description = "Run this to point kubectl at the cluster"
  value       = "aws eks update-kubeconfig --region ${var.region} --name ${module.eks.cluster_name}"
}

# Map of database host names, one per service (core, payments, notifications). Used in the DATABASE_URL values.
output "db_endpoints" {
  description = "RDS endpoint for DATABASE_URL and DATABASE_APP_URL"
  value       = { for k, db in aws_db_instance.service : k => db.address }
}

# Map of Secrets Manager ARNs for each RDS master password. Read them with the AWS CLI when the master password is needed.
output "db_master_secret_arns" {
  description = "Secrets Manager secret holding the RDS master password"
  value       = { for k, db in aws_db_instance.service : k => db.master_user_secret[0].secret_arn }
}

# Map of ECR repository URLs, used to build the image names in the deploy steps.
output "ecr_repositories" {
  value = { for name, repo in aws_ecr_repository.images : name => repo.repository_url }
}

# Bucket name. Goes into S3_BUCKET in the API config map.
output "uploads_bucket" {
  description = "Set as S3_BUCKET in the API config map"
  value       = aws_s3_bucket.uploads.bucket
}

# ARN of the API role. Goes into the API service account's role-arn annotation.
output "api_role_arn" {
  description = "Set as the eks.amazonaws.com/role-arn annotation on the medigrant-api service account"
  value       = aws_iam_role.api.arn
}

# Name of the Secrets Manager secret. Fill it with the app values before deploy.
output "app_secret_name" {
  description = "Secrets Manager secret to fill with the application values"
  value       = aws_secretsmanager_secret.app.name
}

# Notifications queue URL. Goes into SQS_QUEUE_URL and NOTIFICATIONS_QUEUE_URL in the config maps.
output "notifications_queue_url" {
  description = "Set as SQS_QUEUE_URL in the config maps of the API and the notifications worker"
  value       = aws_sqs_queue.notifications.url
}

# ARN of the notifications role. Goes into the notifications service account's role-arn annotation.
output "notifications_role_arn" {
  description = "Set as the eks.amazonaws.com/role-arn annotation on the medigrant-notifications service account"
  value       = aws_iam_role.notifications.arn
}

# Billing queue URL. Goes into BILLING_QUEUE_URL in the API and payments config maps.
output "billing_queue_url" {
  description = "Set as BILLING_QUEUE_URL in the API config map and the payments service config map"
  value       = aws_sqs_queue.billing.url
}

# ARN of the payments role. Goes into the payments service account's role-arn annotation.
output "payments_role_arn" {
  description = "Set as the eks.amazonaws.com/role-arn annotation on the medigrant-payments service account"
  value       = aws_iam_role.payments.arn
}

# Access queue URL. Goes into ACCESS_QUEUE_URL in the API and payments config maps.
output "access_queue_url" {
  description = "Set as ACCESS_QUEUE_URL in the config maps of the API and the payments service"
  value       = aws_sqs_queue.access.url
}
