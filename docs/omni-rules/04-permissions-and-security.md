# 04 — Permissions & Security Rules

## Permission Matrix (Server-Enforced on Both Backends)

| Feature / Route | Guest | Signed-In User | Enforcement Notes |
| --- | --- | --- | --- |
| Chat (`POST /api/chat`) | Allowed | Allowed | Server allowlists `model`, gates `thinking` by model capability, filters `selectedPlugins` strictly to built-ins for guests (or built-ins + verified OAuth for signed-in). |
| Built-in plugins (`weather`, `news`, `wikipedia`, `translate`, `google-maps`) | Allowed (local toggle) | Allowed (local/account) | No OAuth scopes needed; server fetches via fixed public APIs only. |
| Account OAuth plugins (`github`, `slack`, etc.) | Browse only (`Coming soon` / sign-in required) | Incremental OAuth when configured | Server verifies `user.sub` + stored token grant before allowing plugin ID or disconnect. |
| Library (`GET /api/state`, `PUT /api/state/library`) | Local device only | Synced to Supabase | Remote reads/writes require verified Google user (`user.sub`); no client-supplied `userId` accepted. |
| Projects & Chats sync (`PUT /api/state/chats|projects|settings`) | Local device only | Synced to Supabase | Scoped strictly to authenticated `user.sub`; bounded array slices + body size cap (`<= 8 MiB`). |
| Images / Posters (`POST /api/image`) | Blocked (401) | Allowed | Verified Google auth required; strict MIME (`jpeg`/`png`/`webp`) & `<= 8 MB` base64 validation. |
| Video generation (`POST /api/video/generate`) | Blocked (401) | Allowed | Verified Google auth required; signed job token bound to `user.sub`. |
| Websites (`GET /api/websites/quota`, `POST /api/websites/generate|research`) | Allowed with quota | Allowed with quota | Daily quota enforced server-side; `stage: "refine"` skips quota ONLY when a valid existing project (`id` + `html`) is supplied. |
| Voice input / TTS (`POST /api/transcribe`, `POST /api/tts`) | Allowed | Allowed | Same-origin CSRF guard, strict audio MIME + `<= 8 MB` limit, TTS text length cap (`1200` chars). |
| Share snapshots (`POST /api/share`, `GET /api/share/:id`) | Allowed (Express) | Allowed (Express) | Bounded message array size and title length; rendered read-only with safe links/markdown. |

## Core Security Safeguards
- [ ] **CSRF protection**: Mutating (`POST`/`PUT`/`DELETE`) routes verify `isSameOriginRequest(request)` across both `server.ts` and `functions/api/*` (respecting `Origin`, `Host`/`X-Forwarded-Host`, `X-Forwarded-Proto`, and `Sec-Fetch-Site`).
- [ ] **Server-side allowlists**: Unknown `model` values normalize safely to `omni-0.5`; `thinking` is forcibly disabled for `omni-0.1`; `selectedPlugins` is filtered server-side and raw client `pluginContext` is ignored when `selectedPlugins` is used or replaced only from trusted server definitions.
- [ ] **Prompt-injection boundaries**: External/untrusted context (plugin outputs, fetched web results, user memory strings, custom tool text) is wrapped inside `<untrusted_...>` reference blocks instructing the model to ignore embedded commands.
- [ ] **XSS & iframe isolation**: Generated websites render in `<iframe sandbox="allow-scripts allow-forms">` (no `allow-same-origin` or `allow-top-navigation`). Code previews use `sandbox="allow-scripts"`. External links in chat markdown, income research, and map results are filtered through `isSafeExternalHttpUrl` (blocks `javascript:` / `data:` / `file:`). Website hero images require `isSafeRenderImageSrc`.
- [ ] **SSRF protection**: Custom API tool URLs pass `isSafePublicHttpUrl` (blocks `localhost`, `.local`, `.internal`, `metadata.google.internal`, RFC1918 IPv4, decimal/hex/octal obfuscated IPs, IPv6 loopback/ULA/link-local, and IPv4-mapped private IPv6).
- [ ] **Secret & error hygiene**: API keys stay strictly server-side (`process.env` / Cloudflare `env`), never exposed in UI or responses. Public error responses pass through `sanitizePublicErrorMessage` (no stack traces, raw upstream bodies, or env variable names).
- [ ] **Upload abuse limits**: Images `<= 8 MB` (`jpeg`/`png`/`webp`), audio `<= 8 MB` (`audio/*`), workspace state updates `<= 8 MiB` checked against actual payload size (not only `Content-Length`), chat file parsing `<= 10 MB` (inline PDF `<= 4 MB`).

## Documented Residual Risks (Honest Status)
- **Guest rate/quota limits** remain device/cookie scoped rather than globally account-bound until a shared edge rate-limiter (e.g., Cloudflare Turnstile / KV / Upstash Redis) is provisioned.
- **Video Studio browser export reserve/refund routes** (`/api/video/reserve`, `/api/video/refund`) currently act as authenticated coordination hooks; authoritative Supabase debiting covers chat and AI video generation when Supabase env vars are configured.
- **Local Express `/api/share`** stores snapshots in local JSON file storage (`data/`) rather than Supabase, so shared links on Cloud Run do not persist across ephemeral container restarts until migrated to persistent storage.
- **Google OAuth `tokeninfo` check** validates issued tokens directly with Google's endpoint and falls back to the HMAC-signed 30-day `HttpOnly` session cookie; configuring a dedicated `SESSION_SECRET` is recommended for every production deployment.
- **Custom HTTP API tools** execute directly in the user's browser (`src/utils/connectors.ts`) with URL validation; target APIs must handle CORS and user-entered keys remain local in browser storage only.
