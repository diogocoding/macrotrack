-- Protein progress push notifications.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  timezone text not null default 'America/Recife',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id) where enabled = true;

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users manage their own push subscriptions" on public.push_subscriptions;
create policy "Users manage their own push subscriptions"
  on public.push_subscriptions for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.protein_reminder_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  reminder_date date not null,
  reminder_hour integer not null check (reminder_hour in (12, 16, 20)),
  sent_at timestamptz not null default now(),
  unique (user_id, reminder_date, reminder_hour)
);

alter table public.protein_reminder_logs enable row level security;

create or replace function public.claim_protein_reminder_targets()
returns table (
  user_id uuid,
  endpoint text,
  p256dh text,
  auth text,
  protein_goal numeric,
  protein_consumed numeric,
  remaining numeric,
  reminder_hour integer
)
language sql
security definer
set search_path = public, auth
as $$
  with totals as (
    select
      s.user_id,
      s.endpoint,
      s.p256dh,
      s.auth,
      coalesce(nullif(u.raw_user_meta_data #>> '{macrotrack_goals,protein}', '')::numeric, 140) as protein_goal,
      coalesce(sum(f.protein), 0)::numeric as protein_consumed,
      (now() at time zone s.timezone)::date as local_date,
      extract(hour from now() at time zone s.timezone)::integer as local_hour
    from public.push_subscriptions s
    join auth.users u on u.id = s.user_id
    left join public.food_entries f
      on f.user_id = s.user_id
      and coalesce(f.consumed_at, f.created_at) >= (date_trunc('day', now() at time zone s.timezone) at time zone s.timezone)
      and coalesce(f.consumed_at, f.created_at) < ((date_trunc('day', now() at time zone s.timezone) + interval '1 day') at time zone s.timezone)
    where s.enabled = true
    group by s.user_id, s.endpoint, s.p256dh, s.auth, u.raw_user_meta_data, s.timezone
  ),
  eligible as (
    select *, greatest(protein_goal - protein_consumed, 0)::numeric as grams_left
    from totals
    where local_hour in (12, 16, 20)
      and protein_consumed < protein_goal
  ),
  claimed as (
    insert into public.protein_reminder_logs (user_id, reminder_date, reminder_hour)
    select eligible.user_id, eligible.local_date, eligible.local_hour from eligible
    on conflict (user_id, reminder_date, reminder_hour) do nothing
    returning protein_reminder_logs.user_id, protein_reminder_logs.reminder_date, protein_reminder_logs.reminder_hour
  )
  select e.user_id, e.endpoint, e.p256dh, e.auth, e.protein_goal,
         e.protein_consumed, e.grams_left, e.local_hour
  from eligible e
  join claimed c
    on c.user_id = e.user_id
   and c.reminder_date = e.local_date
   and c.reminder_hour = e.local_hour;
$$;

revoke all on function public.claim_protein_reminder_targets() from public, anon, authenticated;
grant execute on function public.claim_protein_reminder_targets() to service_role;

comment on table public.push_subscriptions is
  'Web Push subscriptions for each authenticated MacroTrack device.';
comment on table public.protein_reminder_logs is
  'Prevents duplicate protein reminders for the same user, local date and scheduled hour.';
