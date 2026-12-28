import {
  consumeWebsiteQuotaSlot,
  getWebsiteQuotaSnapshot,
  normalizeStoredWebsiteQuota,
  type StoredWebsiteQuotaRecord,
} from "../../../src/utils/websiteQuota.ts";
import type { WebsiteQuotaSnapshot } from "../../../src/types.ts";
import { verifyOmniGoogleRequest, type OmniGoogleAuthEnv } from "./google.ts";
import {
  readOmniWorkspaceState,
  writeOmniWorkspacePart,
  type OmniWorkspaceEnv,
} from "./workspace.ts";

export interface WebsiteQuotaEnv extends OmniGoogleAuthEnv, OmniWorkspaceEnv {
  GEMINI_API_KEY?: string;
  WEBSITE_QUOTA_SECRET?: string;
}

const COOKIE_NAME = "omni_wb_quota";
function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "==".slice((str.length * 3) % 4 || 0);
    const bin = atob(padded.replace(/={3}$/, "=").slice(0, str.length + ((4 - (str.length % 4)) % 4)));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function getHmacKey(env: WebsiteQuotaEnv): Promise<CryptoKey | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;
  const seed = (
    env.WEBSITE_QUOTA_SECRET ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    env.GOOGLE_CLIENT_ID ||
    env.VITE_GOOGLE_CLIENT_ID ||
    env.GEMINI_API_KEY ||
    ""
  ).trim();
  // Never generate randomness at module initialization in Workers. If no stable
  // secret is configured, skip signed guest cookies rather than using an
  // isolate-local random key that cannot be verified by another isolate.
  if (!seed) return null;
  const rawKey = new TextEncoder().encode(`omni-website-quota:${seed}`);
  return crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function signRecord(env: WebsiteQuotaEnv, record: StoredWebsiteQuotaRecord): Promise<string> {
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify(record)));
  const key = await getHmacKey(env);
  if (!key) return payload;
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

async function verifySignedCookie(
  env: WebsiteQuotaEnv,
  rawCookie: string | undefined
): Promise<StoredWebsiteQuotaRecord | null> {
  if (!rawCookie) return null;
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return null;
  const [payload, sigB64] = parts;
  const key = await getHmacKey(env);
  const sigBytes = fromBase64Url(sigB64);
  if (!key || !sigBytes) return null;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      new TextEncoder().encode(payload)
    );
    if (!valid) return null;
    const payloadBytes = fromBase64Url(payload);
    if (!payloadBytes) return null;
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes));
    return normalizeStoredWebsiteQuota(parsed);
  } catch {
    return null;
  }
}

function parseCookieHeader(request: Request, name: string): string | undefined {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}

export function buildQuotaSetCookieHeader(request: Request, signedValue: string): string {
  const isHttps = new URL(request.url).protocol === "https:";
  return [
    `${COOKIE_NAME}=${encodeURIComponent(signedValue)}`,
    "Path=/",
    "Max-Age=172800",
    "HttpOnly",
    isHttps ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax",
  ].join("; ");
}

export async function readServerWebsiteQuota(options: {
  request: Request;
  env: WebsiteQuotaEnv;
  tzOffsetMinutes?: number;
  now?: number;
}): Promise<{
  userSub: string | null;
  record: StoredWebsiteQuotaRecord;
  snapshot: WebsiteQuotaSnapshot;
  existingSettings: Record<string, unknown> | null;
}> {
  const now = options.now ?? Date.now();
  const user = await verifyOmniGoogleRequest(options.request, options.env);
  if (user) {
    const state = await readOmniWorkspaceState(options.env, user.sub);
    if (state.ok) {
      const settings = state.data.settings || {};
      const record = normalizeStoredWebsiteQuota(
        settings._omniWebsiteQuota,
        now,
        options.tzOffsetMinutes
      );
      return {
        userSub: user.sub,
        record,
        snapshot: getWebsiteQuotaSnapshot(record, now, options.tzOffsetMinutes),
        existingSettings: settings,
      };
    }
  }

  const cookieVal = parseCookieHeader(options.request, COOKIE_NAME);
  const fromCookie = await verifySignedCookie(options.env, cookieVal);
  const record = normalizeStoredWebsiteQuota(fromCookie, now, options.tzOffsetMinutes);
  return {
    userSub: user?.sub || null,
    record,
    snapshot: getWebsiteQuotaSnapshot(record, now, options.tzOffsetMinutes),
    existingSettings: null,
  };
}

export async function consumeAndPersistServerWebsiteQuota(options: {
  request: Request;
  env: WebsiteQuotaEnv;
  siteId?: string;
  isRefinement?: boolean;
  tzOffsetMinutes?: number;
  now?: number;
}): Promise<{
  allowed: boolean;
  consumed: boolean;
  snapshot: WebsiteQuotaSnapshot;
  setCookieHeader?: string;
}> {
  const now = options.now ?? Date.now();
  const current = await readServerWebsiteQuota({
    request: options.request,
    env: options.env,
    tzOffsetMinutes: options.tzOffsetMinutes,
    now,
  });

  const result = consumeWebsiteQuotaSlot(current.record, {
    siteId: options.siteId,
    isRefinement: options.isRefinement,
    now,
    tzOffsetMinutes: options.tzOffsetMinutes,
  });

  if (!result.allowed || !result.consumed) {
    return {
      allowed: result.allowed,
      consumed: false,
      snapshot: result.snapshot,
    };
  }

  if (current.userSub && current.existingSettings !== null) {
    const nextSettings = {
      ...current.existingSettings,
      _omniWebsiteQuota: result.record,
    };
    await writeOmniWorkspacePart(options.env, current.userSub, "settings", nextSettings);
  }

  const signed = await signRecord(options.env, result.record);
  return {
    allowed: true,
    consumed: true,
    snapshot: result.snapshot,
    setCookieHeader: buildQuotaSetCookieHeader(options.request, signed),
  };
}
