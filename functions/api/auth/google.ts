import { createOmniSessionCookieHeader, type OmniGoogleAuthEnv } from "../_shared/google.ts";

interface Env extends OmniGoogleAuthEnv {
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SESSION_SECRET?: string;
  WEBSITE_QUOTA_SECRET?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

interface GoogleTokenInfo {
  iss?: string;
  aud?: string;
  azp?: string;
  sub?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
  exp?: string | number;
}

const NEW_USER_CREDITS = 10000;
const UNLIMITED_ALLOWANCE = 999_999;
const REFILL_INTERVAL_MS = 10 * 60 * 60 * 1000;
const SUPABASE_SYNC_TIMEOUT_MS = 4500;
const TOKEN_CLOCK_SKEW_MS = 60_000;
const GOOGLE_VERIFY_TIMEOUT_MS = 8000;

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

function normalizeSupabaseUrl(raw?: string): string {
  const cleaned = (raw || "").trim().replace(/\/+$/, "");
  if (!cleaned) return "";
  return cleaned.replace(/\/rest\/v1$/i, "");
}

function getSupabaseConfig(env: Env): { url: string; key: string; partial: boolean } {
  const url = normalizeSupabaseUrl(env?.SUPABASE_URL || env?.VITE_SUPABASE_URL);
  const key = (env?.SUPABASE_SERVICE_ROLE_KEY || env?.SUPABASE_SECRET_KEY || "").trim();
  const hasUrl = Boolean(url);
  const hasKey = Boolean(key);
  return {
    url: hasUrl ? url : "",
    key: hasKey ? key : "",
    partial: (hasUrl && !hasKey) || (!hasUrl && hasKey),
  };
}

function getAllowedGoogleClientIds(env: Env): string[] {
  const raw = [env?.GOOGLE_CLIENT_ID || "", env?.VITE_GOOGLE_CLIENT_ID || ""]
    .join(",")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(raw));
}

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  if (origin) {
    try {
      const reqOrigin = new URL(request.url).origin;
      const originHost = new URL(origin).hostname;
      if (
        origin === reqOrigin ||
        originHost.endsWith(".pages.dev") ||
        originHost === "localhost" ||
        originHost === "127.0.0.1"
      ) {
        return {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Vary": "Origin",
        };
      }
    } catch {
      // ignore malformed origin header
    }
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  request: Request,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...getCorsHeaders(request),
      ...(extraHeaders || {}),
    },
  });
}

function defaultStatelessAllowances(): AllowancePayload {
  const now = Date.now();
  return {
    imagesRemaining: UNLIMITED_ALLOWANCE,
    imagesLimit: UNLIMITED_ALLOWANCE,
    videoRemaining: UNLIMITED_ALLOWANCE,
    videoLimit: UNLIMITED_ALLOWANCE,
    chatRemaining: UNLIMITED_ALLOWANCE,
    chatLimit: UNLIMITED_ALLOWANCE,
    lastRefillAt: now,
    nextRefillAt: now + REFILL_INTERVAL_MS,
    source: "guest-local",
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchFn: typeof fetch
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function parseCredentialFromBody(request: Request): Promise<string> {
  const contentType = (request.headers.get("Content-Type") || "").toLowerCase();
  const rawText = await request.text().catch(() => "");
  if (!rawText.trim()) return "";

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(rawText);
    return (params.get("credential") || params.get("idToken") || params.get("token") || "").trim();
  }

  try {
    const parsed = JSON.parse(rawText) as {
      credential?: unknown;
      idToken?: unknown;
      id_token?: unknown;
      token?: unknown;
    };
    const candidate =
      (typeof parsed?.credential === "string" && parsed.credential) ||
      (typeof parsed?.idToken === "string" && parsed.idToken) ||
      (typeof parsed?.id_token === "string" && parsed.id_token) ||
      (typeof parsed?.token === "string" && parsed.token) ||
      "";
    return candidate.trim();
  } catch {
    return "";
  }
}

interface SupabaseSyncResult {
  synced: boolean;
  allowances: AllowancePayload;
  isNewUser: boolean;
  createdAt: number;
  profileSource: "supabase" | "google-verified";
  syncStatus: "synced" | "skipped_not_configured" | "skipped_partial_config" | "pending_retry";
  syncErrorCode?: string;
}

async function upsertProfileFallback(
  config: { url: string; key: string },
  user: { id: string; email: string; name: string; avatarUrl?: string },
  fetchFn: typeof fetch
): Promise<boolean> {
  try {
    const nowIso = new Date().toISOString();
    const resp = await fetchWithTimeout(
      `${config.url}/rest/v1/omni_profiles?on_conflict=user_id`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: config.key,
          Authorization: `Bearer ${config.key}`,
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify({
          user_id: user.id,
          email: user.email,
          name: user.name,
          avatar_url: user.avatarUrl || null,
          updated_at: nowIso,
        }),
      },
      SUPABASE_SYNC_TIMEOUT_MS,
      fetchFn
    );
    // 200/201/204 = created/updated; 409 = already exists under unique email/id
    if (resp.ok || resp.status === 409) {
      return true;
    }
    const detail = await resp.text().catch(() => "");
    console.warn("[omni/auth] profile upsert fallback non-ok", {
      status: resp.status,
      detail: detail.slice(0, 160),
    });
    return false;
  } catch (err) {
    console.warn("[omni/auth] profile upsert fallback error", {
      error: err instanceof Error ? err.name : "NETWORK_ERROR",
    });
    return false;
  }
}

/**
 * Best-effort, NON-BLOCKING profile sync with Supabase.
 * - Tries RPC `ensure_new_user_allowances` with a short timeout and one retry.
 * - Falls back to direct upsert on `omni_profiles` if RPC is missing/errored/incomplete.
 * - Tolerates missing tables, RLS errors, duplicate/conflict rows, timeouts, and partial config.
 * - NEVER rejects a valid Google Sign-In.
 */
export async function syncSupabaseProfileBestEffort(
  env: Env,
  user: { id: string; email: string; name: string; avatarUrl?: string },
  fetchFn: typeof fetch = fetch
): Promise<SupabaseSyncResult> {
  const now = Date.now();
  const baseAllowances = defaultStatelessAllowances();
  const config = getSupabaseConfig(env);

  if (config.partial) {
    console.warn("[omni/auth] Supabase env is partially configured; proceeding with verified Google session");
    return {
      synced: false,
      allowances: baseAllowances,
      isNewUser: false,
      createdAt: now,
      profileSource: "google-verified",
      syncStatus: "skipped_partial_config",
    };
  }
  if (!config.url || !config.key) {
    return {
      synced: false,
      allowances: baseAllowances,
      isNewUser: false,
      createdAt: now,
      profileSource: "google-verified",
      syncStatus: "skipped_not_configured",
    };
  }

  let lastErrorCode = "SYNC_FAILED";

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await fetchWithTimeout(
        `${config.url}/rest/v1/rpc/ensure_new_user_allowances`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: config.key,
            Authorization: `Bearer ${config.key}`,
          },
          body: JSON.stringify({
            p_user_id: user.id,
            p_email: user.email,
            p_name: user.name,
            p_avatar_url: user.avatarUrl || null,
          }),
        },
        SUPABASE_SYNC_TIMEOUT_MS,
        fetchFn
      );

      if (resp.ok) {
        const raw = (await resp.json().catch(() => null)) as
          | Array<{
              is_new_user?: boolean;
              created_at?: string;
            }>
          | {
              is_new_user?: boolean;
              created_at?: string;
            }
          | null;
        const row = Array.isArray(raw) ? raw[0] : raw;
        const parsedCreated = row?.created_at ? Date.parse(row.created_at) : now;
        return {
          synced: true,
          allowances: { ...baseAllowances, source: "supabase" },
          isNewUser: Boolean(row?.is_new_user),
          createdAt: Number.isFinite(parsedCreated) ? parsedCreated : now,
          profileSource: "supabase",
          syncStatus: "synced",
        };
      }

      const detail = await resp.text().catch(() => "");
      lastErrorCode = `RPC_${resp.status}`;
      console.warn("[omni/auth] supabase allowances rpc non-ok", {
        attempt: attempt + 1,
        status: resp.status,
        detail: detail.slice(0, 160),
      });

      // Missing RPC (404) or conflict/RLS (409/401/403) won't benefit from repeating the same RPC
      if (resp.status === 404 || resp.status === 400 || resp.status === 401 || resp.status === 403 || resp.status === 409) {
        break;
      }
    } catch (err) {
      lastErrorCode = err instanceof Error ? err.name : "NETWORK_ERROR";
      console.warn("[omni/auth] supabase allowances rpc error", {
        attempt: attempt + 1,
        error: lastErrorCode,
      });
    }

    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  // Fallback: direct profile upsert (handles missing RPC, schema drift, or duplicate rows)
  const upserted = await upsertProfileFallback(config, user, fetchFn);
  if (upserted) {
    return {
      synced: true,
      allowances: { ...baseAllowances, source: "supabase" },
      isNewUser: false,
      createdAt: now,
      profileSource: "supabase",
      syncStatus: "synced",
    };
  }

  // NON-BLOCKING: login MUST still succeed with the verified Google claims.
  return {
    synced: false,
    allowances: baseAllowances,
    isNewUser: false,
    createdAt: now,
    profileSource: "google-verified",
    syncStatus: "pending_retry",
    syncErrorCode: lastErrorCode,
  };
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(context.request),
  });
}

export async function onRequestPost(
  context: EventContext,
  deps?: { fetchFn?: typeof fetch }
): Promise<Response> {
  const { request, env } = context;
  const fetchFn = deps?.fetchFn ?? fetch;

  const credential = await parseCredentialFromBody(request);
  if (!credential) {
    return jsonResponse({ error: "Missing Google sign-in token." }, 400, request);
  }

  const allowedClientIds = getAllowedGoogleClientIds(env);
  if (allowedClientIds.length === 0) {
    return jsonResponse(
      { error: "Google Sign-In is not configured on the server yet (missing GOOGLE_CLIENT_ID)." },
      503,
      request
    );
  }

  let info: GoogleTokenInfo;
  try {
    const verifyResp = await fetchWithTimeout(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
      { method: "GET" },
      GOOGLE_VERIFY_TIMEOUT_MS,
      fetchFn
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
  const audValid =
    typeof info.aud === "string" && allowedClientIds.includes(info.aud.trim());
  const emailVerified = info.email_verified === true || info.email_verified === "true";
  const expMs = Number(info.exp) * 1000;
  const notExpired = Number.isFinite(expMs) && expMs + TOKEN_CLOCK_SKEW_MS > Date.now();

  if (!issuerValid || !audValid || !emailVerified || !notExpired || !info.sub || !info.email) {
    console.warn("[omni/auth] google token verification failed", {
      issuerValid,
      audValid,
      emailVerified,
      notExpired,
      hasSub: Boolean(info.sub),
      hasEmail: Boolean(info.email),
    });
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

  // CRITICAL: Profile sync is strictly NON-BLOCKING. A valid Google credential
  // ALWAYS returns HTTP 200 with a persistent profile session immediately.
  const syncResult = await syncSupabaseProfileBestEffort(
    env,
    {
      id: info.sub,
      email: cleanEmail,
      name: cleanName,
      avatarUrl,
    },
    fetchFn
  );

  const isHttps = request.url.startsWith("https://");
  const sessionCookie = await createOmniSessionCookieHeader(
    {
      sub: info.sub,
      email: cleanEmail,
      name: cleanName,
      picture: avatarUrl,
    },
    env,
    isHttps
  );

  return jsonResponse(
    {
      profile: {
        id: info.sub,
        identityProvider: "google",
        providerSubject: info.sub,
        emailVerified: true,
        profileSource: syncResult.profileSource,
        name: cleanName,
        email: cleanEmail,
        avatarUrl,
        credits: NEW_USER_CREDITS,
        creditSource: "unlimited",
        isNewUser: syncResult.isNewUser,
        allowances: syncResult.allowances,
        createdAt: syncResult.createdAt,
      },
      allowances: syncResult.allowances,
      profileSyncPending: !syncResult.synced && syncResult.syncStatus === "pending_retry",
      profileSyncStatus: syncResult.syncStatus,
      expiresAt: expMs,
      sessionExpiresAt: sessionCookie?.expMs ?? expMs,
      hasSessionCookie: Boolean(sessionCookie),
    },
    200,
    request,
    sessionCookie ? { "Set-Cookie": sessionCookie.header } : undefined
  );
}
