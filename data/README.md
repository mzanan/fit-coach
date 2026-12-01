# fit-coach v2 analytics

dlt copies `write_changes` (every row change in the app, with before/after) from Neon to Redshift Serverless, staging parquet in S3; dbt builds the models. Neon stays the app database.

```
Neon write_changes --dlt (incremental on id, append)--> S3 staging --COPY--> Redshift raw.write_changes --dbt--> analytics.*
```

## Models

- `stg_write_changes`: the raw rows, plus `row_data` (after, or before for deletes).
- `fct_meal_events`: one row per meal change, with the meal fields.
- `agg_daily_writes`: changes per day, writer (coach, app, mcp, cron), table and operation.
- `coach_meal_reverts`: meals the coach logged that a separate write corrected or deleted within a day.

## Run locally (DuckDB, no AWS)

```
uv sync --group local
SOURCE_DATABASE_URL=<dev Neon URL> uv run python pipeline/write_changes.py
uv run dbt build --project-dir dbt --profiles-dir dbt
```

## Run against AWS

Needs `infra/aws/data` applied. The source role must read every user's rows (the app role is limited by RLS).

```
export SOURCE_DATABASE_URL=<read-only Neon URL>
export PIPELINE_DESTINATION=redshift
export DESTINATION__FILESYSTEM__BUCKET_URL=s3://<staging bucket>
export DESTINATION__REDSHIFT__CREDENTIALS=redshift://fitcoach_admin:<password>@<redshift host>:5439/analytics
export DESTINATION__REDSHIFT__STAGING_IAM_ROLE=<redshift_role_arn output>
uv run python pipeline/write_changes.py
DBT_TARGET=redshift REDSHIFT_HOST=<host> REDSHIFT_USER=fitcoach_admin REDSHIFT_PASSWORD=<password> REDSHIFT_DB=analytics \
  uv run dbt build --project-dir dbt --profiles-dir dbt
```
