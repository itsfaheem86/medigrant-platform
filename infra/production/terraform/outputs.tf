output "cluster_name" {
  value = module.eks.cluster_name
}

output "kubeconfig_command" {
  description = "Run this to point kubectl at the cluster"
  value       = "aws eks update-kubeconfig --region ${var.region} --name ${module.eks.cluster_name}"
}

output "db_endpoints" {
  description = "RDS endpoint for DATABASE_URL and DATABASE_APP_URL"
  value       = { for k, db in aws_db_instance.service : k => db.address }
}

output "db_master_secret_arns" {
  description = "Secrets Manager secret holding the RDS master password"
  value       = { for k, db in aws_db_instance.service : k => db.master_user_secret[0].secret_arn }
}

output "ecr_repositories" {
  value = { for name, repo in aws_ecr_repository.images : name => repo.repository_url }
}

output "uploads_bucket" {
  description = "Set as S3_BUCKET in the API config map"
  value       = aws_s3_bucket.uploads.bucket
}

output "api_role_arn" {
  description = "Set as the eks.amazonaws.com/role-arn annotation on the medigrant-api service account"
  value       = aws_iam_role.api.arn
}

output "app_secret_name" {
  description = "Secrets Manager secret to fill with the application values"
  value       = aws_secretsmanager_secret.app.name
}

output "notifications_queue_url" {
  description = "Set as SQS_QUEUE_URL in the config maps of the API and the notifications worker"
  value       = aws_sqs_queue.notifications.url
}

output "notifications_role_arn" {
  description = "Set as the eks.amazonaws.com/role-arn annotation on the medigrant-notifications service account"
  value       = aws_iam_role.notifications.arn
}

output "billing_queue_url" {
  description = "Set as BILLING_QUEUE_URL in the API config map and the payments service config map"
  value       = aws_sqs_queue.billing.url
}

output "payments_role_arn" {
  description = "Set as the eks.amazonaws.com/role-arn annotation on the medigrant-payments service account"
  value       = aws_iam_role.payments.arn
}

output "access_queue_url" {
  description = "Set as ACCESS_QUEUE_URL in the config maps of the API and the payments service"
  value       = aws_sqs_queue.access.url
}
