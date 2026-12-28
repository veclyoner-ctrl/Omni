import { verifyOmniGoogleRequest, type OmniGoogleAuthEnv } from "../_shared/google.ts";

interface EventContext {
  request: Request;
  env: OmniGoogleAuthEnv;
}

export async function onRequestGet(context: EventContext): Promise<Response> {
  const { request, env } = context;
  const user = await verifyOmniGoogleRequest(request, env);
  if (!user) {
    return new Response(JSON.stringify({ authenticated: false }), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
  const cleanName =
    user.name ||
    user.email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return new Response(
    JSON.stringify({
      authenticated: true,
      expiresAt: user.expMs ?? Date.now() + 24 * 60 * 60 * 1000,
      profile: {
        id: user.sub,
        identityProvider: "google",
        providerSubject: user.sub,
        emailVerified: true,
        name: cleanName,
        email: user.email,
        avatarUrl: user.picture,
      },
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }
  );
}
