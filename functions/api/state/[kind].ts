import { verifyOmniGoogleRequest } from "../_shared/google.ts";
import { isSameOriginRequest } from "../_shared/security.ts";
import {
  readOmniWorkspaceState, writeOmniWorkspacePart,
  type OmniWorkspaceKind,
} from "../_shared/workspace.ts";

interface Env {
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
  params: { kind?: string };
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
      ...corsHeaders(request, "PUT, OPTIONS"),
    },
  });
}

export async function onRequestOptions({ request }: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: corsHeaders(request, "PUT, OPTIONS") });
}

export async function onRequestPut({ request, env, params }: EventContext): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return jsonResponse(request, { error: "Cross-origin request blocked." }, 403);
  }
  const user = await verifyOmniGoogleRequest(request, env);
  if (!user) {
    return jsonResponse(request, { error: "Please sign in with Google." }, 401);
  }

  const kind = params.kind;
  if (!kind || !["chats", "projects", "library", "settings"].includes(kind)) {
    return jsonResponse(request, { error: "Invalid workspace resource." }, 404);
  }

  const maxBytes = 8 * 1024 * 1024;
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 9 * 1024 * 1024) {
    return jsonResponse(request, { error: "Workspace update exceeds the 8 MiB limit." }, 413);
  }

  let body: Record<string, unknown>;
  try {
    const rawBody = await request.text();
    const actualBytes = new TextEncoder().encode(rawBody).byteLength;
    if (actualBytes > maxBytes) {
      return jsonResponse(request, { error: "Workspace update exceeds the 8 MiB limit." }, 413);
    }
    const parsed = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse(request, { error: "Invalid workspace update." }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse(request, { error: "Invalid JSON workspace update." }, 400);
  }

  let value = body[kind]; if (kind === "settings" && value && typeof value === "object" && !Array.isArray(value)) { const clean = { ...(value as Record<string, unknown>) }; delete clean._omniWebsiteQuota; const existing = await readOmniWorkspaceState(env, user.sub); value = existing.ok && existing.data.settings?._omniWebsiteQuota ? { ...clean, _omniWebsiteQuota: existing.data.settings._omniWebsiteQuota } : clean; }
  if (kind === "chats" && Array.isArray(value)) value = value.slice(0, 120);
  if (kind === "projects" && Array.isArray(value)) value = value.slice(0, 60);
  if (kind === "library" && Array.isArray(value)) value = value.slice(0, 80);

  const result = await writeOmniWorkspacePart(env, user.sub, kind as OmniWorkspaceKind, value);
  if (!result.ok) {
    return jsonResponse(
      request,
      { error: "Omni workspace storage is temporarily unavailable. Please try again shortly." },
      503
    );
  }

  return jsonResponse(request, { ok: true, workspaceSource: "supabase" }, 200);
}
