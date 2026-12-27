-- Explicit Google identity linkage for Omni profiles.
-- Existing user_id values are Google OIDC subject IDs (sub); preserve them as the canonical key.

alter table public.omni_profiles
  add column if not exists identity_provider text not null default 'google'
    check (identity_provider in ('google', 'apple', 'github', 'microsoft')),
  add column if not exists provider_subject text
    generated always as (user_id) stored,
  add column if not exists email_verified boolean not null default true,
  add column if not exists last_seen_at timestamptz not null default now();

create unique index if not exists omni_profiles_provider_subject_uidx
  on public.omni_profiles (identity_provider, provider_subject);

create or replace function public.touch_omni_profile_activity()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at := now();
  new.last_seen_at := now();
  return new;
end;
$$;

drop trigger if exists omni_profiles_touch_activity on public.omni_profiles;
create trigger omni_profiles_touch_activity
before update on public.omni_profiles
for each row
execute function public.touch_omni_profile_activity();

comment on column public.omni_profiles.user_id is
  'Canonical Omni account key. For Google sign-in this is the verified OIDC subject (sub), never the email address.';
comment on column public.omni_profiles.identity_provider is
  'Identity provider used to authenticate this Omni profile. Current application sign-in is Google.';
comment on column public.omni_profiles.provider_subject is
  'Stable provider-side subject ID, derived from user_id; do not use email as an identity key.';
comment on column public.omni_profiles.email_verified is
  'Whether the identity provider confirmed the profile email address at sign-in.';
comment on column public.omni_profiles.last_seen_at is
  'Most recent successful profile synchronization time.';
