output "queue_url" {
  value = aws_sqs_queue.maintenance.url
}

output "dlq_url" {
  value = aws_sqs_queue.maintenance_dlq.url
}

output "fanout_function" {
  value = aws_lambda_function.fanout.function_name
}

output "jobs_secret_parameter" {
  value = aws_ssm_parameter.jobs_secret.name
}
