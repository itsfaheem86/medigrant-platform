# SQS queues for async work. Each service publishes or reads these queues; see iam.tf for who may do what.
# Every main queue has a dead-letter queue (DLQ). A message that fails maxReceiveCount (5) times moves there. Nothing
# is deleted from a DLQ automatically, so someone has to look at the messages and decide what to do.
#
# Queues:
#   notifications: API and payments publish email requests; the notifications worker sends them through SES.
#   billing:       payments publishes subscription/payment changes; the API keeps its copy up to date.
#   access:        the API publishes access changes (removed people, suspended hospitals); payments applies them.

# ---- Notifications ----

# DLQ for the notifications queue. Keeps failed messages for the maximum 14 days.
resource "aws_sqs_queue" "notifications_dlq" {
  name                      = "${var.cluster_name}-notifications-dlq"
  message_retention_seconds = 1209600 # 14 days, the maximum
  sqs_managed_sse_enabled   = true    # Encrypted at rest with an SQS-managed key.
}

# Main notifications queue.
resource "aws_sqs_queue" "notifications" {
  name                       = "${var.cluster_name}-notifications"
  visibility_timeout_seconds = 60  # How long a message stays hidden after a worker receives it.
  message_retention_seconds  = 345600 # 4 days. Long enough to ride out a worker outage
  receive_wait_time_seconds  = 20     # long polling
  sqs_managed_sse_enabled    = true

  # After 5 failed receives, the message goes to the DLQ above.
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.notifications_dlq.arn
    maxReceiveCount     = 5
  })
}

# ---- Billing ----
# Billing changes from the payments service. The API reads this queue and keeps its copy of subscriptions and payments up
# to date. Same dead-letter rule as the notifications queue.

# DLQ for the billing queue.
resource "aws_sqs_queue" "billing_dlq" {
  name                      = "${var.cluster_name}-billing-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}

# Main billing queue.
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

# ---- Access ----
# Access changes from the API: a removed person's sessions, and a suspended hospital. The payments service reads this queue.

# DLQ for the access queue.
resource "aws_sqs_queue" "access_dlq" {
  name                      = "${var.cluster_name}-access-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}

# Main access queue.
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
