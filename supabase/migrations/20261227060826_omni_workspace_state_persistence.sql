-- Store authenticated Omni workspace data in one atomic per-user row.
create table if not exists public.omni_workspace_state (
  user_id text primary key references public.omni_profiles(user_id) on delete cascade,
  chats jsonb not null default '[]'::jsonb check (jsonb_typeof(chats) = 'array'),
  projects jsonb not null default '[]'::jsonb check (jsonb_typeof(projects) = 'array'),
  library jsonb not null default '[]'::jsonb check (jsonb_typeof(library) = 'array'),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.omni_workspace_state enable row level security;
revoke all on table public.omni_workspace_state from public, anon, authenticated;
grant all on table public.omni_workspace_state to service_role;

create or replace function public.get_omni_workspace_state(p_user_id text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_state jsonb;
begin
  if p_user_id is null or length(trim(p_user_id)) = 0 then raise exception 'p_user_id is required'; end if;
  select jsonb_build_object(
    'chats', s.chats, 'projects', s.projects, 'library', s.library,
    'settings', s.settings, 'updated_at', s.updated_at
  ) into v_state
  from public.omni_workspace_state as s where s.user_id = trim(p_user_id);
  return coalesce(v_state, jsonb_build_object(
    'chats', '[]'::jsonb, 'projects', '[]'::jsonb, 'library', '[]'::jsonb,
    'settings', '{}'::jsonb, 'updated_at', null
  ));
end;
$$;

create or replace function public.save_omni_workspace_part(
  p_user_id text, p_kind text, p_value jsonb
)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_result jsonb;
begin
  if p_user_id is null or length(trim(p_user_id)) = 0 then raise exception 'p_user_id is required'; end if;
  if p_kind not in ('chats', 'projects', 'library', 'settings') then raise exception 'invalid workspace kind: %', p_kind; end if;
  if p_value is null then raise exception 'p_value is required'; end if;
  if p_kind in ('chats', 'projects', 'library') and jsonb_typeof(p_value) <> 'array' then raise exception 'workspace collection must be a JSON array'; end if;
  if p_kind = 'settings' and jsonb_typeof(p_value) <> 'object' then raise exception 'workspace settings must be a JSON object'; end if;
  if octet_length(p_value::text) > 8388608 then raise exception 'workspace value exceeds the 8 MiB limit'; end if;

  insert into public.omni_workspace_state (user_id, chats, projects, library, settings, updated_at)
  values (
    trim(p_user_id),
    case when p_kind = 'chats' then p_value else '[]'::jsonb end,
    case when p_kind = 'projects' then p_value else '[]'::jsonb end,
    case when p_kind = 'library' then p_value else '[]'::jsonb end,
    case when p_kind = 'settings' then p_value else '{}'::jsonb end,
    now()
  )
  on conflict (user_id) do update
    set chats = case when p_kind = 'chats' then excluded.chats else public.omni_workspace_state.chats end,
        projects = case when p_kind = 'projects' then excluded.projects else public.omni_workspace_state.projects end,
        library = case when p_kind = 'library' then excluded.library else public.omni_workspace_state.library end,
        settings = case when p_kind = 'settings' then excluded.settings else public.omni_workspace_state.settings end,
        updated_at = now()
  returning jsonb_build_object(
    'chats', chats, 'projects', projects, 'library', library,
    'settings', settings, 'updated_at', updated_at
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.get_omni_workspace_state(text) from public, anon, authenticated;
grant execute on function public.get_omni_workspace_state(text) to service_role;
revoke all on function public.save_omni_workspace_part(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_omni_workspace_part(text, text, jsonb) to service_role;
