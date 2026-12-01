select
  cast(created_at at time zone 'UTC' as date) as change_date,
  source,
  table_name,
  op,
  count(*) as changes,
  count(distinct user_id) as users
from {{ ref('stg_write_changes') }}
group by 1, 2, 3, 4
