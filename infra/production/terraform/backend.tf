# State is stored in the S3 bucket created by bootstrap/. Run bootstrap first (see bootstrap/main.tf).
# use_lockfile locks the state with an object in the same bucket, so no DynamoDB table is needed (Terraform 1.10+).
# The bucket name cannot come from a variable: backend blocks are read before variables.
# Local copies of the old state are kept in state/ as a fallback. Do not edit them: S3 is the source of truth now.
terraform {
  backend "s3" {
    bucket       = "medigrant-tfstate-622946927887"
    key          = "production/terraform.tfstate"
    region       = "ap-southeast-2"
    encrypt      = true
    use_lockfile = true
  }
}
