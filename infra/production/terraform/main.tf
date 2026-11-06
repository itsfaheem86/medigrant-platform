# Medigrant AWS infrastructure: VPC, EKS, RDS PostgreSQL, ECR, and an application secret.
# Validated with `terraform validate` and `terraform plan` against the sandbox account (ap-southeast-2).
# Run `terraform plan` before any apply. The EKS and VPC resources are not applied yet. Target storage, cloudfront
# and iam resources to change only those.
#
# Demo sizing: one NAT gateway, single-AZ database, two t3.medium nodes. Multi-AZ and per-AZ NAT
# are production settings and are left out on purpose. See the cost notes in plan.md.
#
# Order of this file: provider -> network (VPC) -> cluster (EKS) -> database (RDS) -> registry (ECR) -> app secret.
# Other files in this folder hold the rest: storage.tf, sqs.tf, iam.tf, cloudfront.tf, codepipeline.tf, observability.tf.

terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }
}

# Every AWS resource in this folder is created in var.region. default_tags adds the two tags to all of them.
provider "aws" {
  region = var.region

  default_tags {
    tags = {
      project    = "medigrant"
      managed_by = "terraform"
    }
  }
}

# Reads the AZs available in the region. Used below to pick the first two.
data "aws_availability_zones" "available" {
  state = "available"
}

locals {
  azs = slice(data.aws_availability_zones.available.names, 0, 2)
}

# ---- Network: VPC with two public and two private subnets ----
# Private subnets hold the EKS nodes and the database. Public subnets hold the load balancer and the NAT gateway.
# The VPC module creates the route tables and the internet gateway.
module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.13"

  name = "${var.cluster_name}-vpc"
  cidr = "10.20.0.0/16"
  azs  = local.azs

  private_subnets = ["10.20.1.0/24", "10.20.2.0/24"]
  public_subnets  = ["10.20.101.0/24", "10.20.102.0/24"]

  # One NAT gateway for both private subnets. Private nodes use it to reach the internet (ECR, Stripe, SES).
  # Cheaper than one per AZ, but if this AZ fails, the private subnets lose outbound access.
  enable_nat_gateway   = true
  single_nat_gateway   = true
  enable_dns_hostnames = true

  # Tags that let the AWS load balancer controller pick the right subnets: public for internet-facing ALBs,
  # private for internal ones.
  public_subnet_tags  = { "kubernetes.io/role/elb" = 1 }
  private_subnet_tags = { "kubernetes.io/role/internal-elb" = 1 }
}

# ---- Cluster: EKS (Kubernetes) with two managed nodes ----
# The community EKS module creates the control plane, the node group, the cluster security group, and the
# add-ons listed below.
module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 20.31"

  cluster_name    = var.cluster_name
  cluster_version = var.cluster_version

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  # The API server is reachable from the internet. Access is still limited by IAM: kubectl needs a valid AWS login.
  cluster_endpoint_public_access           = true
  enable_cluster_creator_admin_permissions = true # The account that runs terraform becomes a cluster admin.

  # No OIDC provider: the service roles use EKS Pod Identity instead, which the organization policy allows.
  enable_irsa = false

  # Add-ons: DNS (coredns), service routing (kube-proxy), pod networking (vpc-cni), and the agent Pod Identity needs
  # (eks-pod-identity-agent). `most_recent` uses the newest version compatible with the cluster.
  cluster_addons = {
    coredns                = { most_recent = true }
    kube-proxy             = { most_recent = true }
    vpc-cni                = { most_recent = true }
    eks-pod-identity-agent = { most_recent = true }
  }

  # The worker nodes. Two t3.medium instances at the start, scaling between 2 and 4.
  eks_managed_node_groups = {
    default = {
      instance_types = ["t3.medium"]
      min_size       = 2
      max_size       = 4
      desired_size   = 2
    }
  }
}

# ---- Database: one RDS PostgreSQL instance per service ----

# Firewall for the databases. Only the EKS worker nodes can reach port 5432. Nothing else can.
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

# Places the databases in the private subnets.
resource "aws_db_subnet_group" "db" {
  name       = "${var.cluster_name}-db"
  subnet_ids = module.vpc.private_subnets
}

# One RDS instance per service, so each service has its own server as well as its own database and role.
# Core keeps the original instance's settings. Each instance keeps its master password in Secrets Manager.
# `for_each` over this map creates three instances: core, payments and notifications.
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
  instance_class = "db.t4g.micro" # Smallest size, for the demo.

  allocated_storage = 20 # GB
  storage_type      = "gp3"
  storage_encrypted = true

  db_name  = each.value.name
  username = each.value.user
  # RDS keeps the master password in Secrets Manager, so it never lands in Terraform state.
  manage_master_user_password = true

  db_subnet_group_name   = aws_db_subnet_group.db.name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false
  multi_az               = false # Single AZ on purpose, for cost. Turn on for production.

  # The account is on the free tier, which allows at most 1 day of automated backups.
  backup_retention_period = 1
  # No final snapshot when the database is destroyed. Fine for a demo, not for production data.
  skip_final_snapshot = true
}

# ---- Registry: one ECR repository per image ----
# Image tags are immutable, so a tag can never be pushed over. Each push is scanned for known vulnerabilities.
resource "aws_ecr_repository" "images" {
  for_each = toset(["medigrant-api", "medigrant-migrate", "medigrant-notifications", "medigrant-notifications-migrate", "medigrant-payments"])

  name                 = each.key
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }
}

# ---- Secrets: an empty container for the app secrets ----
# Holds the application secrets (JWT, Stripe, Anthropic, app DB password). Values are set outside Terraform,
# so they never appear in state. The Kubernetes secret is synced from this one.
resource "aws_secretsmanager_secret" "app" {
  name        = "${var.cluster_name}/app"
  description = "Medigrant application secrets. Set the values with the AWS console or CLI."
}
