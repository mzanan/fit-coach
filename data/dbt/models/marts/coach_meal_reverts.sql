with coach_inserts as (
  select meal_id, user_id, ledger_id, meal_name, created_at
  from {{ ref('fct_meal_events') }}
  where source = 'coach' and op = 'insert'
),

later_fixes as (
  select meal_id, op, source, created_at, ledger_id
  from {{ ref('fct_meal_events') }}
  where op in ('update', 'delete')
)

select
  i.user_id,
  i.meal_id,
  i.meal_name,
  i.created_at as logged_at,
  f.op as fixed_by_op,
  f.source as fixed_by_source,
  f.created_at as fixed_at
from coach_inserts as i
join later_fixes as f
  on f.meal_id = i.meal_id
  and f.created_at > i.created_at
  and f.created_at <= i.created_at + interval '1 day'
  and (f.ledger_id is null or i.ledger_id is null or f.ledger_id <> i.ledger_id)
