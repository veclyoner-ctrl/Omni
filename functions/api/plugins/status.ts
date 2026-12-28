import { verifyOmniGoogleRequest } from "../_shared/google.ts";
import {
  buildPluginStatusResponse,
  loadUserPluginConnections,
  type PluginOAuthEnv,
} from "../_shared/pluginOAuth.ts";

interface EventContext {
  request: Request;
  env: PluginOAuthEnv;
}

function corsHeaders(request: Request): Record<string, string> {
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
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestGet({ request, env }: EventContext): Promise<Response> {
  const user = await verifyOmniGoogleRequest(request, env);
  const stored = user ? await loadUserPluginConnections(env, user.sub) : {};
  const payload = buildPluginStatusResponse(env, Boolean(user), stored);

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(request),
    },
  });
}
