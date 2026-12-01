-- Activity history and integration connection metadata.
-- OAuth tokens and provider secrets must never be stored in client-readable rows.
create table if not exists public.activity_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('manual', 'hevy', 'wellhub', 'health_connect', 'apple_health')),
  external_id text,
  activity_type text not null,
  title text not null,
  occurred_at timestamptz not null,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  distance_meters numeric(12, 2) check (distance_meters is null or distance_meters >= 0),
  calories numeric(10, 2) check (calories is null or calories >= 0),
  steps integer check (steps is null or steps >= 0),
  volume_kg numeric(12, 2) check (volume_kg is null or volume_kg >= 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source, external_id)
);

create index if not exists activity_entries_user_occurred_idx
  on public.activity_entries (user_id, occurred_at desc);

alter table public.activity_entries enable row level security;

drop policy if exists "Users can read their own activity entries" on public.activity_entries;
create policy "Users can read their own activity entries"
  on public.activity_entries for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own activity entries" on public.activity_entries;
create policy "Users can insert their own activity entries"
  on public.activity_entries for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own activity entries" on public.activity_entries;
create policy "Users can update their own activity entries"
  on public.activity_entries for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own activity entries" on public.activity_entries;
create policy "Users can delete their own activity entries"
  on public.activity_entries for delete to authenticated
  using (auth.uid() = user_id);

create table if not exists public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('hevy', 'wellhub', 'health_connect', 'apple_health')),
  status text not null default 'disconnected' check (status in ('connected', 'disconnected', 'pending', 'error')),
  account_label text,
  connected_at timestamptz,
  last_sync_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create index if not exists integration_connections_user_idx
  on public.integration_connections (user_id);

alter table public.integration_connections enable row level security;

drop policy if exists "Users can read their own integration connections" on public.integration_connections;
create policy "Users can read their own integration connections"
  on public.integration_connections for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own integration connections" on public.integration_connections;
create policy "Users can insert their own integration connections"
  on public.integration_connections for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own integration connections" on public.integration_connections;
create policy "Users can update their own integration connections"
  on public.integration_connections for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own integration connections" on public.integration_connections;
create policy "Users can delete their own integration connections"
  on public.integration_connections for delete to authenticated
  using (auth.uid() = user_id);

comment on table public.activity_entries is
  'Imported or manually recorded activity history, isolated per authenticated user.';
comment on table public.integration_connections is
  'Connection status metadata only. Provider access tokens must be kept server-side.';
