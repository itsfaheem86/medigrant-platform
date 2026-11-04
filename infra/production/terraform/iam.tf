# Roles for the services. Each role lets one service read and write only what it needs.
# Pods get these roles through EKS Pod Identity (the pod_identity_association blocks below), so no access keys are
# stored in .env, Kubernetes secrets, or Terraform state.
#
# Note: the header of an earlier version said "IRSA". The code uses Pod Identity. enable_irsa = false in main.tf.
#
# Pattern used throughout this file:
#   1. data "aws_iam_policy_document" "<name>_assume": who may assume the role (the pod identity service).
#   2. resource "aws_iam_role": the role, with that trust policy.
#   3. data "aws_iam_policy_document" "<name>": what the role may do.
#   4. resource "aws_iam_role_policy": attach that policy to the role.
#   5. resource "aws_eks_pod_identity_association": tie a Kubernetes service account to the role.

# ---- API role ----

# Trust policy: the EKS Pod Identity service may assume this role (the sts:TagSession action is required by Pod Identity).
data "aws_iam_policy_document" "api_assume" {
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession"]

    principals {
      type        = "Service"
      identifiers = ["pods.eks.amazonaws.com"]
    }
  }
}

# Permissions for the API.
data "aws_iam_policy_document" "api" {
  # Presigned uploads and downloads for doctor photos and visit attachments. Delete removes rejected uploads.
  statement {
    actions   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject", "s3:GetBucketLocation"]
    resources = ["${aws_s3_bucket.uploads.arn}/*", aws_s3_bucket.uploads.arn]
  }

  # Queues outgoing email for the notifications worker. The API never sends email itself.
  statement {
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.notifications.arn]
  }

  # Publishes access changes (new hospitals, revoked sessions, suspensions) for the payments service to apply.
  statement {
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.access.arn]
  }

  # Reads billing changes from the payments service, to keep its copy of subscriptions and payments up to date.
  statement {
    actions   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes", "sqs:ChangeMessageVisibility"]
    resources = [aws_sqs_queue.billing.arn]
  }

  # Titan embeddings for the assistant's Q&A retrieval. Foundation model ARNs have no account ID.
  statement {
    actions   = ["bedrock:InvokeModel"]
    resources = ["arn:aws:bedrock:*::foundation-model/amazon.titan-embed-text-v2:0"]
  }
}

# Dev-only user so the API can run on a laptop against the real bucket. Terraform does not create an access
# key, because a key secret would be stored in state. Create the key with the command in the README steps.
resource "aws_iam_user" "dev_s3" {
  name = "${var.cluster_name}-dev"
}

# Same S3 and Bedrock permissions as the API role, for a laptop. Not used in production.
resource "aws_iam_user_policy" "dev_s3" {
  name = "${var.cluster_name}-dev"
  user = aws_iam_user.dev_s3.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject", "s3:GetBucketLocation"]
      Resource = ["${aws_s3_bucket.uploads.arn}/*", aws_s3_bucket.uploads.arn]
      }, {
      # Titan embeddings for Q&A retrieval, local development only.
      Effect   = "Allow"
      Action   = ["bedrock:InvokeModel"]
      Resource = ["arn:aws:bedrock:${var.region}::foundation-model/amazon.titan-embed-text-v2:0"]
    }]
  })
}

# The API role itself.
resource "aws_iam_role" "api" {
  name               = "${var.cluster_name}-api"
  assume_role_policy = data.aws_iam_policy_document.api_assume.json
}

# Attaches the API permissions to the role.
resource "aws_iam_role_policy" "api" {
  name   = "${var.cluster_name}-api"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api.json
}

# ---- Notifications worker role ----

# Trust policy, the same shape as the API's: the Pod Identity service may assume it.
# Role for the notifications worker. It reads the queue and sends email through SES. It has no database or
# S3 access; its own database is reached with the connection string in the Kubernetes secret.
data "aws_iam_policy_document" "notifications_assume" {
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession"]

    principals {
      type        = "Service"
      identifiers = ["pods.eks.amazonaws.com"]
    }
  }
}

# Read the notifications queue, and send email through SES. SES is limited to the one verified identity.
data "aws_iam_policy_document" "notifications" {
  statement {
    actions   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes", "sqs:ChangeMessageVisibility"]
    resources = [aws_sqs_queue.notifications.arn]
  }

  statement {
    actions   = ["ses:SendEmail", "ses:SendRawEmail"]
    resources = ["arn:aws:ses:${var.ses_region}:${data.aws_caller_identity.current.account_id}:identity/${var.ses_domain}"]
  }
}

resource "aws_iam_role" "notifications" {
  name               = "${var.cluster_name}-notifications"
  assume_role_policy = data.aws_iam_policy_document.notifications_assume.json
}

resource "aws_iam_role_policy" "notifications" {
  name   = "${var.cluster_name}-notifications"
  role   = aws_iam_role.notifications.id
  policy = data.aws_iam_policy_document.notifications.json
}

# ---- Payments service role ----

# Trust policy for the payments service, same pattern as the others.
# Role for the payments service. It holds the Stripe key (in the Kubernetes secret, not here) and publishes to the two
# queues: email for the notifications worker, and billing changes for the API.
data "aws_iam_policy_document" "payments_assume" {
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession"]

    principals {
      type        = "Service"
      identifiers = ["pods.eks.amazonaws.com"]
    }
  }
}

# Send to the notifications and billing queues, and read the access queue.
data "aws_iam_policy_document" "payments" {
  statement {
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.notifications.arn, aws_sqs_queue.billing.arn]
  }

  # Reads access changes from the API.
  statement {
    actions   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes", "sqs:ChangeMessageVisibility"]
    resources = [aws_sqs_queue.access.arn]
  }
}

resource "aws_iam_role" "payments" {
  name               = "${var.cluster_name}-payments"
  assume_role_policy = data.aws_iam_policy_document.payments_assume.json
}

resource "aws_iam_role_policy" "payments" {
  name   = "${var.cluster_name}-payments"
  role   = aws_iam_role.payments.id
  policy = data.aws_iam_policy_document.payments.json
}

# ---- Pod Identity bindings ----
# Binds each service's Kubernetes service account to its role, so its pods get these permissions.
# The namespace and service account must match the manifests in infra/production/k8s/.

resource "aws_eks_pod_identity_association" "api" {
  cluster_name    = module.eks.cluster_name
  namespace       = var.api_namespace
  service_account = var.api_service_account
  role_arn        = aws_iam_role.api.arn
}

resource "aws_eks_pod_identity_association" "notifications" {
  cluster_name    = module.eks.cluster_name
  namespace       = var.notifications_namespace
  service_account = var.notifications_service_account
  role_arn        = aws_iam_role.notifications.arn
}

resource "aws_eks_pod_identity_association" "payments" {
  cluster_name    = module.eks.cluster_name
  namespace       = var.payments_namespace
  service_account = var.payments_service_account
  role_arn        = aws_iam_role.payments.arn
}

# ---- AWS Load Balancer Controller ----
# AWS Load Balancer Controller: creates the ALB for the ingress. Its permissions are AWS's published policy.
# This role is for the controller pod that runs in kube-system. The policy JSON is in lb-controller-policy.json.

# Trust policy: the Pod Identity service may assume it.
data "aws_iam_policy_document" "lb_controller_assume" {
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession"]

    principals {
      type        = "Service"
      identifiers = ["pods.eks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lb_controller" {
  name               = "${var.cluster_name}-lb-controller"
  assume_role_policy = data.aws_iam_policy_document.lb_controller_assume.json
}

# The published permissions for the controller, read from a JSON file next to this one.
resource "aws_iam_role_policy" "lb_controller" {
  name   = "lb-controller"
  role   = aws_iam_role.lb_controller.id
  policy = file("${path.module}/lb-controller-policy.json")
}

# Binds the controller's service account in kube-system to the role.
resource "aws_eks_pod_identity_association" "lb_controller" {
  cluster_name    = module.eks.cluster_name
  namespace       = "kube-system"
  service_account = "aws-load-balancer-controller"
  role_arn        = aws_iam_role.lb_controller.arn
}
