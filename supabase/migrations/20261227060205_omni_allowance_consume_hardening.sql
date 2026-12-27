-- Fix ambiguous PL/pgSQL output-column references and make reservation keys concurrency-safe.
create or replace function public.consume_omni_allowance(
  p_user_id text, p_pool text, p_amount integer default 1,
  p_reason text default 'usage', p_idempotency_key text default null
)
returns table (
  allowed boolean, images_remaining integer, images_limit integer,
  video_remaining integer, video_limit integer, chat_remaining integer,
  chat_limit integer, last_refill_at timestamptz, next_refill_at timestamptz
)
language plpgsql security definer set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_interval interval := interval '15 hours';
  v_row public.omni_allowances%rowtype;
  v_existing public.omni_allowance_ledger%rowtype;
  v_periods integer := 0;
  v_amount integer := p_amount;
  v_allowed boolean := false;
begin
  if p_user_id is null or length(trim(p_user_id)) = 0 then raise exception 'p_user_id is required'; end if;
  if p_pool is null or p_pool not in ('images', 'video', 'chat') then raise exception 'invalid pool: %', p_pool; end if;
  if v_amount is null or v_amount < 1 then raise exception 'p_amount must be a positive integer'; end if;

  if p_idempotency_key is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));
    select l.* into v_existing from public.omni_allowance_ledger as l where l.idempotency_key = p_idempotency_key;
    if found then
      if v_existing.user_id <> trim(p_user_id) or v_existing.pool <> p_pool or v_existing.delta <> -v_amount then
        raise exception 'allowance idempotency key collision';
      end if;
      select a.* into v_row from public.omni_allowances as a where a.user_id = trim(p_user_id);
      if not found then raise exception 'allowance row missing for existing usage key'; end if;
      return query select true, v_row.images_remaining, v_row.images_limit, v_row.video_remaining,
        v_row.video_limit, v_row.chat_remaining, v_row.chat_limit, v_row.last_refill_at, v_row.next_refill_at;
      return;
    end if;
  end if;

  select a.* into v_row from public.omni_allowances as a where a.user_id = trim(p_user_id) for update;
  if not found then
    insert into public.omni_allowances (
      user_id, images_remaining, images_limit, video_remaining, video_limit,
      chat_remaining, chat_limit, last_refill_at, next_refill_at, updated_at
    ) values (trim(p_user_id), 10, 10, 4, 4, 200, 200, v_now, v_now + v_interval, v_now)
    returning * into v_row;
  elsif v_now >= v_row.next_refill_at then
    v_periods := floor(extract(epoch from (v_now - v_row.next_refill_at)) / extract(epoch from v_interval))::integer + 1;
    update public.omni_allowances as a
       set images_remaining = a.images_limit, video_remaining = a.video_limit, chat_remaining = a.chat_limit,
           next_refill_at = least(v_row.next_refill_at + (v_periods * v_interval), v_now + v_interval),
           last_refill_at = least(v_row.next_refill_at + (v_periods * v_interval), v_now + v_interval) - v_interval,
           updated_at = v_now
     where a.user_id = trim(p_user_id) returning a.* into v_row;
  end if;

  if p_pool = 'images' and v_row.images_remaining >= v_amount then
    update public.omni_allowances as a set images_remaining = a.images_remaining - v_amount, updated_at = v_now
     where a.user_id = trim(p_user_id) returning a.* into v_row;
    v_allowed := true;
  elsif p_pool = 'video' and v_row.video_remaining >= v_amount then
    update public.omni_allowances as a set video_remaining = a.video_remaining - v_amount, updated_at = v_now
     where a.user_id = trim(p_user_id) returning a.* into v_row;
    v_allowed := true;
  elsif p_pool = 'chat' and v_row.chat_remaining >= v_amount then
    update public.omni_allowances as a set chat_remaining = a.chat_remaining - v_amount, updated_at = v_now
     where a.user_id = trim(p_user_id) returning a.* into v_row;
    v_allowed := true;
  end if;

  if v_allowed then
    insert into public.omni_allowance_ledger (user_id, pool, delta, reason, idempotency_key)
    values (trim(p_user_id), p_pool, -v_amount, coalesce(p_reason, 'usage'), p_idempotency_key);
  end if;

  return query select v_allowed, v_row.images_remaining, v_row.images_limit, v_row.video_remaining,
    v_row.video_limit, v_row.chat_remaining, v_row.chat_limit, v_row.last_refill_at, v_row.next_refill_at;
end;
$$;
revoke all on function public.consume_omni_allowance(text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.consume_omni_allowance(text, text, integer, text, text) to service_role;
