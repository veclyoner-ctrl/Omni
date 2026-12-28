import { clearOmniSessionCookieHeader } from "../_shared/google.ts";

interface EventContext {
  request: Request;
}

export async function onRequestPost(context: EventContext): Promise<Response> {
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
