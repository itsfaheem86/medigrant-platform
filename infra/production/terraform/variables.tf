# Input variables for the Terraform in this folder. Override any default with terraform.tfvars or -var.
# Several defaults must match the Kubernetes manifests in infra/production/k8s/: namespaces and service-account
# names are shared between the two, so change both sides together.

# Region for almost everything. The org policy limits most services to Sydney.
variable "region" {
  description = "AWS region. The account's organization policy only allows Sydney (ap-southeast-2) for most services"
  type        = string
  default     = "ap-southeast-2"
}

# Domain that SES sends from. It must be verified in SES, and the "from" address uses it.
variable "ses_domain" {
  description = "Verified SES domain the API sends email from"
  type        = string
  default     = "itsfaheem.com"
}

# Origins allowed to post files to the uploads bucket. Production sites plus local dev ports.
variable "cors_origins" {
  description = "Browser origins allowed to upload to the bucket: the admin portal and the patient site"
  type        = list(string)
  default = [
    "https://medigrant-admin.itsfaheem.com",
    "https://medigrant-patient.itsfaheem.com",
    "http://localhost:5173",
    "http://localhost:4000",
  ]
}

# The API's Kubernetes namespace and service account. Pod Identity is bound to this pair in iam.tf.
variable "api_namespace" {
  description = "Kubernetes namespace of the API. Must match infra/production/k8s/base/namespace.yaml"
  type        = string
  default     = "medigrant"
}

variable "api_service_account" {
  description = "Kubernetes service account the API pods run as. Must match infra/production/k8s/base/service-accounts.yaml"
  type        = string
  default     = "medigrant-api"
}

# Used to name the cluster and as a prefix for most other resources (queues, roles, buckets).
variable "cluster_name" {
  description = "EKS cluster name. Also used as a prefix for the other resources"
  type        = string
  default     = "medigrant"
}

# Kubernetes version. Pick one that is still in standard support, or AWS charges an extra extended-support fee.
variable "cluster_version" {
  description = "Kubernetes version for EKS. Pick one in standard support to avoid the extended-support fee"
  type        = string
  default     = "1.33"
}

# Name of the core database and the master user of its RDS instance.
variable "db_name" {
  description = "Database name"
  type        = string
  default     = "medigrant"
}

variable "db_username" {
  description = "RDS master user. Migrations use this user. The API uses the medigrant_app role instead"
  type        = string
  default     = "medigrant_admin"
}

# SES is in Singapore, outside the Sydney-only org policy. Email calls go to ap-southeast-1.
variable "ses_region" {
  description = "Region where the SES identity is verified. Email sends work from ap-southeast-1 (Singapore), outside the Sydney-only org policy"
  type        = string
  default     = "ap-southeast-1"
}

# The notifications worker's namespace and service account. The Pod Identity binding is in iam.tf.
variable "notifications_namespace" {
  description = "Kubernetes namespace of the notifications worker. Must match infra/production/k8s/services/notifications-depl.yaml"
  type        = string
  default     = "medigrant"
}

variable "notifications_service_account" {
  description = "Kubernetes service account the notifications worker runs as. Must match infra/production/k8s/base/service-accounts.yaml"
  type        = string
  default     = "medigrant-notifications"
}

# The payments service's namespace and service account. The Pod Identity binding is in iam.tf.
variable "payments_namespace" {
  description = "Kubernetes namespace of the payments service. Must match infra/production/k8s/services/payments-depl.yaml"
  type        = string
  default     = "medigrant"
}

variable "payments_service_account" {
  description = "Kubernetes service account the payments service runs as. Must match infra/production/k8s/base/service-accounts.yaml"
  type        = string
  default     = "medigrant-payments"
}
