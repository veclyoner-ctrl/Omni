# Supabase Architecture & 15-Hour Allowance Pools Guide

## Honest Audit Status
- **Configured Supabase projects in this repository right now: `0`.**
- `@supabase/supabase-js` is not installed, and no live Supabase project URL, anon key, or service role key is present.
- Google Sign-In verifies Google ID tokens server-side via `oauth2.googleapis.com/tokeninfo` in both `functions/api/auth/google.ts` (Cloudflare Pages) and `server.ts` (Express).
- Without Supabase configured:
  - **Express (`server.ts`)** tracks allowances and idempotent signup grants inside local disk file `data/omni_store.json` (`source: "local-store"`).
  - **Cloudflare Pages (`functions/api/auth/google.ts`)** returns the initial allowance pools (`source: "guest-local"`), enforced gracefully client-side via `localStorage` until `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured for persistent cross-device enforcement.

## Why One Authoritative Project (No "Double Supabase" Illusion)
Omni uses **one single authoritative Supabase project** for profiles, allowance pools, and refill timestamps. A second Supabase project does **not** double allowances or safely merge balances.

## New-User Allowance Pools & 15-Hour Rolling Refill
Every genuinely new user receives these **independent pools** on first login:
- **Images / Posters**: `10/10` (image generation + image editing + poster creation combined)
- **Video editing**: `4/4` (video editing / video generation jobs)
- **Chat messages**: `200/200` (Omni Brain text tools count as chat unless generating media)

All pools automatically refill to FULL **every 15 hours from the user's own refill timestamp** (NOT midnight):
- Server-enforced and idempotent via `public.ensure_new_user_allowances(...)` and `public.consume_omni_allowance(...)` (`UNIQUE (grant_key)` with `signup:<user_id>`).
- Refreshes and re-logins never double-grant or reset timestamps.
- If multiple 15-hour windows pass before the user returns, `next_refill_at` advances cleanly past `now()` in 15-hour increments (`floor(elapsed / 15h) + 1`).
- When any pool reaches `0`, Omni writes **no** refusal/limit text in chat — only a small black pill showing the ticking `HH:MM:SS` refill countdown above the message input box.

## Environment Variables (Configure Server-Side Only)
Listed as empty placeholders in `.env.example`:

| Variable | Exposure | Purpose |
| :--- | :--- | :--- |
| `SUPABASE_URL` | Server-only | Project URL for REST RPC calls (`/rest/v1/rpc/ensure_new_user_allowances`) |
| `SUPABASE_ANON_KEY` | Optional public key | Never used for allowance mutations |
| `SUPABASE_SERVICE_ROLE_KEY` | **Strictly server-only secret** | Authorizes `SECURITY DEFINER` RPCs. **Never** prefix with `VITE_` or commit to Git. |

## One-Time Manual Setup Steps
1. Create **one** Supabase project in the Supabase Dashboard.
2. Run the full SQL file once in the **SQL Editor**:
   ```
   supabase/migrations/001_omni_auth_credits.sql
   ```
   This creates `omni_profiles`, `omni_allowances`, `omni_credit_grants`, `omni_allowance_ledger`, strict RLS policies (read-own-only for authenticated users; mutations strictly via `service_role`), `ensure_new_user_allowances`, and `consume_omni_allowance`.
3. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Cloudflare Pages Environment Variables (and local `.env` for Express), then redeploy/restart.
