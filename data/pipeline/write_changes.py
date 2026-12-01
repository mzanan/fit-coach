import os

import dlt
from dlt.sources.sql_database import sql_table

PIPELINE_NAME = "fit_coach_v2"
DATASET = "raw"


def write_changes():
    return sql_table(
        credentials=os.environ["SOURCE_DATABASE_URL"],
        table="write_changes",
        incremental=dlt.sources.incremental("id"),
        primary_key="id",
        write_disposition="append",
    )


def run() -> None:
    destination = os.environ.get("PIPELINE_DESTINATION", "duckdb")
    staging = "filesystem" if destination == "redshift" else None
    pipeline = dlt.pipeline(
        pipeline_name=PIPELINE_NAME,
        destination=destination,
        staging=staging,
        dataset_name=DATASET,
    )
    print(pipeline.run(write_changes()))


if __name__ == "__main__":
    run()
