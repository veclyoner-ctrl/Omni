/**
 * Real Google connectors (Gmail / Calendar / Drive) + Browser fetch client.
 * Conventional GIS incremental authorization with the existing Omni Google
 * client ID. Access tokens live ONLY in memory (never localStorage/DB),
 * expire with Google's token, and are verified server-side in
 * functions/api/plugins/google.ts before any Google API call. (Issue #51)
 */
export type GoogleConnectorId = "email" | "calendar" | "cloud_storage";

export const GOOGLE_CONNECTOR_SCOPES: Record<GoogleConnectorId, string> = {
  email: "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send",
  calendar: "https://www.googleapis.com/auth/calendar.events",
  cloud_storage: "https://www.googleapis.com/auth/drive.readonly",
};

export interface ConnectorItem { title: string; detail: string; }
export interface ConnectorResult { ok: boolean; account?: string; items?: ConnectorItem[]; error?: string; text?: string; title?: string; url?: string; }

const tokenCache = new Map<GoogleConnectorId, { token: string; expiresAt: number }>();

declare global { interface Window { google?: any; } }

function loadGis(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("Browser only."));
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    const script = existing || document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => window.google?.accounts?.oauth2 ? resolve(window.google) : reject(new Error("Google Identity Services failed to load."));
    script.onerror = () => reject(new Error("Google Identity Services failed to load. Check connection and retry."));
    if (!existing) document.head.appendChild(script);
    else if (window.google?.accounts?.oauth2) resolve(window.google);
  });
}

export async function getGoogleConnectorToken(connector: GoogleConnectorId, hintEmail?: string): Promise<string> {
  const cached = tokenCache.get(connector);
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.token;
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
  if (!clientId) throw new Error("VITE_GOOGLE_CLIENT_ID is not configured in this build.");
  const google = await loadGis();
  return new Promise<string>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_CONNECTOR_SCOPES[connector],
      hint: hintEmail || undefined,
      callback: (resp: any) => {
        if (resp?.error || !resp?.access_token) {
          reject(new Error(resp?.error_description || resp?.error || "Google consent was cancelled or denied."));
          return;
        }
        tokenCache.set(connector, { token: resp.access_token, expiresAt: Date.now() + (Number(resp.expires_in) || 3600) * 1000 });
        resolve(resp.access_token);
      },
      error_callback: (err: any) => reject(new Error(err?.message || err?.type || "Google consent popup failed. Allow popups and retry.")),
    });
    client.requestAccessToken({ prompt: cached ? "" : "consent" });
  });
}

export function disconnectGoogleConnector(connector: GoogleConnectorId): void {
  const cached = tokenCache.get(connector);
  tokenCache.delete(connector);
  try { if (cached && window.google?.accounts?.oauth2?.revoke) window.google.accounts.oauth2.revoke(cached.token, () => {}); } catch { /* already gone */ }
}

export function isGoogleConnectorConnected(connector: GoogleConnectorId): boolean {
  const cached = tokenCache.get(connector);
  return Boolean(cached && cached.expiresAt > Date.now());
}

async function postJson(path: string, body: unknown): Promise<ConnectorResult> {
  const res = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) return { ok: false, error: data?.error || `Request failed (${res.status}).`, account: data?.account };
  return data as ConnectorResult;
}

export async function runGoogleConnector(connector: GoogleConnectorId, hintEmail?: string, extra: Record<string, unknown> = {}): Promise<ConnectorResult> {
  try {
    const accessToken = await getGoogleConnectorToken(connector, hintEmail);
    const result = await postJson("/api/plugins/google", { connector, action: "list", accessToken, ...extra });
    if (!result.ok && /invalid or expired|not granted/i.test(result.error || "")) tokenCache.delete(connector);
    return result;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Google connector failed." };
  }
}

export async function runBrowserFetch(url: string): Promise<ConnectorResult> {
  try { return await postJson("/api/plugins/browser", { url }); }
  catch (err) { return { ok: false, error: err instanceof Error ? err.message : "Browser fetch failed." }; }
}
