# Notification queue. The API publishes an email request here, and the notifications worker reads it. A message that
# fails 5 times moves to the dead-letter queue, where it waits for someone to look at it. Nothing is deleted there.

resource "aws_sqs_queue" "notifications_dlq" {
  name                      = "${var.cluster_name}-notifications-dlq"
  message_retention_seconds = 1209600 # 14 days, the maximum
  sqs_managed_sse_enabled   = true
}

resource "aws_sqs_queue" "notifications" {
  name                       = "${var.cluster_name}-notifications"
  visibility_timeout_seconds = 60
  message_retention_seconds  = 345600 # 4 days. Long enough to ride out a worker outage
  receive_wait_time_seconds  = 20     # long polling
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.notifications_dlq.arn
    maxReceiveCount     = 5
  })
}

# Billing changes from the payments service. The API reads this queue and keeps its copy of subscriptions and payments up
# to date. Same dead-letter rule as the notifications queue.
resource "aws_sqs_queue" "billing_dlq" {
  name                      = "${var.cluster_name}-billing-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}

resource "aws_sqs_queue" "billing" {
  name                       = "${var.cluster_name}-billing"
  visibility_timeout_seconds = 60
  message_retention_seconds  = 345600
  receive_wait_time_seconds  = 20
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.billing_dlq.arn
    maxReceiveCount     = 5
  })
}

# Access changes from the API: a removed person's sessions, and a suspended hospital. The payments service reads this queue.
resource "aws_sqs_queue" "access_dlq" {
  name                      = "${var.cluster_name}-access-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}

resource "aws_sqs_queue" "access" {
  name                       = "${var.cluster_name}-access"
  visibility_timeout_seconds = 60
  message_retention_seconds  = 345600
  receive_wait_time_seconds  = 20
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.access_dlq.arn
    maxReceiveCount     = 5
  })
}
