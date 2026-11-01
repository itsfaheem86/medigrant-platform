# Role for the API pods. EKS exchanges the pod's service account token for these permissions (IRSA),
# so no access keys are stored in .env, Kubernetes secrets, or Terraform state.

data "aws_iam_policy_document" "api_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [module.eks.oidc_provider_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${module.eks.oidc_provider}:sub"
      values   = ["system:serviceaccount:${var.api_namespace}:${var.api_service_account}"]
    }

    condition {
      test     = "StringEquals"
      variable = "${module.eks.oidc_provider}:aud"
      values   = ["sts.amazonaws.com"]
    }
  }
}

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

resource "aws_iam_role" "api" {
  name               = "${var.cluster_name}-api"
  assume_role_policy = data.aws_iam_policy_document.api_assume.json
}

resource "aws_iam_role_policy" "api" {
  name   = "${var.cluster_name}-api"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api.json
}

# Role for the notifications worker. It reads the queue and sends email through SES. It has no database or
# S3 access; its own database is reached with the connection string in the Kubernetes secret.
data "aws_iam_policy_document" "notifications_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [module.eks.oidc_provider_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${module.eks.oidc_provider}:sub"
      values   = ["system:serviceaccount:${var.notifications_namespace}:${var.notifications_service_account}"]
    }

    condition {
      test     = "StringEquals"
      variable = "${module.eks.oidc_provider}:aud"
      values   = ["sts.amazonaws.com"]
    }
  }
}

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

# Role for the payments service. It holds the Stripe key (in the Kubernetes secret, not here) and publishes to the two
# queues: email for the notifications worker, and billing changes for the API.
data "aws_iam_policy_document" "payments_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [module.eks.oidc_provider_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${module.eks.oidc_provider}:sub"
      values   = ["system:serviceaccount:${var.payments_namespace}:${var.payments_service_account}"]
    }

    condition {
      test     = "StringEquals"
      variable = "${module.eks.oidc_provider}:aud"
      values   = ["sts.amazonaws.com"]
    }
  }
}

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
