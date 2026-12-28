import { handleGeminiVideoRequest, type GeminiVideoEnv } from "../_shared/geminiVideo.ts";
import { verifyOmniGoogleRequest, type OmniGoogleAuthEnv } from "../_shared/google.ts";
import { isSameOriginRequest } from "../_shared/security.ts";

interface Env extends GeminiVideoEnv, OmniGoogleAuthEnv {}
interface EventContext { request: Request; env: Env; }

function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  return {
    ...(origin && origin === new URL(request.url).origin
      ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
      : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function withCors(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(cors(request))) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: cors(context.request) });
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;
  if (!isSameOriginRequest(request)) {
    return new Response(JSON.stringify({ error: "Cross-origin request blocked." }), {
      status: 403,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) },
    });
  }
  const verifiedUser = await verifyOmniGoogleRequest(request, env);
  if (!verifiedUser) {
    return new Response(JSON.stringify({
      error: "Please sign in with Google to generate a video.",
      loginRequired: true,
    }), {
      status: 401,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) },
    });
  }
  const response = await handleGeminiVideoRequest(request, env, verifiedUser.sub);
  return withCors(request, response);
}
