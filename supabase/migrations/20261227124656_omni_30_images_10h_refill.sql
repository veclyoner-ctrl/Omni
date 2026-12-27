-- Move Omni to 30 combined image generations/edits/posters and a 10-hour shared allowance refill.
-- Existing users retain their previously consumed quota; the extra 20 slots are added
-- to their remaining balance. Never-used legacy rows are repaired to a full 30.
-- The current allowance schema has one shared refill timestamp for images, video, and chat.

alter table public.omni_allowances
  alter column images_remaining set default 30,
  alter column images_limit set default 30,
  alter column next_refill_at set default (now() + interval '10 hours');

do $$
declare
  v_row record;
  v_bonus integer;
  v_new_remaining integer;
  v_now timestamptz := now();
begin
  for v_row in
    select user_id, images_remaining, images_limit
      from public.omni_allowances
     for update
  loop
    v_bonus := greatest(0, 30 - coalesce(v_row.images_limit, 10));
    if exists (
      select 1 from public.omni_allowance_ledger l
       where l.user_id = v_row.user_id
         and l.pool = 'images'
         and l.delta < 0
    ) then
      v_new_remaining := least(30, greatest(0, v_row.images_remaining) + v_bonus);
    else
      v_new_remaining := 30;
      v_bonus := greatest(0, v_new_remaining - greatest(0, v_row.images_remaining));
    end if;

    update public.omni_allowances
       set images_remaining = v_new_remaining,
           images_limit = 30,
           last_refill_at = v_now,
           next_refill_at = v_now + interval '10 hours',
           updated_at = v_now
     where user_id = v_row.user_id;

    if v_bonus > 0 then
      insert into public.omni_allowance_ledger
        (user_id, pool, delta, reason, idempotency_key)
      values
        (v_row.user_id, 'images', v_bonus, 'allowance_policy_upgrade_30_images',
         'quota-upgrade-30-images-v1:' || v_row.user_id)
      on conflict (idempotency_key) do nothing;
    end if;
  end loop;
end;
$$;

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
  v_interval interval := interval '10 hours';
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
  values (
    trim(p_user_id), lower(trim(p_email)),
    coalesce(nullif(trim(p_name), ''), 'Omni User'), p_avatar_url, 0
  )
  on conflict (user_id) do update
    set email = excluded.email,
        name = excluded.name,
        avatar_url = coalesce(excluded.avatar_url, public.omni_profiles.avatar_url),
        updated_at = v_now
  returning * into v_profile;

  insert into public.omni_credit_grants (user_id, grant_type, grant_key, amount)
  values (trim(p_user_id), 'signup', v_grant_key, 234)
  on conflict (grant_key) do nothing
  returning id into v_inserted_grant;

  if v_inserted_grant is not null then
    v_is_new := true;
    insert into public.omni_allowances (
      user_id, images_remaining, images_limit, video_remaining, video_limit,
      chat_remaining, chat_limit, last_refill_at, next_refill_at, updated_at
    )
    values (
      trim(p_user_id), 30, 30, 4, 4, 200, 200,
      v_now, v_now + v_interval, v_now
    )
    on conflict (user_id) do nothing;

    insert into public.omni_allowance_ledger (user_id, pool, delta, reason, idempotency_key)
    values (trim(p_user_id), 'refill', 234, 'initial_allowance_grant', v_grant_key)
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
      trim(p_user_id), 30, 30, 4, 4, 200, 200,
      v_now, v_now + v_interval, v_now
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
       set images_remaining = 30,
           images_limit = 30,
           last_refill_at = v_now,
           next_refill_at = v_now + v_interval,
           updated_at = v_now
     where user_id = trim(p_user_id)
     returning * into v_row;
  elsif v_now >= v_row.next_refill_at then
    v_periods := floor(
      extract(epoch from (v_now - v_row.next_refill_at)) /
      extract(epoch from v_interval)
    )::integer + 1;

    update public.omni_allowances
       set images_remaining = 30,
           images_limit = 30,
           video_remaining = 4,
           video_limit = 4,
           chat_remaining = 200,
           chat_limit = 200,
           next_refill_at = least(
             v_row.next_refill_at + (v_periods * v_interval),
             v_now + v_interval
           ),
           last_refill_at = least(
             v_row.next_refill_at + (v_periods * v_interval),
             v_now + v_interval
           ) - v_interval,
           updated_at = v_now
     where user_id = trim(p_user_id)
     returning * into v_row;
    v_refilled := true;

    insert into public.omni_allowance_ledger
      (user_id, pool, delta, reason, idempotency_key)
    values (
      trim(p_user_id), 'refill', 234, 'scheduled_10h_refill',
      'refill:' || trim(p_user_id) || ':' ||
      extract(epoch from v_row.next_refill_at)::bigint::text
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
    v_row.images_remaining, v_row.images_limit,
    v_row.video_remaining, v_row.video_limit,
    v_row.chat_remaining, v_row.chat_limit,
    v_row.last_refill_at, v_row.next_refill_at,
    v_is_new, v_refilled, v_profile.created_at;
end;
$$;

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
  v_interval interval := interval '10 hours';
  v_row public.omni_allowances%rowtype;
  v_existing public.omni_allowance_ledger%rowtype;
  v_periods integer := 0;
  v_amount integer := p_amount;
  v_allowed boolean := false;
begin
  if p_user_id is null or length(trim(p_user_id)) = 0 then
    raise exception 'p_user_id is required';
  end if;
  if p_pool is null or p_pool not in ('images', 'video', 'chat') then
    raise exception 'invalid pool: %', p_pool;
  end if;
  if v_amount is null or v_amount < 1 then
    raise exception 'p_amount must be a positive integer';
  end if;

  if p_idempotency_key is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));
    select l.* into v_existing
      from public.omni_allowance_ledger as l
     where l.idempotency_key = p_idempotency_key;
    if found then
      if v_existing.user_id <> trim(p_user_id)
         or v_existing.pool <> p_pool
         or v_existing.delta <> -v_amount then
        raise exception 'allowance idempotency key collision';
      end if;
      select a.* into v_row
        from public.omni_allowances as a
       where a.user_id = trim(p_user_id);
      if not found then
        raise exception 'allowance row missing for existing usage key';
      end if;
      return query select true, v_row.images_remaining, v_row.images_limit,
        v_row.video_remaining, v_row.video_limit, v_row.chat_remaining,
        v_row.chat_limit, v_row.last_refill_at, v_row.next_refill_at;
      return;
    end if;
  end if;

  select a.* into v_row
    from public.omni_allowances as a
   where a.user_id = trim(p_user_id)
   for update;

  if not found then
    insert into public.omni_allowances (
      user_id, images_remaining, images_limit, video_remaining, video_limit,
      chat_remaining, chat_limit, last_refill_at, next_refill_at, updated_at
    )
    values (
      trim(p_user_id), 30, 30, 4, 4, 200, 200,
      v_now, v_now + v_interval, v_now
    )
    returning * into v_row;
  elsif v_now >= v_row.next_refill_at then
    v_periods := floor(
      extract(epoch from (v_now - v_row.next_refill_at)) /
      extract(epoch from v_interval)
    )::integer + 1;
    update public.omni_allowances as a
       set images_remaining = 30,
           images_limit = 30,
           video_remaining = 4,
           video_limit = 4,
           chat_remaining = 200,
           chat_limit = 200,
           next_refill_at = least(
             v_row.next_refill_at + (v_periods * v_interval),
             v_now + v_interval
           ),
           last_refill_at = least(
             v_row.next_refill_at + (v_periods * v_interval),
             v_now + v_interval
           ) - v_interval,
           updated_at = v_now
     where a.user_id = trim(p_user_id)
     returning a.* into v_row;
  end if;

  if p_pool = 'images' and v_row.images_remaining >= v_amount then
    update public.omni_allowances as a
       set images_remaining = a.images_remaining - v_amount,
           updated_at = v_now
     where a.user_id = trim(p_user_id)
     returning a.* into v_row;
    v_allowed := true;
  elsif p_pool = 'video' and v_row.video_remaining >= v_amount then
    update public.omni_allowances as a
       set video_remaining = a.video_remaining - v_amount,
           updated_at = v_now
     where a.user_id = trim(p_user_id)
     returning a.* into v_row;
    v_allowed := true;
  elsif p_pool = 'chat' and v_row.chat_remaining >= v_amount then
    update public.omni_allowances as a
       set chat_remaining = a.chat_remaining - v_amount,
           updated_at = v_now
     where a.user_id = trim(p_user_id)
     returning a.* into v_row;
    v_allowed := true;
  end if;

  if v_allowed then
    insert into public.omni_allowance_ledger
      (user_id, pool, delta, reason, idempotency_key)
    values (
      trim(p_user_id), p_pool, -v_amount,
      coalesce(p_reason, 'usage'), p_idempotency_key
    );
  end if;

  return query select v_allowed, v_row.images_remaining, v_row.images_limit,
    v_row.video_remaining, v_row.video_limit, v_row.chat_remaining,
    v_row.chat_limit, v_row.last_refill_at, v_row.next_refill_at;
end;
$$;

revoke all on function public.ensure_new_user_allowances(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.ensure_new_user_allowances(text, text, text, text)
  to service_role;

revoke all on function public.consume_omni_allowance(text, text, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.consume_omni_allowance(text, text, integer, text, text)
  to service_role;
