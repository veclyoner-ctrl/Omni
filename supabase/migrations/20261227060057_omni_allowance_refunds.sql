-- Server-side allowance reservations are refunded only when a provider request fails.
-- The service-role-only RPC verifies the original debit and caps refunds at the pool limit.

create or replace function public.refund_omni_allowance(
  p_user_id text,
  p_pool text,
  p_amount integer,
  p_usage_idempotency_key text,
  p_refund_idempotency_key text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usage public.omni_allowance_ledger%rowtype;
  v_existing_refund public.omni_allowance_ledger%rowtype;
  v_row public.omni_allowances%rowtype;
  v_amount integer := greatest(1, coalesce(p_amount, 1));
begin
  if p_user_id is null or length(trim(p_user_id)) = 0 then
    raise exception 'p_user_id is required';
  end if;
  if p_pool not in ('images', 'video', 'chat') then
    raise exception 'invalid pool: %', p_pool;
  end if;
  if p_usage_idempotency_key is null or p_refund_idempotency_key is null then
    raise exception 'usage and refund idempotency keys are required';
  end if;

  select * into v_usage
    from public.omni_allowance_ledger
   where idempotency_key = p_usage_idempotency_key
   for update;

  if not found
     or v_usage.user_id <> trim(p_user_id)
     or v_usage.pool <> p_pool
     or v_usage.delta <> -v_amount then
    raise exception 'matching allowance debit not found';
  end if;

  select * into v_existing_refund
    from public.omni_allowance_ledger
   where idempotency_key = p_refund_idempotency_key;

  if found then
    if v_existing_refund.user_id <> trim(p_user_id)
       or v_existing_refund.pool <> p_pool
       or v_existing_refund.delta <> v_amount then
      raise exception 'refund idempotency key collision';
    end if;
    return true;
  end if;

  select * into v_row
    from public.omni_allowances
   where user_id = trim(p_user_id)
   for update;

  if not found then
    raise exception 'allowance row not found';
  end if;

  if p_pool = 'images' then
    update public.omni_allowances
       set images_remaining = least(images_limit, images_remaining + v_amount),
           updated_at = now()
     where user_id = trim(p_user_id);
  elsif p_pool = 'video' then
    update public.omni_allowances
       set video_remaining = least(video_limit, video_remaining + v_amount),
           updated_at = now()
     where user_id = trim(p_user_id);
  else
    update public.omni_allowances
       set chat_remaining = least(chat_limit, chat_remaining + v_amount),
           updated_at = now()
     where user_id = trim(p_user_id);
  end if;

  insert into public.omni_allowance_ledger (user_id, pool, delta, reason, idempotency_key)
  values (trim(p_user_id), p_pool, v_amount, 'failed_request_refund', p_refund_idempotency_key);

  return true;
end;
$$;

revoke all on function public.refund_omni_allowance(text, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.refund_omni_allowance(text, text, integer, text, text) to service_role;
