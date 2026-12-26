-- Omni v2 entitlement pools: isolated media quotas and ten independent chat rooms.
-- Additive migration: preserves legacy tables and usage history.
create table if not exists public.omni_entitlements (
  user_id text primary key references public.omni_profiles(user_id) on delete cascade,
  images_remaining integer not null default 30 check (images_remaining between 0 and 30),
  images_limit integer not null default 30 check (images_limit = 30),
  posters_remaining integer not null default 30 check (posters_remaining between 0 and 30),
  posters_limit integer not null default 30 check (posters_limit = 30),
  banners_remaining integer not null default 30 check (banners_remaining between 0 and 30),
  banners_limit integer not null default 30 check (banners_limit = 30),
  video_remaining integer not null default 10 check (video_remaining between 0 and 10),
  video_limit integer not null default 10 check (video_limit = 10),
  last_refill_at timestamptz not null default now(),
  next_refill_at timestamptz not null default (now() + interval '15 hours'),
  updated_at timestamptz not null default now()
);

create table if not exists public.omni_chat_rooms (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.omni_profiles(user_id) on delete cascade,
  room_number smallint not null check (room_number between 1 and 10),
  credits_limit numeric(12,2) not null default 1000 check (credits_limit = 1000),
  credits_remaining numeric(12,2) not null default 1000 check (credits_remaining between 0 and 1000),
  last_refill_at timestamptz not null default now(),
  next_refill_at timestamptz not null default (now() + interval '15 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, room_number),
  unique(user_id, id)
);

create table if not exists public.omni_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.omni_profiles(user_id) on delete cascade,
  pool text not null check (pool in ('images','posters','banners','video','chat_room')),
  room_id uuid,
  delta numeric(12,2) not null,
  reason text not null,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  constraint omni_usage_ledger_room_fk foreign key(user_id, room_id)
    references public.omni_chat_rooms(user_id, id) on delete cascade,
  constraint omni_usage_ledger_room_required check ((pool = 'chat_room') = (room_id is not null))
);

create index if not exists omni_chat_rooms_user_idx on public.omni_chat_rooms(user_id, room_number);
create index if not exists omni_usage_ledger_user_created_idx on public.omni_usage_ledger(user_id, created_at desc);

alter table public.omni_entitlements enable row level security;
alter table public.omni_chat_rooms enable row level security;
alter table public.omni_usage_ledger enable row level security;

drop policy if exists "users read own entitlements" on public.omni_entitlements;
create policy "users read own entitlements" on public.omni_entitlements
  for select to authenticated using ((select auth.uid())::text = user_id);
drop policy if exists "users read own chat rooms" on public.omni_chat_rooms;
create policy "users read own chat rooms" on public.omni_chat_rooms
  for select to authenticated using ((select auth.uid())::text = user_id);
drop policy if exists "users read own usage ledger" on public.omni_usage_ledger;
create policy "users read own usage ledger" on public.omni_usage_ledger
  for select to authenticated using ((select auth.uid())::text = user_id);

revoke all on public.omni_entitlements, public.omni_chat_rooms, public.omni_usage_ledger from anon, authenticated;
grant select on public.omni_entitlements, public.omni_chat_rooms, public.omni_usage_ledger to authenticated;
grant all on public.omni_entitlements, public.omni_chat_rooms, public.omni_usage_ledger to service_role;

create or replace function public.ensure_omni_entitlements(p_user_id text, p_email text, p_name text default 'Omni User')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := nullif(trim(p_user_id), '');
  v_created integer := 0;
  v_ent public.omni_entitlements%rowtype;
  v_rooms integer;
begin
  if v_user is null or p_email is null or trim(p_email) = '' then
    raise exception 'verified user id and email are required';
  end if;

  insert into public.omni_profiles(user_id,email,name,credits)
  values(v_user,lower(trim(p_email)),coalesce(nullif(trim(p_name),''),'Omni User'),0)
  on conflict(user_id) do update set
    email=excluded.email,
    name=excluded.name,
    updated_at=now();

  insert into public.omni_entitlements(user_id)
  values(v_user) on conflict(user_id) do nothing;
  get diagnostics v_created = row_count;

  insert into public.omni_chat_rooms(user_id,room_number)
  select v_user, room_number::smallint from generate_series(1,10) as gs(room_number)
  on conflict(user_id,room_number) do nothing;

  select * into v_ent from public.omni_entitlements where user_id=v_user;
  select count(*) into v_rooms from public.omni_chat_rooms where user_id=v_user;

  return jsonb_build_object(
    'created',v_created,
    'user_id',v_user,
    'images_remaining',v_ent.images_remaining,
    'posters_remaining',v_ent.posters_remaining,
    'banners_remaining',v_ent.banners_remaining,
    'video_remaining',v_ent.video_remaining,
    'room_count',v_rooms,
    'room_credits_each',1000,
    'next_refill_at',v_ent.next_refill_at
  );
end;
$$;

create or replace function public.reserve_omni_usage(
  p_user_id text,
  p_pool text,
  p_amount numeric default 1,
  p_room_id uuid default null,
  p_idempotency_key text default null,
  p_reason text default 'generation'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := nullif(trim(p_user_id),'');
  v_now timestamptz := now();
  v_ent public.omni_entitlements%rowtype;
  v_room public.omni_chat_rooms%rowtype;
  v_remaining numeric;
  v_limit numeric;
  v_periods integer;
begin
  if v_user is null or p_amount is null or p_amount <= 0 then raise exception 'invalid user or amount'; end if;
  if p_pool not in ('images','posters','banners','video','chat_room') then raise exception 'invalid pool'; end if;
  if p_pool = 'chat_room' and p_room_id is null then raise exception 'room_id required'; end if;
  if p_pool <> 'chat_room' and p_amount <> trunc(p_amount) then raise exception 'media quota amount must be an integer'; end if;
  if p_pool <> 'chat_room' and p_room_id is not null then raise exception 'room_id only applies to chat_room'; end if;

  if p_idempotency_key is not null and exists(select 1 from public.omni_usage_ledger where idempotency_key=p_idempotency_key and user_id=v_user and pool=p_pool and delta < 0) then
    return jsonb_build_object('allowed',true,'duplicate',true);
  elsif p_idempotency_key is not null and exists(select 1 from public.omni_usage_ledger where idempotency_key=p_idempotency_key) then
    raise exception 'idempotency key already used for a different operation';
  end if;

  if p_pool = 'chat_room' then
    select * into v_room from public.omni_chat_rooms
      where user_id=v_user and id=p_room_id for update;
    if not found then raise exception 'chat room not found'; end if;
    if v_now >= v_room.next_refill_at then
      v_periods := floor(extract(epoch from (v_now-v_room.next_refill_at))/54000)::integer + 1;
      update public.omni_chat_rooms set credits_remaining=1000,
        next_refill_at=v_room.next_refill_at + v_periods*interval '15 hours',
        last_refill_at=v_room.next_refill_at + (v_periods-1)*interval '15 hours',
        updated_at=v_now where id=p_room_id returning * into v_room;
    end if;
    if v_room.credits_remaining < p_amount then
      return jsonb_build_object('allowed',false,'remaining',v_room.credits_remaining,'limit',1000,'next_refill_at',v_room.next_refill_at);
    end if;
    update public.omni_chat_rooms set credits_remaining=credits_remaining-p_amount,updated_at=v_now
      where id=p_room_id returning * into v_room;
    v_remaining := v_room.credits_remaining; v_limit := 1000;
  else
    select * into v_ent from public.omni_entitlements where user_id=v_user for update;
    if not found then raise exception 'entitlements not initialized'; end if;
    if v_now >= v_ent.next_refill_at then
      v_periods := floor(extract(epoch from (v_now-v_ent.next_refill_at))/54000)::integer + 1;
      update public.omni_entitlements set
        images_remaining=30,posters_remaining=30,banners_remaining=30,video_remaining=10,
        next_refill_at=v_ent.next_refill_at + v_periods*interval '15 hours',
        last_refill_at=v_ent.next_refill_at + (v_periods-1)*interval '15 hours',
        updated_at=v_now where user_id=v_user returning * into v_ent;
    end if;
    if p_pool='images' then v_remaining:=v_ent.images_remaining; v_limit:=30;
    elsif p_pool='posters' then v_remaining:=v_ent.posters_remaining; v_limit:=30;
    elsif p_pool='banners' then v_remaining:=v_ent.banners_remaining; v_limit:=30;
    else v_remaining:=v_ent.video_remaining; v_limit:=10; end if;
    if v_remaining < p_amount then
      return jsonb_build_object('allowed',false,'remaining',v_remaining,'limit',v_limit,'next_refill_at',v_ent.next_refill_at);
    end if;
    if p_pool='images' then update public.omni_entitlements set images_remaining=images_remaining-p_amount::integer,updated_at=v_now where user_id=v_user returning images_remaining into v_remaining;
    elsif p_pool='posters' then update public.omni_entitlements set posters_remaining=posters_remaining-p_amount::integer,updated_at=v_now where user_id=v_user returning posters_remaining into v_remaining;
    elsif p_pool='banners' then update public.omni_entitlements set banners_remaining=banners_remaining-p_amount::integer,updated_at=v_now where user_id=v_user returning banners_remaining into v_remaining;
    else update public.omni_entitlements set video_remaining=video_remaining-p_amount::integer,updated_at=v_now where user_id=v_user returning video_remaining into v_remaining;
    end if;
  end if;

  insert into public.omni_usage_ledger(user_id,pool,room_id,delta,reason,idempotency_key)
  values(v_user,p_pool,p_room_id,-p_amount,coalesce(p_reason,'usage'),p_idempotency_key)
  on conflict(idempotency_key) do nothing;

  return jsonb_build_object('allowed',true,'remaining',v_remaining,'limit',v_limit);
end;
$$;

create or replace function public.refund_omni_usage(p_user_id text,p_pool text,p_amount numeric,p_room_id uuid,p_idempotency_key text,p_reason text default 'upstream_failure')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user text := nullif(trim(p_user_id),'');
  v_remaining numeric;
begin
  if v_user is null or p_amount is null or p_amount <= 0 then raise exception 'invalid refund'; end if;
  if p_idempotency_key is not null and exists(select 1 from public.omni_usage_ledger where idempotency_key=p_idempotency_key and user_id=v_user and pool=p_pool and delta > 0) then
    return jsonb_build_object('refunded',true,'duplicate',true);
  elsif p_idempotency_key is not null and exists(select 1 from public.omni_usage_ledger where idempotency_key=p_idempotency_key) then
    raise exception 'idempotency key already used for a different operation';
  end if;
  if p_pool='chat_room' then
    update public.omni_chat_rooms set credits_remaining=least(1000,credits_remaining+p_amount),updated_at=now()
      where user_id=v_user and id=p_room_id returning credits_remaining into v_remaining;
  elsif p_pool='images' then
    update public.omni_entitlements set images_remaining=least(30,images_remaining+p_amount::integer),updated_at=now()
      where user_id=v_user returning images_remaining into v_remaining;
  elsif p_pool='posters' then
    update public.omni_entitlements set posters_remaining=least(30,posters_remaining+p_amount::integer),updated_at=now()
      where user_id=v_user returning posters_remaining into v_remaining;
  elsif p_pool='banners' then
    update public.omni_entitlements set banners_remaining=least(30,banners_remaining+p_amount::integer),updated_at=now()
      where user_id=v_user returning banners_remaining into v_remaining;
  elsif p_pool='video' then
    update public.omni_entitlements set video_remaining=least(10,video_remaining+p_amount::integer),updated_at=now()
      where user_id=v_user returning video_remaining into v_remaining;
  else raise exception 'invalid pool'; end if;

  if v_remaining is null then raise exception 'entitlement not found'; end if;
  insert into public.omni_usage_ledger(user_id,pool,room_id,delta,reason,idempotency_key)
  values(v_user,p_pool,p_room_id,p_amount,coalesce(p_reason,'refund'),p_idempotency_key)
  on conflict(idempotency_key) do nothing;
  return jsonb_build_object('refunded',true,'remaining',v_remaining);
end;
$$;

revoke all on function public.ensure_omni_entitlements(text,text,text) from public,anon,authenticated;
revoke all on function public.reserve_omni_usage(text,text,numeric,uuid,text,text) from public,anon,authenticated;
revoke all on function public.refund_omni_usage(text,text,numeric,uuid,text,text) from public,anon,authenticated;
grant execute on function public.ensure_omni_entitlements(text,text,text) to service_role;
grant execute on function public.reserve_omni_usage(text,text,numeric,uuid,text,text) to service_role;
grant execute on function public.refund_omni_usage(text,text,numeric,uuid,text,text) to service_role;
