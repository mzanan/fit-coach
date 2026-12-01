variable "region" {
  type    = string
  default = "ap-southeast-1"
}

variable "app_url" {
  type        = string
  description = "Base URL of the v2 app the Lambdas call, without a trailing slash."
}

variable "maintenance_schedule" {
  type        = string
  default     = "cron(0 0 * * ? *)"
  description = "EventBridge Scheduler expression for the daily maintenance fan-out, in UTC."
}

variable "log_retention_days" {
  type    = number
  default = 14
}
