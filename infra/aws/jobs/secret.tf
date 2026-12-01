resource "aws_ssm_parameter" "jobs_secret" {
  name        = "/${local.name}/jobs-secret"
  description = "Bearer secret the Lambdas send to /api/jobs/*; same value as JOBS_SECRET on Vercel. Set it with aws ssm put-parameter --overwrite."
  type        = "SecureString"
  value       = "set-me-outside-terraform"

  lifecycle {
    ignore_changes = [value]
  }
}
