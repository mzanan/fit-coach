data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}

resource "aws_security_group" "redshift" {
  name        = "${local.name}-redshift"
  description = "Redshift Serverless access for dlt and dbt"
  vpc_id      = data.aws_vpc.default.id
}

resource "aws_vpc_security_group_ingress_rule" "redshift" {
  for_each          = toset(var.allowed_cidrs)
  security_group_id = aws_security_group.redshift.id
  cidr_ipv4         = each.value
  from_port         = 5439
  to_port           = 5439
  ip_protocol       = "tcp"
}

data "aws_iam_policy_document" "redshift_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["redshift.amazonaws.com", "redshift-serverless.amazonaws.com"]
    }
  }
}

data "aws_iam_policy_document" "redshift_s3" {
  statement {
    actions   = ["s3:GetObject", "s3:ListBucket", "s3:GetBucketLocation"]
    resources = [aws_s3_bucket.staging.arn, "${aws_s3_bucket.staging.arn}/*"]
  }
}

resource "aws_iam_role" "redshift" {
  name               = "${local.name}-redshift-s3"
  assume_role_policy = data.aws_iam_policy_document.redshift_assume.json
}

resource "aws_iam_role_policy" "redshift" {
  role   = aws_iam_role.redshift.id
  policy = data.aws_iam_policy_document.redshift_s3.json
}

resource "aws_redshiftserverless_namespace" "this" {
  namespace_name       = local.name
  db_name              = "analytics"
  admin_username       = "fitcoach_admin"
  admin_user_password  = var.admin_password
  iam_roles            = [aws_iam_role.redshift.arn]
  default_iam_role_arn = aws_iam_role.redshift.arn
}

resource "aws_redshiftserverless_workgroup" "this" {
  workgroup_name       = local.name
  namespace_name       = aws_redshiftserverless_namespace.this.namespace_name
  base_capacity        = var.base_capacity
  publicly_accessible  = true
  security_group_ids   = [aws_security_group.redshift.id]
  subnet_ids           = data.aws_subnets.default.ids
  enhanced_vpc_routing = false
}

resource "aws_redshiftserverless_usage_limit" "monthly_rpu_hours" {
  resource_arn  = aws_redshiftserverless_workgroup.this.arn
  usage_type    = "serverless-compute"
  amount        = 60
  period        = "monthly"
  breach_action = "deactivate"
}

output "redshift_host" {
  value = aws_redshiftserverless_workgroup.this.endpoint[0].address
}

output "staging_bucket" {
  value = aws_s3_bucket.staging.id
}

output "redshift_role_arn" {
  value = aws_iam_role.redshift.arn
}
