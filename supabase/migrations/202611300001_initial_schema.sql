-- MacroTrack initial schema
-- Run this migration in the Supabase SQL Editor or with the Supabase CLI.

create table if not exists public.food_entries (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  portion text not null,
  calories numeric(10, 2) not null default 0 check (calories >= 0),
  protein numeric(10, 2) not null default 0 check (protein >= 0),
  carbs numeric(10, 2) not null default 0 check (carbs >= 0),
  fat numeric(10, 2) not null default 0 check (fat >= 0),
  meal text not null check (meal in ('Café da manhã', 'Almoço', 'Lanche', 'Jantar')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists food_entries_user_created_idx
  on public.food_entries (user_id, created_at desc);

alter table public.food_entries enable row level security;

drop policy if exists "Users can read their own food entries" on public.food_entries;
create policy "Users can read their own food entries"
  on public.food_entries for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own food entries" on public.food_entries;
create policy "Users can insert their own food entries"
  on public.food_entries for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own food entries" on public.food_entries;
create policy "Users can update their own food entries"
  on public.food_entries for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own food entries" on public.food_entries;
create policy "Users can delete their own food entries"
  on public.food_entries for delete
  to authenticated
  using (auth.uid() = user_id);

comment on table public.food_entries is
  'Food diary entries. Each authenticated user can access only their own rows.';
