-- Cover the composite room foreign key for efficient deletes and joins.
create index if not exists omni_usage_ledger_room_fk_idx on public.omni_usage_ledger(user_id, room_id);
