# Supabase Architecture & 10-Hour Allowance Pools Guide

## Honest Audit Status
- **One live authoritative Supabase project is connected:** `Omni` (region `ap-northeast-1`, currently `ACTIVE_HEALTHY`).
- The repository intentionally contains no live Supabase URL or service-role secret. The server uses the Supabase REST RPC endpoint directly; `@supabase/supabase-js` is not required for this server-only flow.
- Google Sign-In is verified server-side through `oauth2.googleapis.com/tokeninfo` in both `functions/api/auth/google.ts` (Cloudflare Pages) and `server.ts` (Express).
- Both sign-in paths use the verified Google OIDC `sub` as the canonical Omni profile key. Email is profile metadata, not the identity key.
- When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured, sign-in synchronizes the profile and initial allowance pools through `ensure_new_user_allowances`. If either setting is partially configured or the RPC fails, sign-in fails closed with HTTP 503.
- If neither Supabase setting is configured, Express uses `data/omni_store.json` and Cloudflare Pages uses guest-local allowance defaults.
- **Authenticated workspace persistence:** `public.omni_workspace_state` stores chats, projects, library items, and settings as separate JSONB fields keyed by the verified Google subject. Express `GET /api/state` and its four `PUT /api/state/*` routes use the Supabase RPCs when both Supabase server settings are configured; first read migrates existing per-user Express local-store data when no cloud row exists. Cloudflare Pages now has `GET /api/state` and `PUT /api/state/{chats|projects|library|settings}` Functions using the same service-role-only RPCs.
- **Workspace fallback boundary:** Express keeps its local-file fallback only when neither Supabase setting is configured; partial Supabase configuration fails closed. Cloudflare Pages requires both settings for authenticated workspace sync. Guest state and browser-local data remain local; existing Pages browser-local data is uploaded as the user next saves that workspace section. Workspace JSON values are limited to 8 MiB per section.

## Why One Authoritative Project
Omni uses one authoritative Supabase project for profile records, allowance pools, and authenticated workspace state. A second Supabase project does not double allowances or safely merge balances.

## Canonical User / Profile Identity
- Canonical identity: the verified Google OIDC `sub` claim. Do not key accounts by email, because email can change and is not the provider's stable subject identifier.
- `public.omni_profiles.user_id` remains the canonical Omni account key and matches the Google `sub`.
- Migration `supabase/migrations/20261227060826_omni_workspace_state_persistence.sql` adds the workspace table and service-role-only read/write RPCs.
- Migration `supabase/migrations/20261227054056_omni_google_identity_linking.sql` adds `identity_provider`, generated `provider_subject`, `email_verified`, and `last_seen_at`, plus a unique provider/subject index and an activity timestamp trigger. Existing profile IDs and related allowance/ledger rows are preserved.
- Express workspace data is keyed by the verified subject. Legacy email-keyed data is moved only when the existing stored profile's ID proves it belongs to the same Google subject; email equality alone never merges accounts.
- The current Google ID token is **not** a Supabase Auth access token. The current application does not create a Supabase Auth session; server-side profile and initial-allowance provisioning uses the service-role RPC. Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser.
- **Quota enforcement status:** authenticated chat requests in the Express `/api/chat` route now reserve from `chat` through the service-role-only `consume_omni_allowance` RPC. Inline chat image generation and both Express `/api/image` and Cloudflare Pages `functions/api/image.ts` reserve from `images` before calling Gemini.
- Reservations use unique idempotency keys. Provider failures are refunded through the service-role-only `refund_omni_allowance` RPC; the database locks and verifies the original debit and caps the refund at the configured pool limit.
- The authenticated browser flow now treats local allowance data as a display cache and reconciles server-returned balances. It no longer locally debits authenticated chat or image requests. If Supabase URL/service-role configuration is missing or the RPC is unavailable, authenticated server quota operations fail closed rather than falling back to browser-controlled balances.
- **Remaining quota boundary:** guest chat has no verified account identity and remains local-only. Omni AI video generation is server-enforced through authenticated `/api/video/generate` reservations; browser editing/render/export still runs locally and reserves one video credit at export time. Cloudflare Pages also has an `/api/chat` Pages Function; authenticated chat and inline image reservations are enforced there as well.
- **Credit balance limitation:** the Express credit balance is stored in `data/omni_store.json`; Cloudflare Pages returns a stateless default. The Supabase `omni_profiles.credits` column is not currently the source of truth for the app's displayed/deducted credits. API responses now label that source honestly.

## New-User Allowance Pools & 10-Hour Rolling Refill
The intended independent pools are:
- **Images / Posters**: `30/30`
- **Video generation + editing/export**: `4/4`
- **Chat messages**: `200/200`

The database RPC provisions these pools and supports a 10-hour refill cycle. AI video generation uses Gemini Omni 1.2 Flash through the Gemini Interactions API (`/v1beta/interactions`), with a signed job token for status polling and guarded quota refunds. It requires a Gemini API Paid Tier 1 project and may incur Google API charges. Runtime reservations are implemented for authenticated Express chat, Express inline chat image generation, Express `/api/image`, and Cloudflare Pages `/api/image`; provider failures trigger a guarded refund. Authenticated client allowance values are display caches reconciled from server responses, not the enforcement source. The remaining gaps are guest chat (no verified account identity) and browser-only Video Studio editing/export (there is no server-side render/export service for edits). These paths must not be described as server-enforced quota boundaries.

## Environment Variables
Listed as empty placeholders in `.env.example`:

| Variable | Exposure | Purpose |
| :--- | :--- | :--- |
| `SUPABASE_URL` | Server-only | Project URL for REST RPC calls |
| `SUPABASE_ANON_KEY` | Optional public key | Not used for allowance mutations |
| `SUPABASE_SERVICE_ROLE_KEY` | **Strictly server-only secret** | Authorizes server-only RPCs. Never prefix with `VITE_` or commit to Git. |

## Existing Database Migration Setup
The connected project has migration history beyond the two SQL files currently present in this repository. Do not run a blind `supabase db push` from this repository until the missing remote migration files/history have been reconciled. The identity migration filename below now matches the version recorded in the connected project's migration registry:

```
supabase/migrations/20261227054056_omni_google_identity_linking.sql
```

The baseline schema is documented in `supabase/migrations/001_omni_auth_credits.sql`. The identity migration was already applied to the connected project and must not be manually re-applied.
