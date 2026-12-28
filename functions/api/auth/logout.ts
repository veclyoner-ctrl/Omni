import { clearOmniSessionCookieHeader } from "../_shared/google.ts";
import { isSameOriginRequest } from "../_shared/security.ts";

interface EventContext {
  request: Request;
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  if (!isSameOriginRequest(context.request)) {
    return new Response(JSON.stringify({ error: "Cross-origin request blocked." }), {
      status: 403,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
  const isHttps = context.request.url.startsWith("https://");
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": clearOmniSessionCookieHeader(isHttps),
    },
  });
}
