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
  receive_wait_time_seconds  = 20      # long polling
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.notifications_dlq.arn
    maxReceiveCount     = 5
  })
}
