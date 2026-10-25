variable "region" {
  description = "AWS region for the demo"
  type        = string
  default     = "us-east-1"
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
