# CloudWatch logs for the cluster. The amazon-cloudwatch-observability add-on runs the CloudWatch agent and Fluent Bit on each
# node, which ship every pod's stdout (api, payments, notifications, ...) to CloudWatch. Container Insights writes to the
# log groups below, so they are created here with a retention limit.
#
# Identity: the add-on's pods use EKS Pod Identity like the services do, so no OIDC provider is needed.
#
# Resources, top to bottom: role and policy for the agent, two Pod Identity bindings (agent and Fluent Bit share one
# role), the add-on itself, then the log groups.

locals {
  observability_namespace = "amazon-cloudwatch"
  log_retention_days      = 14 # Container Insights logs are deleted after two weeks.
}

# Trust policy: the Pod Identity service may assume the agent role.
data "aws_iam_policy_document" "cloudwatch_agent_assume" {
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession"]
    principals {
      type        = "Service"
      identifiers = ["pods.eks.amazonaws.com"]
    }
  }
}

# Role for the CloudWatch agent and Fluent Bit.
resource "aws_iam_role" "cloudwatch_agent" {
  name               = "${var.cluster_name}-cloudwatch-agent"
  assume_role_policy = data.aws_iam_policy_document.cloudwatch_agent_assume.json
}

# AWS's managed policy for the agent: write logs and metrics, and read the cluster's instance metadata.
resource "aws_iam_role_policy_attachment" "cloudwatch_agent" {
  role       = aws_iam_role.cloudwatch_agent.name
  policy_arn = "arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy"
}

# Binds the agent's service account in the amazon-cloudwatch namespace to the role.
resource "aws_eks_pod_identity_association" "cloudwatch_agent" {
  cluster_name    = module.eks.cluster_name
  namespace       = local.observability_namespace
  service_account = "cloudwatch-agent"
  role_arn        = aws_iam_role.cloudwatch_agent.arn
}

# Binds Fluent Bit's service account to the same role.
resource "aws_eks_pod_identity_association" "fluent_bit" {
  cluster_name    = module.eks.cluster_name
  namespace       = local.observability_namespace
  service_account = "fluent-bit"
  role_arn        = aws_iam_role.cloudwatch_agent.arn
}

# Looks up the newest add-on version that works with this cluster's Kubernetes version.
data "aws_eks_addon_version" "cloudwatch" {
  addon_name         = "amazon-cloudwatch-observability"
  kubernetes_version = module.eks.cluster_version
  most_recent        = true
}

# Installs the add-on. OVERWRITE replaces any conflicting settings already on the cluster.
# depends_on makes Terraform create the Pod Identity bindings first, so the pods can get credentials as soon as they start.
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
# The four groups are: application (pod logs), dataplane (Kubernetes components), host (nodes), performance (metrics).
resource "aws_cloudwatch_log_group" "container_insights" {
  for_each          = toset(["application", "dataplane", "host", "performance"])
  name              = "/aws/containerinsights/${module.eks.cluster_name}/${each.key}"
  retention_in_days = local.log_retention_days
}
