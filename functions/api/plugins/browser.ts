import { isSafePublicHttpUrl, isSameOriginRequest } from "../_shared/security.ts";

/** POST /api/plugins/browser — real guarded web fetch/read (issue #51).
 * Honest scope: reads a public URL server-side; it does NOT control the
 * user's browser. SSRF guard re-validates every redirect hop. */
interface EventContext { request: Request; }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

export function htmlToText(html: string): { title: string; text: string } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ").trim().slice(0, 8000);
  return { title, text };
}

export async function onRequestPost({ request }: EventContext): Promise<Response> {
  if (!isSameOriginRequest(request)) return json({ ok: false, error: "Cross-origin request blocked." }, 403);
  let body: any = {};
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  let url = String(body?.url || "").trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  for (let hop = 0; hop <= 3; hop++) {
    if (!isSafePublicHttpUrl(url)) return json({ ok: false, error: "Only public http(s) URLs are allowed; local/private/metadata addresses are blocked." }, 400);
    let res: Response;
    try {
      res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(12000), headers: { "User-Agent": "OmniAssistant/1.0 (+https://omni-98f.pages.dev)", Accept: "text/html,text/plain,application/json;q=0.9,*/*;q=0.5" } });
    } catch (err) {
      return json({ ok: false, error: err instanceof Error ? err.message : "Fetch failed." }, 502);
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get("Location");
      if (!loc) return json({ ok: false, error: "Redirect without Location header." }, 502);
      url = new URL(loc, url).toString();
      continue;
    }
    const type = res.headers.get("Content-Type") || "";
    if (!/(text\/|application\/json)/i.test(type)) return json({ ok: false, error: `Unsupported content type: ${type || "unknown"}` }, 415);
    const raw = (await res.text()).slice(0, 512000);
    const { title, text } = type.includes("html") ? htmlToText(raw) : { title: "", text: raw.replace(/\s+/g, " ").trim().slice(0, 8000) };
    return json({ ok: res.ok, status: res.status, url, title: title || url, items: [{ title: title || url, detail: text.slice(0, 2000) }], text });
  }
  return json({ ok: false, error: "Too many redirects." }, 502);
}
