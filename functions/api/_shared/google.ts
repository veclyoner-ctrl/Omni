export interface OmniGoogleAuthEnv {
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SESSION_SECRET?: string;
  WEBSITE_QUOTA_SECRET?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  GEMINI_API_KEY?: string;
}

export interface VerifiedOmniGoogleUser {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
  expMs?: number;
}

const SESSION_COOKIE_NAME = "omni_auth_session";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const OMNI_SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function getSessionHmacKey(env: OmniGoogleAuthEnv): Promise<CryptoKey | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;
  const seed = (
    env.SESSION_SECRET ||
    env.WEBSITE_QUOTA_SECRET ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.SUPABASE_SECRET_KEY ||
    env.GOOGLE_CLIENT_ID ||
    env.VITE_GOOGLE_CLIENT_ID ||
    env.GEMINI_API_KEY ||
    ""
  ).trim();
  if (!seed) return null;
  const keyBytes = new TextEncoder().encode(`omni-auth-session:${seed}`);
  return crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function parseCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) return part.slice(eq + 1).trim();
  }
  return null;
}

export async function signOmniSessionToken(
  user: { sub: string; email: string; name?: string; picture?: string },
  env: OmniGoogleAuthEnv,
  now = Date.now()
): Promise<{ token: string; expMs: number } | null> {
  const key = await getSessionHmacKey(env);
  if (!key) return null;
  const expMs = now + OMNI_SESSION_TTL_MS;
  const payload = {
    sub: user.sub,
    email: user.email,
    name: user.name || "",
    picture: user.picture && user.picture.startsWith("https://") ? user.picture : "",
    exp: expMs,
  };
  const payloadB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return { token: `${payloadB64}.${sigB64}`, expMs };
}

export async function verifyOmniSessionCookie(
  cookieHeader: string | null | undefined,
  env: OmniGoogleAuthEnv,
  now = Date.now()
): Promise<VerifiedOmniGoogleUser | null> {
  const rawToken = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME);
  if (!rawToken) return null;
  const dot = rawToken.indexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = rawToken.slice(0, dot);
  const sigB64 = rawToken.slice(dot + 1);
  const key = await getSessionHmacKey(env);
  const sigBytes = base64UrlToBytes(sigB64);
  if (!key || !sigBytes) return null;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes as BufferSource,
      new TextEncoder().encode(payloadB64)
    );
    if (!valid) return null;
    const payloadBytes = base64UrlToBytes(payloadB64);
    if (!payloadBytes) return null;
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      sub?: unknown;
      email?: unknown;
      name?: unknown;
      picture?: unknown;
      exp?: unknown;
    };
    const expMs = typeof parsed.exp === "number" ? parsed.exp : 0;
    if (
      !Number.isFinite(expMs) ||
      expMs <= now ||
      typeof parsed.sub !== "string" ||
      !parsed.sub ||
      typeof parsed.email !== "string" ||
      !parsed.email
    ) {
      return null;
    }
    return {
      sub: parsed.sub,
      email: parsed.email,
      name: typeof parsed.name === "string" && parsed.name ? parsed.name : undefined,
      picture:
        typeof parsed.picture === "string" && parsed.picture.startsWith("https://")
          ? parsed.picture
          : undefined,
      expMs,
    };
  } catch {
    return null;
  }
}

export async function createOmniSessionCookieHeader(
  user: { sub: string; email: string; name?: string; picture?: string },
  env: OmniGoogleAuthEnv,
  isHttps: boolean
): Promise<{ header: string; expMs: number } | null> {
  const signed = await signOmniSessionToken(user, env);
  if (!signed) return null;
  const secureFlag = isHttps ? "; Secure" : "";
  return {
    header: `${SESSION_COOKIE_NAME}=${signed.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secureFlag}`,
    expMs: signed.expMs,
  };
}

export function clearOmniSessionCookieHeader(isHttps: boolean): string {
  const secureFlag = isHttps ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
}

export async function verifyOmniGoogleRequest(
  request: Request,
  env: OmniGoogleAuthEnv
): Promise<VerifiedOmniGoogleUser | null> {
  const expectedClientId = (env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || "").trim();
  const authHeader = (request.headers.get("Authorization") || "").trim();

  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim() || "";
    // Explicitly reject malformed Authorization headers without contacting Google
    if (!token) return null;

    if (expectedClientId) {
      try {
        const response = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`
        );
        if (response.ok) {
          const info = (await response.json()) as {
            iss?: string;
            aud?: string;
            email_verified?: string | boolean;
            exp?: string | number;
            sub?: string;
            email?: string;
            name?: string;
            picture?: string;
          };
          const issuerValid =
            info.iss === "https://accounts.google.com" ||
            info.iss === "accounts.google.com";
          const emailVerified =
            info.email_verified === true || info.email_verified === "true";
          const expiresAt = Number(info.exp) * 1000;
          if (
            issuerValid &&
            info.aud === expectedClientId &&
            emailVerified &&
            Number.isFinite(expiresAt) &&
            expiresAt > Date.now() &&
            typeof info.sub === "string" &&
            Boolean(info.sub) &&
            typeof info.email === "string" &&
            Boolean(info.email)
          ) {
            return {
              sub: info.sub,
              email: info.email,
              name: typeof info.name === "string" ? info.name : undefined,
              picture:
                typeof info.picture === "string" && info.picture.startsWith("https://")
                  ? info.picture
                  : undefined,
              expMs: expiresAt,
            };
          }
        }
      } catch {
        // Fall through to signed session cookie check below
      }
    }
  }

  // Fallback to persistent signed 30-day HttpOnly session cookie
  return verifyOmniSessionCookie(request.headers.get("Cookie"), env);
}
