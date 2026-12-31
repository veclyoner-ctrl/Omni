import type { AppView } from "../types";

export const ROUTABLE_VIEWS: AppView[] = ["chat", "images", "websiteBuilder", "library", "plugins", "tools", "settings"];

/** Parse "#/plugins" style hashes. Share/auth hashes return null so they keep their own handling. */
export function parseViewHash(hash: string): AppView | null {
  const match = /^#\/([A-Za-z]+)$/.exec(hash.trim());
  if (!match) return null;
  return (ROUTABLE_VIEWS as string[]).includes(match[1]) ? (match[1] as AppView) : null;
}

export function viewHash(view: AppView): string {
  return `#/${view}`;
}

/** True only for "#/something" hashes that are not a real view (a genuine 404 route). */
export function isUnknownViewHash(hash: string): boolean {
  const clean = hash.trim();
  if (!clean.startsWith("#/")) return false;
  if (clean === "#/" || clean === "#/share") return false;
  return parseViewHash(clean) === null;
}

const VIEW_TITLES: Record<string, string> = {
  chat: "Omni",
  images: "Images · Omni",
  websiteBuilder: "Website Builder · Omni",
  library: "Library · Omni",
  plugins: "Plugins · Omni",
  tools: "Smart Tools · Omni",
  settings: "Settings · Omni",
  share: "Shared chat · Omni",
};

/** Browser tab title for a view; an open chat shows its own title. */
export function viewTitle(view: AppView, chatTitle?: string | null): string {
  const clean = (chatTitle || "").trim();
  if (view === "chat" && clean) return `${clean.slice(0, 60)} · Omni`;
  if (view === "share" && clean) return `${clean.slice(0, 60)} · Omni`;
  return VIEW_TITLES[view] || "Omni";
}
