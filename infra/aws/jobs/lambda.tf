data "archive_file" "lambda" {
  type        = "zip"
  source_dir  = "${path.module}/lambda"
  output_path = "${path.module}/.build/lambda.zip"
}

resource "aws_cloudwatch_log_group" "fanout" {
  name              = "/aws/lambda/${local.name}-maintenance-fanout"
  retention_in_days = var.log_retention_days
}

resource "aws_cloudwatch_log_group" "worker" {
  name              = "/aws/lambda/${local.name}-maintenance-worker"
  retention_in_days = var.log_retention_days
}

resource "aws_lambda_function" "fanout" {
  function_name    = "${local.name}-maintenance-fanout"
  role             = aws_iam_role.fanout.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "fanout.handler"
  filename         = data.archive_file.lambda.output_path
  source_code_hash = data.archive_file.lambda.output_base64sha256
  timeout          = 60
  memory_size      = 256
  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.fanout.name
  }
  environment {
    variables = {
      APP_URL           = var.app_url
      QUEUE_URL         = aws_sqs_queue.maintenance.url
      JOBS_SECRET_PARAM = aws_ssm_parameter.jobs_secret.name
    }
  }
}

resource "aws_lambda_function" "worker" {
  function_name    = "${local.name}-maintenance-worker"
  role             = aws_iam_role.worker.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "worker.handler"
  filename         = data.archive_file.lambda.output_path
  source_code_hash = data.archive_file.lambda.output_base64sha256
  timeout          = 60
  memory_size      = 256
  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.worker.name
  }
  environment {
    variables = {
      APP_URL           = var.app_url
      JOBS_SECRET_PARAM = aws_ssm_parameter.jobs_secret.name
    }
  }
}

resource "aws_lambda_event_source_mapping" "worker" {
  event_source_arn        = aws_sqs_queue.maintenance.arn
  function_name           = aws_lambda_function.worker.arn
  batch_size              = 5
  function_response_types = ["ReportBatchItemFailures"]
  scaling_config {
    maximum_concurrency = 2
  }
}
