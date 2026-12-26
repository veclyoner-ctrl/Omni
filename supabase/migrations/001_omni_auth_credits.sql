-- Omni authoritative single-project auth, idempotent allowance pools & 15-hour refill
-- Run ONCE in your single authoritative Supabase project's SQL Editor.
-- Grants every genuinely new user on first login:
--   - Images / Posters: 10 (combined generation + editing + posters)
--   - Video editing / jobs: 4
--   - Chat messages: 200 (Brain text tools count here unless generating media)
-- All pools refill to FULL every 15 hours from the user's refill timestamp (NOT midnight).

create extension if not exists pgcrypto;

create table if not exists public.omni_profiles (
  user_id text primary key,
  email text not null unique,
  name text not null,
  avatar_url text,
  credits integer not null default 0 check (credits >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.omni_allowances (
  user_id text primary key references public.omni_profiles(user_id) on delete cascade,
  images_remaining integer not null default 10 check (images_remaining >= 0),
  images_limit integer not null default 10 check (images_limit > 0),
  video_remaining integer not null default 4 check (video_remaining >= 0),
  video_limit integer not null default 4 check (video_limit > 0),
  chat_remaining integer not null default 200 check (chat_remaining >= 0),
  chat_limit integer not null default 200 check (chat_limit > 0),
  last_refill_at timestamptz not null default now(),
  next_refill_at timestamptz not null default (now() + interval '15 hours'),
  updated_at timestamptz not null default now()
);

create table if not exists public.omni_credit_grants (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.omni_profiles(user_id) on delete cascade,
  grant_type text not null,
  grant_key text not null,
  amount integer not null check (amount > 0),
  granted_at timestamptz not null default now(),
  constraint omni_credit_grants_unique_key unique (grant_key),
  constraint omni_credit_grants_unique_user_type unique (user_id, grant_type)
);

create table if not exists public.omni_allowance_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.omni_profiles(user_id) on delete cascade,
  pool text not null check (pool in ('images', 'video', 'chat', 'refill')),
  delta integer not null,
  reason text not null,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_omni_allowance_ledger_user_created
  on public.omni_allowance_ledger (user_id, created_at desc);

alter table public.omni_profiles enable row level security;
alter table public.omni_allowances enable row level security;
alter table public.omni_credit_grants enable row level security;
alter table public.omni_allowance_ledger enable row level security;

drop policy if exists "users read own profile" on public.omni_profiles;
create policy "users read own profile"
  on public.omni_profiles for select
  using (auth.uid()::text = user_id);

drop policy if exists "users read own allowances" on public.omni_allowances;
create policy "users read own allowances"
  on public.omni_allowances for select
  using (auth.uid()::text = user_id);

drop policy if exists "users read own grants" on public.omni_credit_grants;
create policy "users read own grants"
  on public.omni_credit_grants for select
  using (auth.uid()::text = user_id);

drop policy if exists "users read own allowance ledger" on public.omni_allowance_ledger;
create policy "users read own allowance ledger"
  on public.omni_allowance_ledger for select
  using (auth.uid()::text = user_id);

-- Atomic, idempotent initial grant + 15-hour rolling refill (advances across multiple missed windows)
create or replace function public.ensure_new_user_allowances(
  p_user_id text,
  p_email text,
  p_name text,
  p_avatar_url text default null
)
returns table (
  images_remaining integer,
  images_limit integer,
  video_remaining integer,
  video_limit integer,
  chat_remaining integer,
  chat_limit integer,
  last_refill_at timestamptz,
  next_refill_at timestamptz,
  is_new_user boolean,
  refilled_now boolean,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_interval interval := interval '15 hours';
  v_grant_key text := 'signup:' || trim(p_user_id);
  v_inserted_grant uuid;
  v_profile public.omni_profiles%rowtype;
  v_row public.omni_allowances%rowtype;
  v_is_new boolean := false;
  v_refilled boolean := false;
  v_periods integer := 0;
begin
  if p_user_id is null or length(trim(p_user_id)) = 0 then
    raise exception 'p_user_id is required';
  end if;

  insert into public.omni_profiles (user_id, email, name, avatar_url, credits)
  values (trim(p_user_id), lower(trim(p_email)), coalesce(nullif(trim(p_name), ''), 'Omni User'), p_avatar_url, 0)
  on conflict (user_id) do update
    set email = excluded.email,
        name = excluded.name,
        avatar_url = coalesce(excluded.avatar_url, public.omni_profiles.avatar_url),
        updated_at = v_now
  returning * into v_profile;

  insert into public.omni_credit_grants (user_id, grant_type, grant_key, amount)
  values (trim(p_user_id), 'signup', v_grant_key, 214)
  on conflict (grant_key) do nothing
  returning id into v_inserted_grant;

  if v_inserted_grant is not null then
    v_is_new := true;
    insert into public.omni_allowances (
      user_id, images_remaining, images_limit, video_remaining, video_limit,
      chat_remaining, chat_limit, last_refill_at, next_refill_at, updated_at
    )
    values (
      trim(p_user_id), 10, 10, 4, 4, 200, 200, v_now, v_now + v_interval, v_now
    )
    on conflict (user_id) do nothing;

    insert into public.omni_allowance_ledger (user_id, pool, delta, reason, idempotency_key)
    values (trim(p_user_id), 'refill', 214, 'initial_allowance_grant', v_grant_key)
    on conflict (idempotency_key) do nothing;
  end if;

  select * into v_row
    from public.omni_allowances
   where user_id = trim(p_user_id)
   for update;

  if not found then
    insert into public.omni_allowances (
      user_id, images_remaining, images_limit, video_remaining, video_limit,
      chat_remaining, chat_limit, last_refill_at, next_refill_at, updated_at
    )
    values (
      trim(p_user_id), 10, 10, 4, 4, 200, 200, v_now, v_now + v_interval, v_now
    )
    returning * into v_row;
  elsif v_row.images_remaining <= 0 and not exists (
    select 1
      from public.omni_allowance_ledger l
     where l.user_id = trim(p_user_id)
       and l.pool = 'images'
       and l.delta < 0
  ) then
    update public.omni_allowances
       set images_remaining = 10,
           images_limit = 10,
           last_refill_at = v_now,
           next_refill_at = v_now + v_interval,
           updated_at = v_now
     where user_id = trim(p_user_id)
     returning * into v_row;
  elsif v_now >= v_row.next_refill_at then
    v_periods := floor(extract(epoch from (v_now - v_row.next_refill_at)) / extract(epoch from v_interval))::integer + 1;
    update public.omni_allowances
       set images_remaining = 10,
           images_limit = 10,
           video_remaining = 4,
           video_limit = 4,
           chat_remaining = 200,
           chat_limit = 200,
           next_refill_at = least(v_row.next_refill_at + (v_periods * v_interval), v_now + v_interval),
           last_refill_at = least(v_row.next_refill_at + (v_periods * v_interval), v_now + v_interval) - v_interval,
           updated_at = v_now
     where user_id = trim(p_user_id)
     returning * into v_row;
    v_refilled := true;

    insert into public.omni_allowance_ledger (user_id, pool, delta, reason, idempotency_key)
    values (
      trim(p_user_id),
      'refill',
      214,
      'scheduled_15h_refill',
      'refill:' || trim(p_user_id) || ':' || extract(epoch from v_row.next_refill_at)::bigint::text
    )
    on conflict (idempotency_key) do nothing;
  elsif v_row.next_refill_at > v_now + v_interval then
    update public.omni_allowances
       set next_refill_at = v_now + v_interval,
           last_refill_at = least(v_row.last_refill_at, v_now),
           updated_at = v_now
     where user_id = trim(p_user_id)
     returning * into v_row;
  end if;

  return query select
    v_row.images_remaining,
    v_row.images_limit,
    v_row.video_remaining,
    v_row.video_limit,
    v_row.chat_remaining,
    v_row.chat_limit,
    v_row.last_refill_at,
    v_row.next_refill_at,
    v_is_new,
    v_refilled,
    v_profile.created_at;
end;
$$;

-- Atomic pool consumer (applies 15-hour refill first, never drops below 0)
create or replace function public.consume_omni_allowance(
  p_user_id text,
  p_pool text,
  p_amount integer default 1,
  p_reason text default 'usage',
  p_idempotency_key text default null
)
returns table (
  allowed boolean,
  images_remaining integer,
  images_limit integer,
  video_remaining integer,
  video_limit integer,
  chat_remaining integer,
  chat_limit integer,
  last_refill_at timestamptz,
  next_refill_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_interval interval := interval '15 hours';
  v_row public.omni_allowances%rowtype;
  v_periods integer := 0;
  v_amount integer := greatest(1, coalesce(p_amount, 1));
  v_allowed boolean := false;
begin
  if p_pool not in ('images', 'video', 'chat') then
    raise exception 'invalid pool: %', p_pool;
  end if;

  if p_idempotency_key is not null and exists (
    select 1 from public.omni_allowance_ledger l where l.idempotency_key = p_idempotency_key
  ) then
    select * into v_row from public.omni_allowances where user_id = trim(p_user_id);
    return query select true, v_row.images_remaining, v_row.images_limit, v_row.video_remaining, v_row.video_limit, v_row.chat_remaining, v_row.chat_limit, v_row.last_refill_at, v_row.next_refill_at;
    return;
  end if;

  select * into v_row
    from public.omni_allowances
   where user_id = trim(p_user_id)
   for update;

  if not found then
    insert into public.omni_allowances (
      user_id, images_remaining, images_limit, video_remaining, video_limit,
      chat_remaining, chat_limit, last_refill_at, next_refill_at, updated_at
    )
    values (trim(p_user_id), 10, 10, 4, 4, 200, 200, v_now, v_now + v_interval, v_now)
    returning * into v_row;
  elsif v_now >= v_row.next_refill_at then
    v_periods := floor(extract(epoch from (v_now - v_row.next_refill_at)) / extract(epoch from v_interval))::integer + 1;
    update public.omni_allowances
       set images_remaining = 10,
           video_remaining = 4,
           chat_remaining = 200,
           next_refill_at = v_row.next_refill_at + (v_periods * v_interval),
           last_refill_at = (v_row.next_refill_at + (v_periods * v_interval)) - v_interval,
           updated_at = v_now
     where user_id = trim(p_user_id)
     returning * into v_row;
  end if;

  if p_pool = 'images' and v_row.images_remaining >= v_amount then
    update public.omni_allowances set images_remaining = images_remaining - v_amount, updated_at = v_now where user_id = trim(p_user_id) returning * into v_row;
    v_allowed := true;
  elsif p_pool = 'video' and v_row.video_remaining >= v_amount then
    update public.omni_allowances set video_remaining = video_remaining - v_amount, updated_at = v_now where user_id = trim(p_user_id) returning * into v_row;
    v_allowed := true;
  elsif p_pool = 'chat' and v_row.chat_remaining >= v_amount then
    update public.omni_allowances set chat_remaining = chat_remaining - v_amount, updated_at = v_now where user_id = trim(p_user_id) returning * into v_row;
    v_allowed := true;
  end if;

  if v_allowed then
    insert into public.omni_allowance_ledger (user_id, pool, delta, reason, idempotency_key)
    values (trim(p_user_id), p_pool, -v_amount, coalesce(p_reason, 'usage'), p_idempotency_key)
    on conflict (idempotency_key) do nothing;
  end if;

  return query select
    v_allowed,
    v_row.images_remaining,
    v_row.images_limit,
    v_row.video_remaining,
    v_row.video_limit,
    v_row.chat_remaining,
    v_row.chat_limit,
    v_row.last_refill_at,
    v_row.next_refill_at;
end;
$$;

revoke all on function public.ensure_new_user_allowances(text, text, text, text) from public, anon, authenticated;
grant execute on function public.ensure_new_user_allowances(text, text, text, text) to service_role;

revoke all on function public.consume_omni_allowance(text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.consume_omni_allowance(text, text, integer, text, text) to service_role;
