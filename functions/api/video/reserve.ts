import { reserveOmniAllowance } from "../_shared/allowances.ts";

interface Env {
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}
interface EventContext { request: Request; env: Env; }

function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  return {
    ...(origin && origin === new URL(request.url).origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}
function json(request: Request, body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...cors(request) } });
}
async function verifiedUserId(request: Request, env: Env): Promise<string | null> {
  const token = request.headers.get("Authorization")?.match(/^Bearer\\s+(.+)$/i)?.[1]?.trim() || "";
  const clientId = (env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || "").trim();
  if (!token || !clientId) return null;
  try {
    const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`);
    if (!response.ok) return null;
    const info = await response.json() as { iss?: string; aud?: string; sub?: string; email?: string; email_verified?: string | boolean; exp?: string | number };
    const issuerOk = info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
    const emailOk = info.email_verified === true || info.email_verified === "true";
    const expiresAt = Number(info.exp) * 1000;
    return issuerOk && info.aud === clientId && emailOk && Number.isFinite(expiresAt) && expiresAt > Date.now() && info.sub && info.email ? info.sub : null;
  } catch { return null; }
}
export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: cors(context.request) });
}
export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;
  const userId = await verifiedUserId(request, env);
  if (!userId) return json(request, { error: "Please sign in with Google to export a video.", loginRequired: true }, 401);
  const result = await reserveOmniAllowance(env, userId, "video", "video_studio_export");
  if (!result.ok) {
    const exhausted = result.reason === "exhausted";
    return json(request, {
      error: exhausted ? "Your video export allowance is exhausted. It refills on your 15-hour cycle." : "Video allowance verification is temporarily unavailable.",
      quotaExceeded: exhausted,
      allowance: exhausted ? result.allowance : undefined,
    }, exhausted ? 429 : 503);
  }
  return json(request, {
    reservationKey: result.reservation.idempotencyKey,
    allowance: { pool: "video", remaining: result.reservation.remaining, limit: result.reservation.limit, nextRefillAt: result.reservation.nextRefillAt },
  }, 200);
}
