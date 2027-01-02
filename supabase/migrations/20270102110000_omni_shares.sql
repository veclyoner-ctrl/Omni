create table if not exists public.omni_shares (
 id text primary key check (id ~ '^[a-f0-9]{32,}$'),
 owner_id text not null,
 title text not null default 'Shared chat',
 messages jsonb not null check (jsonb_typeof(messages) = 'array'),
 created_at timestamptz not null default now()
);
alter table public.omni_shares enable row level security;
revoke all on public.omni_shares from anon, authenticated;
create index if not exists omni_shares_owner_idx on public.omni_shares(owner_id);
