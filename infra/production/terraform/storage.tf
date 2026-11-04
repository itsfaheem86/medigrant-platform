# Private bucket for doctor photos and visit attachments. The browser uploads with presigned POST and
# downloads with signed links, so nothing in the bucket is public.
#
# Public images (doctors/ and hospitals/) are served through CloudFront, defined in cloudfront.tf.

# The AWS account ID. iam.tf uses it to build the SES ARN.
data "aws_caller_identity" "current" {}

# The uploads bucket. Its name is "<cluster_name>-uploads", which is the S3_BUCKET value in the Kubernetes config.
resource "aws_s3_bucket" "uploads" {
  bucket = "${var.cluster_name}-uploads"
}

# Ownership is enforced by the bucket owner, so ACLs are ignored. Objects belong to the account, and access comes only from IAM and bucket policies.
resource "aws_s3_bucket_ownership_controls" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

# Blocks all public access at the bucket level. CloudFront reads the public prefixes through the bucket policy in cloudfront.tf.
resource "aws_s3_bucket_public_access_block" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Encrypts every object at rest with S3-managed keys (SSE-S3).
resource "aws_s3_bucket_server_side_encryption_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Browsers post files straight to the bucket, so the origins that host the admin portal and patient
# site must be allowed here. Set the live domains in terraform.tfvars.
# GET is for previews, POST is for presigned uploads. max_age_seconds caches the preflight check for 50 minutes.
resource "aws_s3_bucket_cors_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  cors_rule {
    allowed_methods = ["GET", "POST"]
    allowed_origins = var.cors_origins
    allowed_headers = ["*"]
    max_age_seconds = 3000
  }
}
