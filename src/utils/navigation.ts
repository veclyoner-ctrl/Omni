import type { AppView } from "../types.ts";

/**
 * Canonical Omni navigation order — single source of truth for Sidebar,
 * mobile drawer, keyboard tab order, and regression tests.
 *
 * Rule: Primary creation first (New chat -> Images),
 * then assets (Library), then extensions (Plugins), then overflow (More),
 * then Projects / Recents, then single Account entry pinned at the bottom.
 *
 * Note: Poster is a mode/template inside Images, NOT a top-level destination.
 */
export interface CanonicalNavItem {
  id: AppView;
  label: string;
}

export const CANONICAL_PRIMARY_NAV_ITEMS: readonly CanonicalNavItem[] = [
  { id: "images", label: "Images" },
  { id: "library", label: "Library" },
  { id: "plugins", label: "Plugins" },
  { id: "tools", label: "More" },
] as const;

export const CANONICAL_SIDEBAR_ORDER: readonly string[] = [
  "new-chat",
  "images",
  "library",
  "plugins",
  "tools",
  "projects",
  "recents",
  "account",
] as const;

/**
 * Canonical composer control order (left -> right = task order & keyboard tab order).
 */
export const CANONICAL_COMPOSER_ORDER: readonly string[] = [
  "attach-tools",
  "think-toggle",
  "model-selector",
  "voice-input",
  "send-or-call",
] as const;

export const CANONICAL_ACCOUNT_SIGN_IN_LABEL = "Sign in" as const;

/**
 * Maps URL `?view=` query values to canonical AppView + optional Images preset.
 * Deep links to `?view=poster` cleanly alias to Images with the Poster template selected.
 */
export function resolveViewAliasFromQuery(
  rawView: string | null | undefined
): { view: AppView; imagesPreset?: string } | null {
  const clean = String(rawView || "").trim().toLowerCase();
  if (!clean) return null;
  if (clean === "websites" || clean === "websitebuilder") {
    return { view: clean === "websitebuilder" ? "websiteBuilder" : "chat" };
  }
  if (clean === "poster" || clean === "posters") {
    return { view: "images", imagesPreset: "poster" };
  }
  const allowed: AppView[] = [
    "chat",
    "images",
    "library",
    "plugins",
    "tools",
    "settings",
    "share",
  ];
  if (allowed.includes(clean as AppView)) {
    return { view: clean as AppView };
  }
  return null;
}
