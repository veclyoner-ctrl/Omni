interface Env {
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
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

const NEW_USER_CREDITS = 10000;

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

const REFILL_INTERVAL_MS = 15 * 60 * 60 * 1000;
const NEW_USER_ALLOWANCE_DEFAULTS = {
  imagesLimit: 10,
  videoLimit: 4,
  chatLimit: 200,
};

interface AllowancePayload {
  imagesRemaining: number;
  imagesLimit: number;
  videoRemaining: number;
  videoLimit: number;
  chatRemaining: number;
  chatLimit: number;
  lastRefillAt: number;
  nextRefillAt: number;
  source: "supabase" | "guest-local";
}

function defaultStatelessAllowances(): AllowancePayload {
  const now = Date.now();
  return {
    imagesRemaining: NEW_USER_ALLOWANCE_DEFAULTS.imagesLimit,
    imagesLimit: NEW_USER_ALLOWANCE_DEFAULTS.imagesLimit,
    videoRemaining: NEW_USER_ALLOWANCE_DEFAULTS.videoLimit,
    videoLimit: NEW_USER_ALLOWANCE_DEFAULTS.videoLimit,
    chatRemaining: NEW_USER_ALLOWANCE_DEFAULTS.chatLimit,
    chatLimit: NEW_USER_ALLOWANCE_DEFAULTS.chatLimit,
    lastRefillAt: now,
    nextRefillAt: now + REFILL_INTERVAL_MS,
    source: "guest-local",
  };
}

async function ensureSupabaseAllowances(
  env: Env,
  user: { id: string; email: string; name: string; avatarUrl?: string }
): Promise<{
  allowances: AllowancePayload;
  isNewUser: boolean;
  createdAt: number;
  source: "supabase";
} | null> {
  const baseUrl = (env?.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceKey = (env?.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!baseUrl || !serviceKey) return null;

  try {
    const resp = await fetch(`${baseUrl}/rest/v1/rpc/ensure_new_user_allowances`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({
        p_user_id: user.id,
        p_email: user.email,
        p_name: user.name,
        p_avatar_url: user.avatarUrl || null,
      }),
    });
    if (!resp.ok) {
      console.error("[omni/auth] supabase allowances rpc failed", { status: resp.status });
      return null;
    }
    const raw = (await resp.json()) as
      | Array<{
          images_remaining?: number;
          images_limit?: number;
          video_remaining?: number;
          video_limit?: number;
          chat_remaining?: number;
          chat_limit?: number;
          last_refill_at?: string;
          next_refill_at?: string;
          is_new_user?: boolean;
          created_at?: string;
        }>
      | {
          images_remaining?: number;
          images_limit?: number;
          video_remaining?: number;
          video_limit?: number;
          chat_remaining?: number;
          chat_limit?: number;
          last_refill_at?: string;
          next_refill_at?: string;
          is_new_user?: boolean;
          created_at?: string;
        };
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (row && typeof row.images_remaining === "number") {
      const now = Date.now();
      const parsedLast = row.last_refill_at ? Date.parse(row.last_refill_at) : now;
      const parsedNext = row.next_refill_at ? Date.parse(row.next_refill_at) : now + REFILL_INTERVAL_MS;
      const parsedCreated = row.created_at ? Date.parse(row.created_at) : now;
      const safeNext = Number.isFinite(parsedNext)
        ? Math.min(parsedNext, now + REFILL_INTERVAL_MS)
        : now + REFILL_INTERVAL_MS;
      const safeLast = Number.isFinite(parsedLast) ? Math.min(parsedLast, now) : now;
      const isNewUser = Boolean(row.is_new_user);
      const imagesRemaining =
        isNewUser && row.images_remaining <= 0
          ? NEW_USER_ALLOWANCE_DEFAULTS.imagesLimit
          : Math.max(
              0,
              Math.min(
                row.images_limit ?? NEW_USER_ALLOWANCE_DEFAULTS.imagesLimit,
                Math.floor(row.images_remaining)
              )
            );
      return {
        allowances: {
          imagesRemaining,
          imagesLimit: row.images_limit ?? NEW_USER_ALLOWANCE_DEFAULTS.imagesLimit,
          videoRemaining: row.video_remaining ?? NEW_USER_ALLOWANCE_DEFAULTS.videoLimit,
          videoLimit: row.video_limit ?? NEW_USER_ALLOWANCE_DEFAULTS.videoLimit,
          chatRemaining: row.chat_remaining ?? NEW_USER_ALLOWANCE_DEFAULTS.chatLimit,
          chatLimit: row.chat_limit ?? NEW_USER_ALLOWANCE_DEFAULTS.chatLimit,
          lastRefillAt: safeLast,
          nextRefillAt: safeNext,
          source: "supabase",
        },
        isNewUser: Boolean(row.is_new_user),
        createdAt: Number.isFinite(parsedCreated) ? parsedCreated : now,
        source: "supabase",
      };
    }
    return null;
  } catch (err) {
    console.error("[omni/auth] supabase allowances rpc error", {
      error: err instanceof Error ? err.name : "NETWORK_ERROR",
    });
    return null;
  }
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
  const avatarUrl =
    typeof info.picture === "string" && info.picture.startsWith("https://")
      ? info.picture
      : undefined;

  const supa = await ensureSupabaseAllowances(env, {
    id: info.sub,
    email: cleanEmail,
    name: cleanName,
    avatarUrl,
  });

  const supabaseConfigured = Boolean(
    (env?.SUPABASE_URL || "").trim() || (env?.SUPABASE_SERVICE_ROLE_KEY || "").trim()
  );
  if (supabaseConfigured && !supa) {
    return jsonResponse(
      { error: "Your Omni profile could not be synchronized. Please try signing in again shortly." },
      503,
      request
    );
  }

  const allowances = supa ? supa.allowances : defaultStatelessAllowances();

  return jsonResponse(
    {
      profile: {
        id: info.sub,
        identityProvider: "google",
        providerSubject: info.sub,
        emailVerified: true,
        profileSource: supa ? "supabase" : "guest-local",
        name: cleanName,
        email: cleanEmail,
        avatarUrl,
        credits: NEW_USER_CREDITS,
        creditSource: supa ? supa.source : "stateless-default",
        isNewUser: supa ? supa.isNewUser : false,
        allowances,
        createdAt: supa ? supa.createdAt : Date.now(),
      },
      allowances,
      expiresAt: expMs,
    },
    200,
    request
  );
}
