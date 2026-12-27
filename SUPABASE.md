# Supabase Architecture & 15-Hour Allowance Pools Guide

## Honest Audit Status
- **One live authoritative Supabase project is connected:** `Omni` (region `ap-northeast-1`, currently `ACTIVE_HEALTHY`).
- The repository intentionally contains no live Supabase URL or service-role secret. The server uses the Supabase REST RPC endpoint directly; `@supabase/supabase-js` is not required for this server-only flow.
- Google Sign-In is verified server-side through `oauth2.googleapis.com/tokeninfo` in both `functions/api/auth/google.ts` (Cloudflare Pages) and `server.ts` (Express).
- Both server paths use the verified Google OIDC `sub` as the canonical Omni profile and workspace key. Email is profile metadata, not the identity key.
- When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured, successful sign-in synchronizes the profile and allowance pools through `ensure_new_user_allowances`. If either setting is partially configured or the RPC fails, sign-in fails closed with HTTP 503 instead of silently creating a guest/local identity.
- If neither Supabase setting is configured, Express uses `data/omni_store.json` and Cloudflare Pages uses guest-local allowances. These are development/fallback modes, not cross-device persistence.

## Why One Authoritative Project (No "Double Supabase" Illusion)
Omni uses **one single authoritative Supabase project** for profiles, allowance pools, and refill timestamps. A second Supabase project does **not** double allowances or safely merge balances.

## Canonical User / Profile Identity
- Canonical identity: the verified Google OIDC `sub` claim. Do not key accounts by email, because email can change and is not the provider's stable subject identifier.
- `public.omni_profiles.user_id` remains the canonical Omni account key and matches the Google `sub`.
- Migration `supabase/migrations/20261227000100_omni_google_identity_linking.sql` adds explicit `identity_provider`, generated `provider_subject`, `email_verified`, and `last_seen_at` fields, plus a unique provider/subject index and an activity timestamp trigger. Existing profile IDs and related allowance/ledger rows are preserved.
- Express workspace data is keyed by the verified subject. Legacy email-keyed data is moved only when the existing stored profile's ID matches that same Google subject; email equality alone never merges accounts.
- The current Google ID token is **not** a Supabase Auth access token. Profile and allowance writes therefore remain server-side through the service-role RPC. Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser. Existing RLS policies are defense-in-depth for Supabase-authenticated requests; they do not turn a Google ID token into a Supabase Auth session.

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
