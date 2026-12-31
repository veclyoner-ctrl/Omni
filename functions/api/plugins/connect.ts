import { verifyOmniGoogleRequest } from "../_shared/google.ts";
import { isSameOriginRequest } from "../_shared/security.ts";
import {
  isAccountPluginId,
  sanitizeAccountPluginCredentials,
  verifyAccountPlugin,
  type AccountPluginEnv,
} from "../_shared/accountPlugins.ts";

interface EventContext {
  request: Request;
  env: AccountPluginEnv & Record<string, string | undefined>;
}

function json(request: Request, body: Record<string, unknown>, status: number): Response {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(origin && origin === url.origin
        ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
        : {}),
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204 });
}

/**
 * POST /api/plugins/connect — ChatGPT-style "connect account" step.
 * Verifies the user's own GitHub/Supabase/OpenAI/Anthropic credential with a
 * real provider API call. The credential is NOT stored server-side and is
 * never echoed back; the browser keeps it locally and sends it per chat
 * request, where it is used against the same real API.
 */
export async function onRequestPost({ request, env }: EventContext): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return json(request, { error: "Cross-origin request blocked." }, 403);
  }
  const user = await verifyOmniGoogleRequest(request, env);
  if (!user) {
    return json(request, { error: "Please sign in with Google to connect account plugins." }, 401);
  }
  let body: { pluginId?: unknown; credential?: unknown } = {};
  try {
    body = (await request.json()) as { pluginId?: unknown; credential?: unknown };
  } catch {
    return json(request, { error: "Invalid JSON body." }, 400);
  }
  const pluginId = typeof body.pluginId === "string" ? body.pluginId.trim() : "";
  if (!isAccountPluginId(pluginId)) {
    return json(request, { error: "Unknown account plugin." }, 400);
  }
  const creds = sanitizeAccountPluginCredentials({ [pluginId]: body.credential });
  const result = await verifyAccountPlugin(pluginId, creds[pluginId] || {}, env);
  if (!result.ok) {
    return json(request, { ok: false, pluginId, error: result.error || "Connection verify nahi hua." }, 422);
  }
  return json(request, { ok: true, pluginId, accountLabel: result.accountLabel || pluginId, connectedAt: Date.now() }, 200);
}
