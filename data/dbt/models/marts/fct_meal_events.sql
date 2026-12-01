select
  change_id,
  ledger_id,
  user_id,
  source,
  op,
  row_id as meal_id,
  {{ json_text('row_data', 'logical_day') }} as logical_day,
  {{ json_text('row_data', 'category') }} as category,
  {{ json_text('row_data', 'name') }} as meal_name,
  {{ json_text('row_data', 'catalog_item_id') }} is null as estimated,
  cast({{ json_text('row_data', 'protein_g') }} as double precision) as protein_g,
  cast({{ json_text('row_data', 'fat_g') }} as double precision) as fat_g,
  cast({{ json_text('row_data', 'carbs_g') }} as double precision) as carbs_g,
  created_at
from {{ ref('stg_write_changes') }}
where table_name = 'meals'
