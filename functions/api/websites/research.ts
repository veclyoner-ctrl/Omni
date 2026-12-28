import {
  researchIncomeProjectWithGemini,
} from "../_shared/websiteBuilderBackend.ts";
import { isSameOriginRequest } from "../_shared/security.ts";

interface Env {
  GEMINI_API_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

function getCorsHeaders(request: Request): Record<string, string> {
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

function json(request: Request, body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...getCorsHeaders(request),
    },
  });
}

export async function onRequestOptions({ request }: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: getCorsHeaders(request) });
}

export async function onRequestPost(
  { request, env }: EventContext,
  deps?: { fetchFn?: typeof fetch }
): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return json(request, { error: "Cross-origin request blocked." }, 403);
  }
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json(request, { error: "Please enter a project idea to research." }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json(request, { error: "Invalid request payload." }, 400);
  }

  const topic = typeof body.topic === "string" ? body.topic.trim() : typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!topic) {
    return json(request, { error: "Please describe the income or online earning project idea first." }, 400);
  }

  const research = await researchIncomeProjectWithGemini(topic.slice(0, 1200), env.GEMINI_API_KEY || "", {
    fetchFn: deps?.fetchFn,
  });

  return json(request, { ok: true, research }, 200);
}
