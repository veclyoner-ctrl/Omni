# 03 — Code Quality & Backend Parity Rules

## Imports & Runtime Safety (Critical for Cloud Run & Cloudflare Pages)
- [ ] **Explicit `.ts` extensions** on EVERY relative import, re-export, and dynamic import reachable from `server.ts` and `functions/`. (Production runs `node --experimental-strip-types server.ts`, which crashes with `ERR_MODULE_NOT_FOUND` on extensionless imports.)
- [ ] **Zero Node-only imports** (`node:*`, `fs`, `path`, `crypto` module, `process`-only APIs) anywhere under `functions/`.
- [ ] Guarded automatically by `src/utils/serverImports.test.ts`.

## Cloud Run (`server.ts`) ↔ Cloudflare (`functions/`) Parity
- [ ] Shared policies live in `functions/api/_shared/` (pure Web-standard TypeScript) and are imported by BOTH `server.ts` and `functions/api/*`.
- [ ] Model allowlists (`validateModelId`), thinking gating (`resolveThinkingForModel`), plugin sanitization (`sanitizeSelectedPluginsForUser`), CSRF checks (`isSameOriginRequest`), safe URL checks (`isSafePublicHttpUrl`), and website refinement quota checks (`isLegitimateWebsiteRefinement`) MUST stay identical across both runtimes.
- [ ] Live no-key plugin paths (`Weather` Open-Meteo, `News` Google News RSS, `Wikipedia` REST, `Google Maps` Nominatim, `Translate` `temp: 0`) MUST work on both backends.

## Types, Deduplication & Hygiene
- [ ] Strict TypeScript (`tsc --noEmit` must exit with 0 errors).
- [ ] No unused imports or dead quota stubs presented as active enforcement.
- [ ] Deduplicate shared UI/data logic via `src/utils/*` (`navigation.ts`, `libraryStore.ts`, `plugins.ts`, `connectors.ts`).
- [ ] Keep persisted keys versioned (`omni_builtin_plugins_v1`, `omni_custom_tools_v1`, etc.) and handle corrupt JSON safely without crashing.
