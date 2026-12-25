interface Env {
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

interface GoogleTokenInfo {
  iss?: string;
  aud?: string;
  sub?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
  exp?: string | number;
}

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin && origin === url.origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function jsonResponse(body: Record<string, unknown>, status: number, request: Request): Response {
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

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(context.request),
  });
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;

  let body: { credential?: string };
  try {
    body = (await request.json()) as { credential?: string };
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400, request);
  }

  const credential = typeof body?.credential === "string" ? body.credential.trim() : "";
  if (!credential) {
    return jsonResponse({ error: "Missing Google sign-in token." }, 400, request);
  }

  const expectedClientId = (env?.GOOGLE_CLIENT_ID || env?.VITE_GOOGLE_CLIENT_ID || "").trim();
  if (!expectedClientId) {
    return jsonResponse(
      { error: "Google Sign-In is not configured on the server yet (missing GOOGLE_CLIENT_ID)." },
      503,
      request
    );
  }

  let info: GoogleTokenInfo;
  try {
    const verifyResp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!verifyResp.ok) {
      return jsonResponse({ error: "Invalid or expired Google sign-in token." }, 401, request);
    }
    info = (await verifyResp.json()) as GoogleTokenInfo;
  } catch {
    return jsonResponse({ error: "Could not verify Google sign-in right now." }, 502, request);
  }

  const issuerValid =
    info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
  const audValid = info.aud === expectedClientId;
  const emailVerified = info.email_verified === true || info.email_verified === "true";
  const expMs = Number(info.exp) * 1000;
  const notExpired = Number.isFinite(expMs) && expMs > Date.now();

  if (!issuerValid || !audValid || !emailVerified || !notExpired || !info.sub || !info.email) {
    return jsonResponse({ error: "Google sign-in token verification failed." }, 401, request);
  }

  const cleanEmail = info.email.trim().toLowerCase();
  const cleanName =
    (typeof info.name === "string" && info.name.trim()) ||
    cleanEmail.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  return jsonResponse(
    {
      profile: {
        id: info.sub,
        name: cleanName,
        email: cleanEmail,
        avatarUrl: typeof info.picture === "string" && info.picture.startsWith("https://") ? info.picture : undefined,
        credits: 10000,
        createdAt: Date.now(),
      },
      expiresAt: expMs,
    },
    200,
    request
  );
}
