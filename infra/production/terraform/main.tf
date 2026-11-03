# Medigrant AWS infrastructure: VPC, EKS, RDS PostgreSQL, ECR, and an application secret.
# Validated with `terraform validate` and `terraform plan` against the sandbox account (ap-southeast-2).
# Run `terraform plan` before any apply. The EKS and VPC resources are not applied yet. Target storage, cloudfront
# and iam resources to change only those.
#
# Demo sizing: one NAT gateway, single-AZ database, two t3.medium nodes. Multi-AZ and per-AZ NAT
# are production settings and are left out on purpose. See the cost notes in plan.md.

terraform {
  required_version = ">= 1.9.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }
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

data "aws_availability_zones" "available" {
  state = "available"
}

locals {
  azs = slice(data.aws_availability_zones.available.names, 0, 2)
}

module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.13"

  name = "${var.cluster_name}-vpc"
  cidr = "10.20.0.0/16"
  azs  = local.azs

  private_subnets = ["10.20.1.0/24", "10.20.2.0/24"]
  public_subnets  = ["10.20.101.0/24", "10.20.102.0/24"]

  enable_nat_gateway   = true
  single_nat_gateway   = true
  enable_dns_hostnames = true

  public_subnet_tags  = { "kubernetes.io/role/elb" = 1 }
  private_subnet_tags = { "kubernetes.io/role/internal-elb" = 1 }
}

module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 20.31"

  cluster_name    = var.cluster_name
  cluster_version = var.cluster_version

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  cluster_endpoint_public_access           = true
  enable_cluster_creator_admin_permissions = true

  # No OIDC provider: the service roles use EKS Pod Identity instead, which the organization policy allows.
  enable_irsa = false

  cluster_addons = {
    coredns                = { most_recent = true }
    kube-proxy             = { most_recent = true }
    vpc-cni                = { most_recent = true }
    eks-pod-identity-agent = { most_recent = true }
  }

  eks_managed_node_groups = {
    default = {
      instance_types = ["t3.medium"]
      min_size       = 2
      max_size       = 4
      desired_size   = 2
    }
  }
}

resource "aws_security_group" "db" {
  name        = "${var.cluster_name}-db"
  description = "PostgreSQL access from EKS worker nodes only"
  vpc_id      = module.vpc.vpc_id

  ingress {
    description     = "PostgreSQL from EKS nodes"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [module.eks.node_security_group_id]
  }
}

resource "aws_db_subnet_group" "db" {
  name       = "${var.cluster_name}-db"
  subnet_ids = module.vpc.private_subnets
}

# One RDS instance per service, so each service has its own server as well as its own database and role.
# Core keeps the original instance's settings. Each instance keeps its master password in Secrets Manager.
locals {
  databases = {
    core          = { name = var.db_name, user = var.db_username }
    payments      = { name = "medigrant_payments", user = "medigrant_payments" }
    notifications = { name = "medigrant_notifications", user = "medigrant_notifications" }
  }
}

resource "aws_db_instance" "service" {
  for_each = local.databases

  identifier     = "${var.cluster_name}-${each.key}-db"
  engine         = "postgres"
  engine_version = "16"
  instance_class = "db.t4g.micro"

  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true

  db_name  = each.value.name
  username = each.value.user
  # RDS keeps the master password in Secrets Manager, so it never lands in Terraform state.
  manage_master_user_password = true

  db_subnet_group_name   = aws_db_subnet_group.db.name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false
  multi_az               = false

  # The account is on the free tier, which allows at most 1 day of automated backups.
  backup_retention_period = 1
  skip_final_snapshot     = true
}

resource "aws_ecr_repository" "images" {
  for_each = toset(["medigrant-api", "medigrant-migrate", "medigrant-notifications", "medigrant-notifications-migrate", "medigrant-payments"])

  name                 = each.key
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }
}

# Holds the application secrets (JWT, Stripe, Anthropic, app DB password). Values are set outside Terraform,
# so they never appear in state. The Kubernetes secret is synced from this one.
resource "aws_secretsmanager_secret" "app" {
  name        = "${var.cluster_name}/app"
  description = "Medigrant application secrets. Set the values with the AWS console or CLI."
}
