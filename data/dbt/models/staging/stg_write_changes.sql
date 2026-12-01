select
  id as change_id,
  ledger_id,
  user_id,
  source,
  table_name,
  op,
  row_id,
  before,
  after,
  coalesce(after, before) as row_data,
  created_at
from {{ source('raw', 'write_changes') }}
