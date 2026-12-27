import { readServerWebsiteQuota, type WebsiteQuotaEnv } from "../_shared/websiteQuotaStore.ts";

interface EventContext {
  request: Request;
  env: WebsiteQuotaEnv;
}

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  return {
    ...(origin && origin === url.origin
      ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
      : {}),
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

export async function onRequestOptions({ request }: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: getCorsHeaders(request) });
}

export async function onRequestGet({ request, env }: EventContext): Promise<Response> {
  const url = new URL(request.url);
  const tzParam = url.searchParams.get("tzOffset");
  const tzOffsetMinutes = tzParam !== null && tzParam !== "" ? Number(tzParam) : undefined;
  const current = await readServerWebsiteQuota({
    request,
    env,
    tzOffsetMinutes: Number.isFinite(tzOffsetMinutes) ? tzOffsetMinutes : undefined,
  });
  return new Response(JSON.stringify({ quota: current.snapshot }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...getCorsHeaders(request),
    },
  });
}
