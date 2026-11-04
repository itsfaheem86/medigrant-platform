# Backend CI/CD in AWS: CodePipeline (source from GitHub) -> CodeBuild (build the images, then deploy to EKS).
# CodeBuild signs in with its IAM role, so the pipeline holds no long-lived keys.
#
# Flow: a backend-v* tag is pushed to GitHub -> the GitHub connection pulls the code -> CodeBuild runs
# infra/production/codebuild/buildspec.yml (build, push to ECR, deploy to EKS).
# Resources in this file, top to bottom: GitHub connection, artifact bucket, CodeBuild role and project,
# then the CodePipeline role and pipeline.

locals {
  github_repository = "itsfaheem86/medigrant-platform"
  # The five images the buildspec builds and pushes. Each one must match a repository in main.tf (aws_ecr_repository.images).
  ecr_repositories = ["medigrant-api", "medigrant-migrate", "medigrant-payments", "medigrant-notifications", "medigrant-notifications-migrate"]
}

# Looks up the AWS account ID. It is used to build names and ARNs that include the account.
data "aws_caller_identity" "pipeline" {}

# The GitHub connection. Created in PENDING state: open the AWS console (Developer Tools > Connections), pick it, and
# choose "Update pending connection" to authorize GitHub. The pipeline cannot pull code until that is done.
resource "aws_codestarconnections_connection" "github" {
  name          = "medigrant-github"
  provider_type = "GitHub"
}

# Holds the files passed between pipeline stages (the source zip, then the build output). Force destroy lets
# terraform destroy empty it first.
resource "aws_s3_bucket" "pipeline_artifacts" {
  bucket        = "medigrant-pipeline-artifacts-${data.aws_caller_identity.pipeline.account_id}"
  force_destroy = true
}

# Blocks all public access to the artifact bucket.
resource "aws_s3_bucket_public_access_block" "pipeline_artifacts" {
  bucket                  = aws_s3_bucket.pipeline_artifacts.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ---- CodeBuild role: push images, read the cluster, write logs and artifacts ----

# Trust policy: only the CodeBuild service may assume the build role.
data "aws_iam_policy_document" "codebuild_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["codebuild.amazonaws.com"]
    }
  }
}

# The role the build runs as.
resource "aws_iam_role" "codebuild" {
  name               = "${var.cluster_name}-backend-codebuild"
  assume_role_policy = data.aws_iam_policy_document.codebuild_assume.json
}

# What the build may do. Grouped by statement: ECR login, ECR push (only these five repositories), read the EKS
# cluster, write logs, and read and write the artifact bucket.
data "aws_iam_policy_document" "codebuild" {
  # GetAuthorizationToken has no resource-level permissions, so it must use "*".
  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }
  # Push and pull limited to the five backend repositories.
  statement {
    sid = "EcrPush"
    actions = [
      "ecr:BatchCheckLayerAvailability", "ecr:CompleteLayerUpload", "ecr:InitiateLayerUpload",
      "ecr:PutImage", "ecr:UploadLayerPart", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer",
    ]
    resources = [for n in local.ecr_repositories : "arn:aws:ecr:${var.region}:${data.aws_caller_identity.pipeline.account_id}:repository/${n}"]
  }
  # Lets the build read the cluster's endpoint and certificate, which `aws eks update-kubeconfig` needs.
  statement {
    sid       = "ClusterAccess"
    actions   = ["eks:DescribeCluster"]
    resources = [module.eks.cluster_arn]
  }
  # Build logs go to the CloudWatch log group defined below.
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["*"]
  }
  # Read and write the pipeline artifact bucket.
  statement {
    sid       = "Artifacts"
    actions   = ["s3:GetObject", "s3:GetObjectVersion", "s3:PutObject", "s3:GetBucketLocation", "s3:ListBucket"]
    resources = [aws_s3_bucket.pipeline_artifacts.arn, "${aws_s3_bucket.pipeline_artifacts.arn}/*"]
  }
}

# Attaches the policy above to the build role as an inline policy.
resource "aws_iam_role_policy" "codebuild" {
  name   = "backend-deploy"
  role   = aws_iam_role.codebuild.id
  policy = data.aws_iam_policy_document.codebuild.json
}

# The build role is a cluster admin, so the deploy step can apply the manifests and run the migrations.
# The entry below maps the IAM role to a Kubernetes identity. The policy association grants it cluster-admin rights.
# Note: this is broad. A narrower policy would work if the deploy only touches the medigrant namespace.
resource "aws_eks_access_entry" "codebuild" {
  cluster_name  = module.eks.cluster_name
  principal_arn = aws_iam_role.codebuild.arn
  type          = "STANDARD"
}

# Gives the access entry above the EKS managed "cluster admin" policy, across the whole cluster.
resource "aws_eks_access_policy_association" "codebuild" {
  cluster_name  = module.eks.cluster_name
  principal_arn = aws_iam_role.codebuild.arn
  policy_arn    = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
  access_scope {
    type = "cluster"
  }
  depends_on = [aws_eks_access_entry.codebuild]
}

# Log group for build output. Logs are kept for 30 days.
resource "aws_cloudwatch_log_group" "backend_build" {
  name              = "/codebuild/medigrant-backend"
  retention_in_days = 30
}

# The CodeBuild project. It runs buildspec.yml from the repo, on a medium Linux box with Docker enabled.
resource "aws_codebuild_project" "backend" {
  name          = "medigrant-backend"
  service_role  = aws_iam_role.codebuild.arn
  build_timeout = 60 # minutes

  # The source is whatever CodePipeline passes in. buildspec.yml is read from that source.
  source {
    type      = "CODEPIPELINE"
    buildspec = "infra/production/codebuild/buildspec.yml"
  }

  # The build output goes back to CodePipeline. Nothing else is stored here.
  artifacts {
    type = "CODEPIPELINE"
  }

  environment {
    compute_type                = "BUILD_GENERAL1_MEDIUM"
    image                       = "aws/codebuild/standard:7.0"
    type                        = "LINUX_CONTAINER"
    image_pull_credentials_type = "CODEBUILD"
    privileged_mode             = true # Docker builds need it

    # Values the buildspec reads from the environment ($AWS_DEFAULT_REGION, $CLUSTER_NAME, $ECR_REGISTRY).
    environment_variable {
      name  = "AWS_DEFAULT_REGION"
      value = var.region
    }
    environment_variable {
      name  = "CLUSTER_NAME"
      value = module.eks.cluster_name
    }
    environment_variable {
      name  = "ECR_REGISTRY"
      value = "${data.aws_caller_identity.pipeline.account_id}.dkr.ecr.${var.region}.amazonaws.com"
    }
  }

  logs_config {
    cloudwatch_logs {
      group_name = aws_cloudwatch_log_group.backend_build.name
    }
  }
}

# ---- CodePipeline ----

# Trust policy: only the CodePipeline service may assume the pipeline role.
data "aws_iam_policy_document" "pipeline_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["codepipeline.amazonaws.com"]
    }
  }
}

# The role the pipeline runs as.
resource "aws_iam_role" "pipeline" {
  name               = "${var.cluster_name}-backend-pipeline"
  assume_role_policy = data.aws_iam_policy_document.pipeline_assume.json
}

# What the pipeline may do: use the GitHub connection, start and watch the build, and use the artifact bucket.
data "aws_iam_policy_document" "pipeline" {
  statement {
    actions   = ["codestar-connections:UseConnection"]
    resources = [aws_codestarconnections_connection.github.arn]
  }
  statement {
    actions   = ["codebuild:BatchGetBuilds", "codebuild:StartBuild"]
    resources = [aws_codebuild_project.backend.arn]
  }
  statement {
    actions   = ["s3:GetObject", "s3:GetObjectVersion", "s3:PutObject", "s3:GetBucketVersioning", "s3:ListBucket", "s3:GetBucketLocation"]
    resources = [aws_s3_bucket.pipeline_artifacts.arn, "${aws_s3_bucket.pipeline_artifacts.arn}/*"]
  }
}

# Attaches the policy above to the pipeline role as an inline policy.
resource "aws_iam_role_policy" "pipeline" {
  name   = "backend-pipeline"
  role   = aws_iam_role.pipeline.id
  policy = data.aws_iam_policy_document.pipeline.json
}

# The pipeline. V2 type supports tag triggers and variables. Two stages: Source pulls the code, and BuildAndDeploy
# runs the CodeBuild project.
resource "aws_codepipeline" "backend" {
  name          = "medigrant-backend"
  role_arn      = aws_iam_role.pipeline.arn
  pipeline_type = "V2"

  artifact_store {
    location = aws_s3_bucket.pipeline_artifacts.bucket
    type     = "S3"
  }

  # Runs when a backend-v* tag is pushed, the same as the admin, chat and patient releases.
  trigger {
    provider_type = "CodeStarSourceConnection"
    git_configuration {
      source_action_name = "Source"
      push {
        tags {
          includes = ["backend-v*"]
        }
      }
    }
  }

  # Stage 1: download the repo from GitHub at the tagged commit, and pass it on as a zip.
  stage {
    name = "Source"
    action {
      name             = "Source"
      category         = "Source"
      owner            = "AWS"
      provider         = "CodeStarSourceConnection"
      version          = "1"
      output_artifacts = ["source"]
      configuration = {
        ConnectionArn        = aws_codestarconnections_connection.github.arn
        FullRepositoryId     = local.github_repository
        BranchName           = "dev"
        DetectChanges        = "false" # Tag triggers decide when to run, so branch changes do not start the pipeline.
        OutputArtifactFormat = "CODE_ZIP"
      }
    }
  }

  # Stage 2: run the CodeBuild project on the source zip. It builds the images, pushes them, and deploys to EKS.
  stage {
    name = "BuildAndDeploy"
    action {
      name             = "BuildAndDeploy"
      category         = "Build"
      owner            = "AWS"
      provider         = "CodeBuild"
      version          = "1"
      input_artifacts  = ["source"]
      output_artifacts = ["built"]
      configuration = {
        ProjectName = aws_codebuild_project.backend.name
      }
    }
  }
}
