import { installGeminiKeyRotation, type GeminiKeyEnv } from "./_shared/geminiKeyRotation.ts";
import { verifyOmniGoogleRequest, type OmniGoogleAuthEnv } from "./_shared/google.ts";
import { isSameOriginRequest } from "./_shared/security.ts";
import { clientIpFromHeaders, guardApiRequest, isGuardedApiPath } from "./_shared/apiGuard.ts";
type Env = GeminiKeyEnv & OmniGoogleAuthEnv;
export const onRequest = async (context: { request: Request; env: Env; next: () => Promise<Response> }): Promise<Response> => {
 installGeminiKeyRotation(context.env);
 const url = new URL(context.request.url);
 if (context.request.method === "POST" && isGuardedApiPath(url.pathname)) {
  if (!isSameOriginRequest(context.request)) return Response.json({ ok:false, error:"Origin required" }, { status:403 });
  const user = await verifyOmniGoogleRequest(context.request, context.env).catch(() => null);
  const len = Number(context.request.headers.get("content-length") || "");
  const rejection = guardApiRequest({ path:url.pathname, method:context.request.method, origin:context.request.headers.get("origin"), contentLength:Number.isFinite(len)?len:null, userId:user?.sub || null, ip:clientIpFromHeaders(context.request.headers) });
  if (rejection) return Response.json({ ok:false, error:rejection.error }, { status:rejection.status });
 }
 return context.next();
};
