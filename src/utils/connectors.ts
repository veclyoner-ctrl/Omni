import type { CustomApiTool } from "../types";

export const CUSTOM_TOOLS_STORAGE_KEY = "omni_custom_tools_v1";

export interface BuiltInConnectorInfo {
  id: string;
  name: string;
  category: "Email" | "Calendar" | "Cloud Storage" | "Browser" | "Database";
  description: string;
  status: "needs_connect" | "local_only";
  connectInstructions: string;
}

export const BUILT_IN_CONNECTORS: BuiltInConnectorInfo[] = [
  {
    id: "email",
    name: "Email (Gmail / SMTP)",
    category: "Email",
    description: "Draft replies and outreach emails in-app. Sending/reading requires connecting an email account.",
    status: "needs_connect",
    connectInstructions:
      "Connect Gmail OAuth (with gmail.send / gmail.readonly scopes) or configure a server-side email API key (e.g. Resend / SMTP env vars). Until connected, Omni drafts emails only and never sends or reads your inbox.",
  },
  {
    id: "calendar",
    name: "Calendar (Google Calendar)",
    category: "Calendar",
    description: "Plan meetings and schedules in-app or save local reminders. Live events require Google Calendar OAuth.",
    status: "needs_connect",
    connectInstructions:
      "Connect Google Calendar OAuth (calendar.events scope) to read or create real calendar events. Until connected, Omni can create an `.ics` plan/draft or set local Omni reminders in Settings → Reminders.",
  },
  {
    id: "cloud_storage",
    name: "Cloud Storage (Google Drive / Dropbox)",
    category: "Cloud Storage",
    description: "Upload local files directly into chat for parsing. Reading Drive/Dropbox requires OAuth.",
    status: "needs_connect",
    connectInstructions:
      "Connect Google Drive or Dropbox OAuth to browse/sync remote files. Until connected, upload files directly using the + → Files menu in chat.",
  },
  {
    id: "browser_automation",
    name: "Browser Automation",
    category: "Browser",
    description: "Omni can plan test/scraping steps or write Playwright scripts, but cannot directly control your browser.",
    status: "needs_connect",
    connectInstructions:
      "Connect a remote browser worker/API (e.g. Playwright/Puppeteer server) via Settings → Tools if you need live automation. Otherwise Omni generates copy-ready scripts and step plans.",
  },
  {
    id: "database",
    name: "Database (PostgreSQL / MySQL / SQLite)",
    category: "Database",
    description: "Build parameterized SQL queries and schema plans safely. Direct querying requires a backend DB connection.",
    status: "needs_connect",
    connectInstructions:
      "Connect a database via server-side environment variables (never browser-side passwords). Until connected, Omni writes safe SQL queries, schemas, and migration plans only.",
  },
];

export function loadCustomTools(): CustomApiTool[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TOOLS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomTools(tools: CustomApiTool[]): void {
  try {
    localStorage.setItem(CUSTOM_TOOLS_STORAGE_KEY, JSON.stringify(tools.slice(0, 30)));
  } catch {
    // ignore quota errors
  }
}

/**
 * Validate user-provided HTTP API tool URLs:
 * - Only http: and https: schemes allowed (blocks javascript:, file:, data:)
 * - Blocks loopback, private RFC1918, and cloud link-local metadata hosts
 */
export function validateSafeApiUrl(rawUrl: string): { ok: boolean; error?: string; url?: URL } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "Invalid URL format. Include https://." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Only https:// or http:// URLs are allowed." };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.startsWith("169.254.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return {
      ok: false,
      error: "Local, private network, and metadata addresses are blocked for safety.",
    };
  }
  return { ok: true, url: parsed };
}

export function renderTemplateString(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(variables, key) ? variables[key] : ""
  );
}

/**
 * Execute a user-configured custom HTTP API tool directly from the browser.
 * User-supplied keys stay strictly in browser localStorage and are never hardcoded.
 */
export async function runCustomApiTool(
  tool: CustomApiTool,
  variables: Record<string, string> = {}
): Promise<{ ok: boolean; status: number; bodyPreview: string; error?: string }> {
  const urlCheck = validateSafeApiUrl(renderTemplateString(tool.url, variables));
  if (!urlCheck.ok || !urlCheck.url) {
    return { ok: false, status: 0, bodyPreview: "", error: urlCheck.error || "Invalid URL." };
  }

  let headers: Record<string, string> = {};
  if (tool.headersJson.trim()) {
    try {
      const parsed = JSON.parse(renderTemplateString(tool.headersJson, {
        ...variables,
        API_KEY: tool.apiKeyLocal || "",
      }));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string") headers[k] = v;
        }
      }
    } catch {
      return { ok: false, status: 0, bodyPreview: "", error: "Headers must be valid JSON." };
    }
  }

  if (tool.apiKeyLocal && !Object.keys(headers).some((h) => h.toLowerCase() === "authorization")) {
    headers["Authorization"] = `Bearer ${tool.apiKeyLocal}`;
  }

  const init: RequestInit = { method: tool.method, headers };
  if (tool.method !== "GET" && tool.bodyTemplate.trim()) {
    if (!Object.keys(headers).some((h) => h.toLowerCase() === "content-type")) {
      headers["Content-Type"] = "application/json";
    }
    init.body = renderTemplateString(tool.bodyTemplate, variables);
  }

  try {
    const resp = await fetch(urlCheck.url.toString(), init);
    const text = await resp.text();
    return {
      ok: resp.ok,
      status: resp.status,
      bodyPreview: text.slice(0, 4000),
      error: resp.ok ? undefined : `HTTP ${resp.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      bodyPreview: "",
      error:
        err instanceof Error
          ? `${err.message} (note: browser requests require CORS enabled on the target API)`
          : "Network/CORS request failed.",
    };
  }
}
