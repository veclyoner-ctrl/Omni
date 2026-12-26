# Omni entitlement model

The authoritative entitlement schema is introduced by:

- `supabase/migrations/002_omni_entitlement_pools.sql`
- `supabase/migrations/003_index_omni_room_ledger.sql`

## Default package

| Pool | Initial allowance | Refill |
|---|---:|---|
| Images | 30 | Full refill every 15 hours |
| Posters | 30 | Full refill every 15 hours |
| Banners | 30 | Full refill every 15 hours |
| Videos | 10 | Full refill every 15 hours |
| Chat rooms | 10 rooms × 1,000 credits each | Each room refills independently every 15 hours |

Chat credits use `numeric(12,2)` so small fractional charges are supported.

## Server-side API contract

- Call `ensure_omni_entitlements` after verifying the user's identity on a trusted server.
- Call `reserve_omni_usage` with a unique idempotency key before starting a billable operation.
- Call `refund_omni_usage` with a different unique idempotency key when the upstream operation fails.
- Keep all three RPCs restricted to `service_role`. Never ship the service-role key to a browser or mobile client.
- The client must display balances returned by the server; localStorage is not an authority for billing or quotas.

## Current deployment boundary

The migrations and RPCs are applied to the connected Supabase project and smoke-tested. The Cloudflare Pages image/chat handlers are not yet connected to these RPCs. Until that integration and authenticated end-to-end tests are complete, the quota package is **database-ready but not production-enforced**.

Required server secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and the expected Google OAuth client ID. Configure them only in the server runtime's secret manager.
