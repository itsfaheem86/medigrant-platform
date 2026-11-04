# CloudWatch logs for the cluster. The amazon-cloudwatch-observability add-on runs the CloudWatch agent and Fluent Bit on each
# node, which ship every pod's stdout (api, payments, notifications, ...) to CloudWatch. Container Insights writes to the
# log groups below, so they are created here with a retention limit.
#
# Identity: the add-on's pods use EKS Pod Identity like the services do, so no OIDC provider is needed.

locals {
  observability_namespace = "amazon-cloudwatch"
  log_retention_days      = 14
}

data "aws_iam_policy_document" "cloudwatch_agent_assume" {
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession"]
    principals {
      type        = "Service"
      identifiers = ["pods.eks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "cloudwatch_agent" {
  name               = "${var.cluster_name}-cloudwatch-agent"
  assume_role_policy = data.aws_iam_policy_document.cloudwatch_agent_assume.json
}

# AWS's managed policy for the agent: write logs and metrics, and read the cluster's instance metadata.
resource "aws_iam_role_policy_attachment" "cloudwatch_agent" {
  role       = aws_iam_role.cloudwatch_agent.name
  policy_arn = "arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy"
}

resource "aws_eks_pod_identity_association" "cloudwatch_agent" {
  cluster_name    = module.eks.cluster_name
  namespace       = local.observability_namespace
  service_account = "cloudwatch-agent"
  role_arn        = aws_iam_role.cloudwatch_agent.arn
}

resource "aws_eks_pod_identity_association" "fluent_bit" {
  cluster_name    = module.eks.cluster_name
  namespace       = local.observability_namespace
  service_account = "fluent-bit"
  role_arn        = aws_iam_role.cloudwatch_agent.arn
}

data "aws_eks_addon_version" "cloudwatch" {
  addon_name         = "amazon-cloudwatch-observability"
  kubernetes_version = module.eks.cluster_version
  most_recent        = true
}

resource "aws_eks_addon" "cloudwatch" {
  cluster_name                = module.eks.cluster_name
  addon_name                  = "amazon-cloudwatch-observability"
  addon_version               = data.aws_eks_addon_version.cloudwatch.version
  resolve_conflicts_on_create = "OVERWRITE"
  resolve_conflicts_on_update = "OVERWRITE"

  depends_on = [
    aws_eks_pod_identity_association.cloudwatch_agent,
    aws_eks_pod_identity_association.fluent_bit,
  ]
}

# Container Insights log groups. Created here so they get a retention limit; the agent writes into them.
resource "aws_cloudwatch_log_group" "container_insights" {
  for_each          = toset(["application", "dataplane", "host", "performance"])
  name              = "/aws/containerinsights/${module.eks.cluster_name}/${each.key}"
  retention_in_days = local.log_retention_days
}
