terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
  backend "s3" {
    key          = "fit-coach-v2/data.tfstate"
    use_lockfile = true
    encrypt      = true
  }
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { project = "fit-coach", app = "v2", managed_by = "terraform" }
  }
}

locals {
  name = "fit-coach-v2"
}

variable "region" {
  type    = string
  default = "ap-southeast-1"
}

variable "staging_bucket" {
  type        = string
  description = "Globally unique name for the bucket dlt stages parquet files in before Redshift loads them."
}

variable "admin_password" {
  type        = string
  sensitive   = true
  description = "Redshift admin password (kept out of Secrets Manager to avoid its monthly fee; stored in the encrypted state bucket)."
}

variable "allowed_cidrs" {
  type        = list(string)
  description = "CIDRs allowed to reach Redshift on 5439, e.g. the IP that runs dlt and dbt."
}

variable "base_capacity" {
  type        = number
  default     = 4
  description = "Redshift Serverless base RPUs; billed only while queries run."
}
