# 06 — Testing & Release Checklist

Run before every GitHub push, Cloud Run publish, or Cloudflare Pages deploy:

- [ ] **Production build**: `npm run build` completes cleanly with `dist/` emitted.
- [ ] **Typecheck / lint**: `npm run lint` (`tsc --noEmit`) exits with **0 errors**.
- [ ] **Unit & regression tests**: `env -u GEMINI_API_KEY npx tsx --test src/utils/*.test.ts` passes all tests, including:
  - `serverImports.test.ts` (explicit `.ts` extensions on `server.ts` and `functions/`, zero Node-only imports in `functions/`)
  - `omniRulesAudit.test.ts` (canonical nav/composer order, single Sign-in entry, Poster-under-Images alias, Think/model rules, server-side permission & security guards)
  - `livePluginData.test.ts` (Weather, News, Wikipedia, Google Maps, disconnected-search refusal guard)
  - `plugins.test.ts` & `pluginsFlow.test.ts`
  - `authSession.test.ts`
  - `libraryStore.test.ts`
- [ ] **Production server boot smoke test**: `NODE_ENV=production node --experimental-strip-types server.ts` on a temporary port returns HTTP `200` on `/` and `/api/health`.
- [ ] **Manual sanity check on live preview**:
  - Guest clicks `Library` → sees local Library (no blocking sign-in dialog).
  - Guest clicks `Plugins` → sees `Connected → Works now → Coming soon`, can enable `Weather` and ask live weather.
  - Composer toolbar reads left→right: `+` → `Think` → `Omni 0.5` → `Mic` → `Send/Voice call`; switching to `Omni 0.1` disables `Think` clearly.
  - `?view=poster` opens `Images` with `Poster` template selected.
  - Website-building prompts in English, Roman Urdu, and Urdu script open the Website Builder; ordered explanations and explicit negations remain text-only.
  - Sidebar has no Websites item; `?view=websites` falls back to chat.
  - Settings → Plans lists Free before Pro and shows no purchase/checkout action.
  - Build in phases displays ordered phase descriptions, current phase, and next action; One go still builds in one step.
  - Sidebar shows single `Sign in` entry for guests; signed-in profile opens `Settings → Account`.

## Known release blocker

- The client and shared server allowance helpers currently return unlimited usage and do not expose the requested 10-hour refill countdown, despite Supabase schema limits of 30 images, 4 videos, and 200 chat messages. The attempted allowance change was denied by the execution environment and was not applied. Do not mark a release that claims these limits/countdowns as complete until this discrepancy is resolved.
