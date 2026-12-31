import { verifyOmniGoogleRequest, type OmniGoogleAuthEnv } from "../_shared/google.ts";
import { isSameOriginRequest } from "../_shared/security.ts";

/**
 * POST /api/plugins/google — real Gmail / Calendar / Drive access (issue #51).
 * The browser obtains a short-lived Google access token via Google Identity
 * Services incremental authorization (existing Omni client ID, no secret).
 * This endpoint never stores the token: it verifies token audience + scope
 * and that the token's Google subject matches the signed-in Omni user, then
 * calls the official Google API and returns a small, honest summary.
 */
interface EventContext { request: Request; env: OmniGoogleAuthEnv; }

type ConnectorId = "email" | "calendar" | "cloud_storage";

export const GOOGLE_CONNECTOR_SCOPES: Record<ConnectorId, string[]> = {
  email: ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.send"],
  calendar: ["https://www.googleapis.com/auth/calendar.events"],
  cloud_storage: ["https://www.googleapis.com/auth/drive.readonly"],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

async function googleJson(url: string, token: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers || {}) },
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function googleError(data: any, fallback: string): string {
  const msg = data?.error?.message || data?.error_description || data?.error;
  const text = typeof msg === "string" ? msg : fallback;
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(text)) {
    return `${text} — enable this API in Google Cloud Console for the Omni project, then reconnect.`;
  }
  return text;
}

export async function onRequestPost({ request, env }: EventContext): Promise<Response> {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Cross-origin request blocked." }, 403);
  const user = await verifyOmniGoogleRequest(request, env).catch(() => null);
  if (!user) return json({ ok: false, error: "Sign in with Google first, then connect this connector." }, 401);
  const clientId = (env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || "").trim();
  if (!clientId) return json({ ok: false, error: "GOOGLE_CLIENT_ID is not configured on the server." }, 503);

  let body: any = {};
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const connector = body?.connector as ConnectorId;
  const action = typeof body?.action === "string" ? body.action : "list";
  const token = typeof body?.accessToken === "string" ? body.accessToken.trim() : "";
  if (!GOOGLE_CONNECTOR_SCOPES[connector]) return json({ ok: false, error: "Unknown Google connector." }, 400);
  if (!token) return json({ ok: false, error: "Google access token missing — connect the connector first." }, 400);

  // Verify the access token really belongs to this Omni user + client + scope.
  const info = await googleJson(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`, token).catch(() => null);
  if (!info?.ok) return json({ ok: false, error: "Google access token is invalid or expired — reconnect." }, 401);
  const aud = info.data?.aud || info.data?.azp || "";
  if (aud !== clientId) return json({ ok: false, error: "Google token was issued for a different client." }, 403);
  const granted = String(info.data?.scope || "").split(/\s+/);
  const required = GOOGLE_CONNECTOR_SCOPES[connector];
  if (!required.some((s) => granted.includes(s))) {
    return json({ ok: false, error: `Required Google scope not granted (${required.join(" ")}). Reconnect and allow access.` }, 403);
  }
  const me = await googleJson("https://openidconnect.googleapis.com/v1/userinfo", token).catch(() => null);
  if (!me?.ok || !me.data?.sub) return json({ ok: false, error: "Could not verify Google account for this token." }, 401);
  if (me.data.sub !== user.sub) return json({ ok: false, error: "Connected Google account does not match your Omni sign-in account." }, 403);
  const account = typeof me.data.email === "string" ? me.data.email : user.email;

  try {
    if (connector === "email") {
      if (action === "send") {
        if (body?.confirm !== true) return json({ ok: false, error: "Sending email requires explicit confirmation." }, 400);
        const to = String(body?.to || "").trim();
        const subject = String(body?.subject || "").trim().slice(0, 200);
        const text = String(body?.text || "").slice(0, 10000);
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to) || !subject || !text) return json({ ok: false, error: "Valid to, subject and text are required to send." }, 400);
        const raw = btoa(unescape(encodeURIComponent(`To: ${to}\r\nSubject: ${subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text}`))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        const sent = await googleJson("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", token, { method: "POST", body: JSON.stringify({ raw }) });
        if (!sent.ok) return json({ ok: false, error: googleError(sent.data, "Gmail send failed."), account }, sent.status);
        return json({ ok: true, connector, account, items: [{ title: `Email sent to ${to}`, detail: subject }] });
      }
      const q = encodeURIComponent(String(body?.query || "in:inbox").slice(0, 200));
      const list = await googleJson(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&q=${q}`, token);
      if (!list.ok) return json({ ok: false, error: googleError(list.data, "Gmail list failed."), account }, list.status);
      const ids: string[] = (list.data?.messages || []).map((m: any) => m.id).filter(Boolean).slice(0, 10);
      const items = [];
      for (const id of ids) {
        const msg = await googleJson(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`, token);
        const headers = msg.data?.payload?.headers || [];
        const get = (n: string) => headers.find((h: any) => String(h.name).toLowerCase() === n)?.value || "";
        items.push({ title: get("subject") || "(no subject)", detail: [get("from"), get("date"), msg.data?.snippet || ""].filter(Boolean).join(" · ").slice(0, 300) });
      }
      return json({ ok: true, connector, account, items });
    }
    if (connector === "calendar") {
      if (action === "create") {
        if (body?.confirm !== true) return json({ ok: false, error: "Creating a calendar event requires explicit confirmation." }, 400);
        const summary = String(body?.summary || "").trim().slice(0, 200);
        const start = String(body?.start || "").trim();
        const end = String(body?.end || "").trim();
        if (!summary || Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end))) return json({ ok: false, error: "Summary, start and end (ISO dates) are required." }, 400);
        const created = await googleJson("https://www.googleapis.com/calendar/v3/calendars/primary/events", token, { method: "POST", body: JSON.stringify({ summary, start: { dateTime: new Date(start).toISOString() }, end: { dateTime: new Date(end).toISOString() } }) });
        if (!created.ok) return json({ ok: false, error: googleError(created.data, "Calendar create failed."), account }, created.status);
        return json({ ok: true, connector, account, items: [{ title: summary, detail: created.data?.htmlLink || "Event created" }] });
      }
      const timeMin = encodeURIComponent(new Date().toISOString());
      const list = await googleJson(`https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=10&singleEvents=true&orderBy=startTime&timeMin=${timeMin}`, token);
      if (!list.ok) return json({ ok: false, error: googleError(list.data, "Calendar list failed."), account }, list.status);
      const items = (list.data?.items || []).map((e: any) => ({ title: e.summary || "(untitled event)", detail: [e.start?.dateTime || e.start?.date || "", e.location || ""].filter(Boolean).join(" · ") }));
      return json({ ok: true, connector, account, items });
    }
    const query = String(body?.query || "").trim().slice(0, 100).replace(/['\\]/g, "");
    const q = query ? `&q=${encodeURIComponent(`name contains '${query}' and trashed = false`)}` : "&q=trashed%20%3D%20false";
    const list = await googleJson(`https://www.googleapis.com/drive/v3/files?pageSize=10&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,webViewLink)${q}`, token);
    if (!list.ok) return json({ ok: false, error: googleError(list.data, "Drive list failed."), account }, list.status);
    const items = (list.data?.files || []).map((f: any) => ({ title: f.name || "(unnamed file)", detail: [f.mimeType || "", f.modifiedTime || "", f.webViewLink || ""].filter(Boolean).join(" · ") }));
    return json({ ok: true, connector, account, items });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : "Google connector request failed.", account }, 502);
  }
}
