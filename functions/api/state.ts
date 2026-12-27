import { verifyOmniGoogleRequest } from "./_shared/google.ts";
import { readOmniWorkspaceState } from "./_shared/workspace.ts";

interface Env {
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

function corsHeaders(request: Request, methods: string): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  return {
    ...(origin && origin === url.origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function jsonResponse(
  request: Request,
  body: Record<string, unknown>,
  status: number
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders(request, "GET, OPTIONS"),
    },
  });
}

export async function onRequestOptions({ request }: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: corsHeaders(request, "GET, OPTIONS") });
}

export async function onRequestGet({ request, env }: EventContext): Promise<Response> {
  const user = await verifyOmniGoogleRequest(request, env);
  if (!user) {
    return jsonResponse(request, { error: "Please sign in with Google to sync your workspace." }, 401);
  }

  const result = await readOmniWorkspaceState(env, user.sub);
  if (!result.ok) {
    return jsonResponse(
      request,
      { error: "Omni workspace storage is temporarily unavailable. Please try again shortly." },
      503
    );
  }

  return jsonResponse(
    request,
    {
      ...result.data,
      workspaceSource: "supabase",
      workspaceEmpty: !result.data.updated_at,
    },
    200
  );
}
