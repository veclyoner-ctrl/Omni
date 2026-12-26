/**
 * Official external login/connect URLs for every plugin in Omni's catalog.
 *
 * Honesty rule: Omni currently has NO third-party OAuth callback / token exchange
 * configured for these services. Opening an official login URL in a new tab
 * NEVER marks a plugin "Connected". A plugin may only show "Connected" after a
 * real verified OAuth/callback connection.
 */
export const PLUGIN_CONNECT_URLS: Record<string, string> = {
  supabase: "https://supabase.com/dashboard/sign-in",
  github: "https://github.com/login",
  "google-ai-studio": "https://aistudio.google.com/",
  gemini: "https://gemini.google.com/",
  chatgpt: "https://chatgpt.com/auth/login",
  claude: "https://claude.ai/login",
  drive:
    "https://accounts.google.com/ServiceLogin?service=wise&continue=https%3A%2F%2Fdrive.google.com%2F",
  gmail:
    "https://accounts.google.com/ServiceLogin?service=mail&continue=https%3A%2F%2Fmail.google.com%2F",
  calendar:
    "https://accounts.google.com/ServiceLogin?service=cl&continue=https%3A%2F%2Fcalendar.google.com%2F",
  firebase: "https://console.firebase.google.com/",
  vercel: "https://vercel.com/login",
  notion: "https://www.notion.so/login",
  youtube:
    "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F",
  whatsapp: "https://web.whatsapp.com/",
  stripe: "https://dashboard.stripe.com/login",
};

export const CONNECTOR_OFFICIAL_URLS: Record<string, string> = {
  email:
    "https://accounts.google.com/ServiceLogin?service=mail&continue=https%3A%2F%2Fmail.google.com%2F",
  calendar:
    "https://accounts.google.com/ServiceLogin?service=cl&continue=https%3A%2F%2Fcalendar.google.com%2F",
  cloud_storage:
    "https://accounts.google.com/ServiceLogin?service=wise&continue=https%3A%2F%2Fdrive.google.com%2F",
  browser_automation: "https://playwright.dev/docs/intro",
  database: "https://supabase.com/dashboard/sign-in",
};

export const PLUGIN_LOGIN_OPENED_TEXT =
  "Login opened — finish signing in there, then return. Not connected yet.";

export function getPluginConnectUrl(pluginId: string): string | null {
  const raw = PLUGIN_CONNECT_URLS[pluginId];
  return raw && isValidOfficialPluginUrl(raw) ? raw : null;
}

export function isValidOfficialPluginUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".local") ||
    host === "example.com" ||
    host.endsWith(".example.com") ||
    host === "example.org" ||
    host === "example.net" ||
    host.includes("placeholder") ||
    host.includes("your-domain")
  ) {
    return false;
  }
  return host.includes(".");
}

export interface PluginConnectResult {
  ok: boolean;
  pluginId: string;
  url: string | null;
  openedWindow: boolean;
  connected: false;
  statusText: string;
}

/**
 * Synchronously opens the official login/connect page in a new tab using
 * `noopener,noreferrer`. NEVER marks the plugin as connected because Omni
 * cannot verify third-party sign-in without an OAuth callback/token check.
 */
export function openPluginConnectPage(
  pluginId: string,
  openFn?: (url: string, target: string, features: string) => unknown
): PluginConnectResult {
  const url = getPluginConnectUrl(pluginId);
  if (!url) {
    return {
      ok: false,
      pluginId,
      url: null,
      openedWindow: false,
      connected: false,
      statusText: "No official connect URL configured for this plugin.",
    };
  }

  const opener =
    openFn ??
    (typeof window !== "undefined" && typeof window.open === "function"
      ? (u: string, t: string, f: string) => window.open(u, t, f)
      : null);

  let openedWindow = false;
  if (opener) {
    try {
      const handle = opener(url, "_blank", "noopener,noreferrer");
      openedWindow = handle !== null;
    } catch {
      openedWindow = false;
    }
  }

  return {
    ok: true,
    pluginId,
    url,
    openedWindow,
    connected: false,
    statusText: PLUGIN_LOGIN_OPENED_TEXT,
  };
}
