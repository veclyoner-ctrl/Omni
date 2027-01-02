import { verifyOmniGoogleRequest, type OmniGoogleAuthEnv } from "../_shared/google.ts";
import { isSameOriginRequest } from "../_shared/security.ts";
import { getShare, deleteShare, type ShareEnv } from "../_shared/shareStore.ts";
interface Env extends OmniGoogleAuthEnv, ShareEnv {}
interface Ctx { request: Request; env: Env; params: { id?: string }; }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
export async function onRequestGet({ env, params }: Ctx): Promise<Response> { const share = await getShare(env, params.id || ""); return share ? json(share) : json({ error: "Shared chat not found." }, 404); }
export async function onRequestDelete({ request, env, params }: Ctx): Promise<Response> {
 if (!isSameOriginRequest(request)) return json({ error: "Cross-origin request blocked." }, 403);
 const user = await verifyOmniGoogleRequest(request, env).catch(() => null);
 if (!user?.sub) return json({ error: "Sign in to delete a share link." }, 401);
 const ok = await deleteShare(env, params.id || "", user.sub);
 return ok ? json({ ok: true }) : json({ error: "Shared chat not found." }, 404);
}
