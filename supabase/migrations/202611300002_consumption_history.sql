-- Add a real consumption timestamp to support daily, weekly and monthly history.
-- Existing records remain NULL because their actual consumption date is unknown.
alter table public.food_entries
  add column if not exists consumed_at timestamptz;

create index if not exists food_entries_user_consumed_idx
  on public.food_entries (user_id, consumed_at desc)
  where consumed_at is not null;

comment on column public.food_entries.consumed_at is
  'Actual food consumption date and time. NULL means the date is unknown and must not be inferred.';
