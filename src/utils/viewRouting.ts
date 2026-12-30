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
