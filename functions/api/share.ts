import { verifyOmniGoogleRequest, type OmniGoogleAuthEnv } from "./_shared/google.ts";
import { isSameOriginRequest } from "./_shared/security.ts";
import { createShare, validateSharePayload, SHARE_MAX_BYTES, type ShareEnv } from "./_shared/shareStore.ts";
interface Env extends OmniGoogleAuthEnv, ShareEnv {}
interface Ctx { request: Request; env: Env; }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
 if (!isSameOriginRequest(request)) return json({ error: "Cross-origin request blocked." }, 403);
 const user = await verifyOmniGoogleRequest(request, env).catch(() => null);
 if (!user?.sub) return json({ error: "Sign in to create a share link." }, 401);
 const len = Number(request.headers.get("content-length") || 0);
 if (len > SHARE_MAX_BYTES) return json({ error: "Share is too large." }, 413);
 const body = await request.json().catch(() => null);
 const v = validateSharePayload(body);
 if (!v.ok) return json({ error: v.error }, 400);
 const id = await createShare(env, user.sub, v.title, v.messages);
 if (!id) return json({ error: "Share links are unavailable right now. Please try again later." }, 503);
 return json({ id, label: "Shared by a user" }, 201);
}
