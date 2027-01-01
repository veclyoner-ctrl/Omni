interface Env { GOOGLE_CLIENT_ID?: string; VITE_GOOGLE_CLIENT_ID?: string; }
interface EventContext { request: Request; env: Env; }
export async function onRequestGet(context: EventContext): Promise<Response> {
  const googleClientId = (context.env?.GOOGLE_CLIENT_ID || context.env?.VITE_GOOGLE_CLIENT_ID || "").trim();
  return new Response(JSON.stringify({ googleClientId, googleAuth: googleClientId ? "configured" : "not-configured" }), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache, no-store, must-revalidate" } });
}
