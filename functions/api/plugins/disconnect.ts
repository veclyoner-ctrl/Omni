import { verifyOmniGoogleRequest } from "../_shared/google.ts";
import { isSameOriginRequest } from "../_shared/security.ts";
import {
  buildPluginStatusResponse,
  disconnectUserPluginConnection,
  type PluginOAuthEnv,
} from "../_shared/pluginOAuth.ts";
import { getPluginById } from "../../../src/utils/plugins.ts";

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
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function json(request: Request, body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(request),
    },
  });
}

export async function onRequestOptions({ request }: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestPost({ request, env }: EventContext): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return json(request, { error: "Cross-origin request blocked." }, 403);
  }
  const user = await verifyOmniGoogleRequest(request, env);
  if (!user) {
    return json(request, { error: "Please sign in with Google to manage plugin connections." }, 401);
  }

  let body: { pluginId?: unknown } = {};
  try {
    body = (await request.json()) as { pluginId?: unknown };
  } catch {
    return json(request, { error: "Invalid JSON body." }, 400);
  }

  const pluginId = typeof body.pluginId === "string" ? body.pluginId.trim() : "";
  if (!pluginId || !getPluginById(pluginId)) {
    return json(request, { error: "Unknown plugin ID." }, 400);
  }

  const result = await disconnectUserPluginConnection(env, user.sub, pluginId);
  if (!result.ok) {
    return json(
      request,
      { error: result.error || "Failed to disconnect plugin." },
      result.status || 503
    );
  }

  const payload = buildPluginStatusResponse(env, true, result.connections);
  return json(request, { ok: true, pluginId, ...payload }, 200);
}
