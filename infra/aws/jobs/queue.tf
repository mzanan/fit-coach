resource "aws_sqs_queue" "maintenance_dlq" {
  name                      = "${local.name}-maintenance-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
}

resource "aws_sqs_queue" "maintenance" {
  name                       = "${local.name}-maintenance"
  visibility_timeout_seconds = 360
  message_retention_seconds  = 86400
  sqs_managed_sse_enabled    = true
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.maintenance_dlq.arn
    maxReceiveCount     = 3
  })
}

resource "aws_sqs_queue_redrive_allow_policy" "maintenance_dlq" {
  queue_url = aws_sqs_queue.maintenance_dlq.id
  redrive_allow_policy = jsonencode({
    redrivePermission = "byQueue"
    sourceQueueArns   = [aws_sqs_queue.maintenance.arn]
  })
}
