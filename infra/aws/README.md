# fit-coach v2 on AWS

Terraform for the AWS side of v2. The app stays on Vercel; AWS runs the daily maintenance jobs.

```
EventBridge Scheduler (daily, UTC)
  -> Lambda maintenance-fanout   GET  /api/jobs/users
  -> SQS maintenance (one message per user, DLQ after 3 tries)
  -> Lambda maintenance-worker   POST /api/jobs/maintenance {userId, runDate}
```

The app runs each user once per `runDate` (write ledger key `job:maintenance:<runDate>`), so a repeated message or a second trigger is a no-op.

## Stacks

- `state/`: the S3 bucket for Terraform state (versioned, encrypted, private). Local state, applied once.
- `jobs/`: queue, DLQ, both Lambdas, the schedule, IAM roles and the SSM parameter for the shared secret. State in the `state/` bucket, S3 lockfile.

## First apply

1. `cd state && terraform init && terraform apply -var state_bucket=<unique name>`
2. `cd ../jobs && cp backend.hcl.example backend.hcl && cp terraform.tfvars.example terraform.tfvars`, fill both.
3. `terraform init -backend-config=backend.hcl && terraform apply`
4. `openssl rand -hex 24`, then put the value in two places:
   - `aws ssm put-parameter --name /fit-coach-v2/jobs-secret --type SecureString --overwrite --value <secret>`
   - `JOBS_SECRET` on the Vercel v2 project (and Infisical `/fit-coach`), then redeploy.
5. Check one run: `aws lambda invoke --function-name fit-coach-v2-maintenance-fanout --payload '{}' /dev/stdout`, then the worker logs.
6. Remove the `crons` entry from `apps/v2/vercel.json` once AWS runs it.

## Cost

Lambda, SQS and Scheduler stay inside the free tier at this volume; logs keep 14 days.
