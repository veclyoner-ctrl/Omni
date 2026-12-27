import { handleGeminiVideoRequest, type GeminiVideoEnv } from "../_shared/geminiVideo.ts";

interface Env extends GeminiVideoEnv {
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
}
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

async function verifiedUserId(request: Request, env: Env): Promise<string | null> {
  const token = request.headers.get("Authorization")?.match(/^Bearer\\s+(.+)$/i)?.[1]?.trim() || "";
  const clientId = (env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || "").trim();
  if (!token || !clientId) return null;
  try {
    const response = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(token));
    if (!response.ok) return null;
    const info = await response.json() as {
      iss?: string; aud?: string; sub?: string; email?: string;
      email_verified?: string | boolean; exp?: string | number;
    };
    const issuerOk = info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
    const emailOk = info.email_verified === true || info.email_verified === "true";
    const expiresAt = Number(info.exp) * 1000;
    return issuerOk && info.aud === clientId && emailOk &&
      Number.isFinite(expiresAt) && expiresAt > Date.now() && info.sub && info.email
      ? info.sub
      : null;
  } catch {
    return null;
  }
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
  const userId = await verifiedUserId(request, env);
  if (!userId) {
    return new Response(JSON.stringify({
      error: "Please sign in with Google to generate a video.",
      loginRequired: true,
    }), {
      status: 401,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) },
    });
  }
  const response = await handleGeminiVideoRequest(request, env, userId);
  return withCors(request, response);
}
