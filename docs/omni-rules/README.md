# Omni Rules Bundle

**Version:** `v1.0.0`  
**Status:** Enforced (single source of truth for product, UX, architecture, permissions, security, and releases)

Every pull request, AI-assisted change, UI tweak, and backend route update MUST follow these rules. Automated regression tests in `src/utils/omniRulesAudit.test.ts`, `src/utils/serverImports.test.ts`, `src/utils/authSession.test.ts`, `src/utils/pluginsFlow.test.ts`, and `src/utils/livePluginData.test.ts` enforce key invariants.

## Index

1. [`01-product-and-ia.md`](./01-product-and-ia.md) — Product principles, canonical navigation & composer order, Poster-under-Images rule, single Sign-in entry, honest capability labeling
2. [`02-ui-ux-system.md`](./02-ui-ux-system.md) — Layout, spacing, required UI states (empty/loading/error/offline), accessibility, keyboard/focus order, mobile rules
3. [`03-code-quality-and-parity.md`](./03-code-quality-and-parity.md) — TypeScript discipline, shared helpers, no dead/duplicate code, explicit `.ts` server imports, Cloud Run `server.ts` ↔ Cloudflare `functions/` parity
4. [`04-permissions-and-security.md`](./04-permissions-and-security.md) — Guest / signed-in permission matrix, least-privilege OAuth, ownership checks, allowlists, CSRF/SSRF/XSS/prompt-injection/upload/quota protections, residual risks
5. [`05-feature-inventory-and-illogical-audit.md`](./05-feature-inventory-and-illogical-audit.md) — Discovered feature inventory and numbered illogical/inconsistent items with fix status & proof
6. [`06-release-checklist.md`](./06-release-checklist.md) — Concise build, lint, test, and production boot checklist

## Existing Companion Docs (Consolidated, Not Duplicated)

- [`../../README.md`](../../README.md) — Project overview, local dev commands, and Supabase runtime status
- [`../../SUPABASE.md`](../../SUPABASE.md) — Authoritative Google identity linking, allowance RPCs, and workspace sync schema
