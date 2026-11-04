variable "region" {
  description = "AWS region. The account's organization policy only allows Sydney (ap-southeast-2) for most services"
  type        = string
  default     = "ap-southeast-2"
}

variable "ses_domain" {
  description = "Verified SES domain the API sends email from"
  type        = string
  default     = "itsfaheem.com"
}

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

variable "api_namespace" {
  description = "Kubernetes namespace of the API. Must match infra/production/k8s/base.yaml"
  type        = string
  default     = "medigrant"
}

variable "api_service_account" {
  description = "Kubernetes service account the API pods run as. Must match infra/production/k8s/base.yaml"
  type        = string
  default     = "medigrant-api"
}

variable "cluster_name" {
  description = "EKS cluster name. Also used as a prefix for the other resources"
  type        = string
  default     = "medigrant"
}

variable "cluster_version" {
  description = "Kubernetes version for EKS. Pick one in standard support to avoid the extended-support fee"
  type        = string
  default     = "1.33"
}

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

variable "ses_region" {
  description = "Region where the SES identity is verified. Email sends work from ap-southeast-1 (Singapore), outside the Sydney-only org policy"
  type        = string
  default     = "ap-southeast-1"
}

variable "notifications_namespace" {
  description = "Kubernetes namespace of the notifications worker. Must match infra/production/k8s/notifications.yaml"
  type        = string
  default     = "medigrant"
}

variable "notifications_service_account" {
  description = "Kubernetes service account the notifications worker runs as. Must match infra/production/k8s/notifications.yaml"
  type        = string
  default     = "medigrant-notifications"
}

variable "payments_namespace" {
  description = "Kubernetes namespace of the payments service. Must match infra/production/k8s/payments.yaml"
  type        = string
  default     = "medigrant"
}

variable "payments_service_account" {
  description = "Kubernetes service account the payments service runs as. Must match infra/production/k8s/payments.yaml"
  type        = string
  default     = "medigrant-payments"
}
