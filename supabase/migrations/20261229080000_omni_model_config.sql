-- Additive, idempotent migration for non-secret Omni AI model configuration.
-- Contains ZERO secrets or API keys. Safe to apply when ready; Omni falls back
-- immediately to src/utils/modelConfig.ts if this table or RPC is not present.

create table if not exists public.omni_model_config (
  config_key text primary key,
  provider text not null,
  primary_model text not null,
  fallback_models jsonb not null default '[]'::jsonb,
  endpoint text,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.omni_model_config enable row level security;

revoke all on table public.omni_model_config from public, anon, authenticated;
grant select on table public.omni_model_config to anon, authenticated;
grant all on table public.omni_model_config to service_role;

drop policy if exists "omni_model_config_public_read" on public.omni_model_config;
create policy "omni_model_config_public_read"
  on public.omni_model_config
  for select
  to anon, authenticated
  using (enabled = true);

create or replace function public.get_omni_model_config()
returns table (
  config_key text,
  provider text,
  primary_model text,
  fallback_models jsonb,
  endpoint text,
  enabled boolean,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.config_key,
    c.provider,
    c.primary_model,
    c.fallback_models,
    c.endpoint,
    c.enabled,
    c.updated_at
  from public.omni_model_config c
  where c.enabled = true
  order by c.config_key asc;
$$;

revoke all on function public.get_omni_model_config() from public;
grant execute on function public.get_omni_model_config() to anon, authenticated, service_role;

insert into public.omni_model_config (
  config_key,
  provider,
  primary_model,
  fallback_models,
  endpoint,
  enabled,
  updated_at
)
values
  (
    'image_primary',
    'gemini-interactions',
    'gemini-nano-banana-3',
    '["gemini-3.1-flash-lite-image","gemini-3-pro-image"]'::jsonb,
    'https://generativelanguage.googleapis.com/v1beta/interactions',
    true,
    now()
  ),
  (
    'image_fallback',
    'pollinations',
    'flux',
    '["turbo","sana"]'::jsonb,
    'https://image.pollinations.ai/prompt',
    true,
    now()
  ),
  (
    'chat_primary',
    'gemini',
    'gemini-flash-lite-latest',
    '["gemini-3.5-flash-lite","gemini-3.1-flash-lite","gemini-3.5-flash","gemini-flash-latest"]'::jsonb,
    'https://generativelanguage.googleapis.com/v1beta',
    true,
    now()
  ),
  (
    'tts_primary',
    'gemini',
    'gemini-3.8-flash-tts',
    '["gemini-3.8-flash-lite-tts"]'::jsonb,
    'https://generativelanguage.googleapis.com/v1beta',
    true,
    now()
  ),
  (
    'transcribe_primary',
    'gemini',
    'gemini-3.5-transcribe',
    '["gemini-3.5-flash-lite","gemini-flash-lite-latest"]'::jsonb,
    'https://generativelanguage.googleapis.com/v1beta',
    true,
    now()
  ),
  (
    'video_primary',
    'gemini-interactions',
    'gemini-omni-1.2-flash',
    '[]'::jsonb,
    'https://generativelanguage.googleapis.com/v1beta/interactions',
    true,
    now()
  )
on conflict (config_key) do update
set
  provider = excluded.provider,
  primary_model = excluded.primary_model,
  fallback_models = excluded.fallback_models,
  endpoint = excluded.endpoint,
  enabled = excluded.enabled,
  updated_at = now();
