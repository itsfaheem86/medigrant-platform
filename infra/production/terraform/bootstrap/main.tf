# Creates the S3 bucket that holds the state of infra/production/terraform. Run this once, before that folder's init.
# This folder keeps its own state locally (bootstrap/state/, git-ignored), because the bucket cannot store its own state.
#
#   cd infra/production/terraform/bootstrap
#   terraform init
#   terraform apply
#
# The bucket is protected from destroy (prevent_destroy). Removing it would delete the state of the whole platform.

terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }
}

variable "region" {
  description = "Region of the state bucket. Keep it the same as the main stack (ap-southeast-2)."
  type        = string
  default     = "ap-southeast-2"
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      project    = "medigrant"
      managed_by = "terraform"
    }
  }
}

data "aws_caller_identity" "current" {}

# The account ID in the name keeps it unique across AWS. The main stack's backend.tf uses this exact name.
resource "aws_s3_bucket" "tfstate" {
  bucket = "medigrant-tfstate-${data.aws_caller_identity.current.account_id}"

  lifecycle {
    prevent_destroy = true
  }
}

# Every version of the state is kept, so a bad apply can be rolled back to an earlier state file.
resource "aws_s3_bucket_versioning" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Refuse any request that is not over HTTPS. State contains secrets such as the database password.
data "aws_iam_policy_document" "tfstate" {
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.tfstate.arn, "${aws_s3_bucket.tfstate.arn}/*"]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  policy = data.aws_iam_policy_document.tfstate.json

  depends_on = [aws_s3_bucket_public_access_block.tfstate]
}

output "state_bucket" {
  description = "Name of the state bucket. backend.tf in the main stack must use this name."
  value       = aws_s3_bucket.tfstate.bucket
}
