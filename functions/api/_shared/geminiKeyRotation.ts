/**
 * Backend-only Gemini API key rotation (Cloudflare Pages Functions).
 *
 * Keys live ONLY in server-side secret environment variables:
 *   GEMINI_API_KEY    -> slot 1 (legacy name, already configured)
 *   GEMINI_API_KEY_1  -> slot 1 (explicit name, takes precedence)
 *   GEMINI_API_KEY_2  -> slot 2
 *   GEMINI_API_KEY_3  -> slot 3
 *   GEMINI_API_KEY_4  -> slot 4
 * Never prefix these with VITE_ and never send them to the frontend.
 * Each slot should be a key from a DIFFERENT Google Cloud project:
 * keys inside one project share that project's quota.
 *
 * Behaviour:
 * - Slots are always tried in order 1 -> 2 -> 3 -> 4.
 * - On a quota / rate-limit (429 RESOURCE_EXHAUSTED) or invalid-key
 *   error the request is retried immediately with the next slot.
 * - A slot that hit its daily limit is skipped until the next daily
 *   quota reset (midnight America/Los_Angeles), then slot 1 is tried
 *   first again the next day.
 * - Short per-minute limits cool down only for the retry delay Google
 *   asks for (or 60s), not for the whole day.
 * Key values are never logged; only slot numbers are.
 */

export interface GeminiKeyEnv {
  GEMINI_API_KEY?: string;
  GEMINI_API_KEY_1?: string;
  GEMINI_API_KEY_2?: string;
  GEMINI_API_KEY_3?: string;
  GEMINI_API_KEY_4?: string; GROQ_API_KEY?: string; GROQ_API_KEY_2?: string; OPENROUTER_API_KEY?: string; OPENROUTER_API_KEY_2?: string;
}

export interface GeminiKeySlot {
  slot: number;
  name: string;
  key: string;
}

const SLOT_ENV_NAMES = [
  'GEMINI_API_KEY_1',
  'GEMINI_API_KEY_2',
  'GEMINI_API_KEY_3',
  'GEMINI_API_KEY_4',
] as const;

export function getGeminiKeySlots(env: GeminiKeyEnv): GeminiKeySlot[] {
  const slots: GeminiKeySlot[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < SLOT_ENV_NAMES.length; i++) {
    const name = SLOT_ENV_NAMES[i];
    const raw =
      i === 0 ? env.GEMINI_API_KEY_1 || env.GEMINI_API_KEY : env[name];
    const key = (raw || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    slots.push({ slot: i + 1, name: i === 0 && !env.GEMINI_API_KEY_1 ? 'GEMINI_API_KEY' : name, key });
  }
  return slots;
}

export function geminiKeySlotCount(env: GeminiKeyEnv): number {
  return getGeminiKeySlots(env).length;
}

/** Next daily Gemini quota reset: midnight America/Los_Angeles. */
export function nextGeminiQuotaReset(now: Date = new Date()): Date {
  const tz = 'America/Los_Angeles';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const tomorrow = new Date(Date.UTC(get('year'), get('month') - 1, get('day') + 1));
  const guess = Date.UTC(
    tomorrow.getUTCFullYear(),
    tomorrow.getUTCMonth(),
    tomorrow.getUTCDate(),
  );
  const local = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(guess));
  const lp = (t: string) => Number(local.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(lp('year'), lp('month') - 1, lp('day'), lp('hour') % 24, lp('minute'), lp('second'));
  const offset = asUtc - guess;
  return new Date(guess - offset);
}

// Per-isolate cooldowns: slot number -> epoch ms when it may be used again.
// Ordering alone (slot 1 first) still guarantees next-day recovery in a
// fresh isolate even if this map is empty.
const cooldownUntil = new Map<number, number>();

export function resetGeminiKeyCooldownsForTest(): void {
  cooldownUntil.clear();
}

function orderedSlots(slots: GeminiKeySlot[], now: number): GeminiKeySlot[] {
  const available = slots.filter((s) => (cooldownUntil.get(s.slot) || 0) <= now);
  const cooling = slots.filter((s) => (cooldownUntil.get(s.slot) || 0) > now);
  return [...available, ...cooling];
}

export function isGeminiQuotaError(status: number, bodyText: string): boolean {
  return (
    status === 429 ||
    /RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(bodyText)
  );
}

export function isGeminiKeyError(status: number, bodyText: string): boolean {
  if (status === 401) return true;
  if (status === 403) {
    return (
      /API_KEY_INVALID|api key not valid|api_key|PERMISSION_DENIED|billing|BILLING_DISABLED|CONSUMER_SUSPENDED|API_KEY_SERVICE_BLOCKED|forbidden/i.test(
        bodyText,
      ) || bodyText.trim().length === 0
    );
  }
  return (
    status === 400 &&
    /API_KEY_INVALID|api key not valid|api_key/i.test(bodyText)
  );
}

export function isGeminiBillingOrPermissionError(status: number, bodyText: string): boolean {
  return (
    status === 403 ||
    status === 401 ||
    /billing|BILLING_DISABLED|CONSUMER_SUSPENDED|API_KEY_SERVICE_BLOCKED|PERMISSION_DENIED|API_KEY_INVALID|api key not valid/i.test(
      bodyText,
    )
  );
}

export function orderGeminiKeySlots(
  slots: GeminiKeySlot[],
  now: number = Date.now(),
): GeminiKeySlot[] {
  return orderedSlots(slots, now);
}

export function clearGeminiSlotCooldown(slot: number): void {
  cooldownUntil.delete(slot);
}

export function recordGeminiSlotCooldown(
  slot: number,
  status: number,
  bodyText: string,
  retryAfterHeader: string | null = null,
  now: Date = new Date(),
): void {
  const headers = new Headers();
  if (retryAfterHeader) headers.set('retry-after', retryAfterHeader);
  const wait = cooldownMs(status, bodyText, headers, now);
  cooldownUntil.set(slot, now.getTime() + wait);
}

export const INTERNAL_SKIP_KEY_ROTATION_HEADER = 'x-omni-key-rotation';

function shouldRotate(status: number, bodyText: string, url: URL): boolean {
  if (isGeminiQuotaError(status, bodyText)) return true;
  if (isGeminiKeyError(status, bodyText)) return true;
  // Long-running operations / generated files belong to the project that
  // created them; a 404 from another slot means "try the owning slot".
  if (status === 404 && /\/(operations|files)\//.test(url.pathname)) return true;
  return false;
}

function cooldownMs(status: number, bodyText: string, headers: Headers, now: Date): number {
  if (isGeminiKeyError(status, bodyText)) {
    return Math.max(60_000, nextGeminiQuotaReset(now).getTime() - now.getTime());
  }
  const daily = /per.?day|daily|RPD|GenerateRequestsPerDay/i.test(bodyText);
  if (daily) {
    return Math.max(60_000, nextGeminiQuotaReset(now).getTime() - now.getTime());
  }
  const retryDelay = bodyText.match(/"retryDelay"\s*:\s*"([0-9.]+)s"/);
  if (retryDelay) return Math.min(3_600_000, Math.max(1_000, Number(retryDelay[1]) * 1000));
  const retryAfter = Number(headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(3_600_000, retryAfter * 1000);
  }
  return 60_000;
}

type FetchLike = (input: any, init?: any) => Promise<Response>;

/**
 * Wraps fetch so every generativelanguage.googleapis.com request made by
 * the backend functions rotates through the configured key slots.
 * All other requests pass through untouched.
 */
export function createGeminiRotatingFetch(env: GeminiKeyEnv, baseFetch: FetchLike): FetchLike {
  return async (input: any, init?: any): Promise<Response> => {
    const slots = getGeminiKeySlots(env);
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
    if (!rawUrl || slots.length === 0) return baseFetch(input, init);
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      return baseFetch(input, init);
    }
    if (url.hostname !== 'generativelanguage.googleapis.com') {
      return baseFetch(input, init);
    }

    // If caller manages rotation explicitly (e.g. generateGeminiImage), skip
    // middleware rotation so we never double-rotate or clobber keySlot tracking.
    const incomingHeaders = new Headers(init?.headers || input?.headers || undefined);
    if (incomingHeaders.has(INTERNAL_SKIP_KEY_ROTATION_HEADER)) {
      incomingHeaders.delete(INTERNAL_SKIP_KEY_ROTATION_HEADER);
      return baseFetch(input, { ...(init || {}), headers: incomingHeaders });
    }

    const method = (init?.method || input?.method || 'GET').toUpperCase();
    const ordered = orderedSlots(slots, Date.now());
    let lastResponse: Response | null = null;

    for (let i = 0; i < ordered.length; i++) {
      const { slot, key } = ordered[i];
      const attemptUrl = new URL(url.href);
      const headers = new Headers(init?.headers || input?.headers || undefined);
      if (headers.has('x-goog-api-key')) headers.set('x-goog-api-key', key);
      if (attemptUrl.searchParams.has('key') || !headers.has('x-goog-api-key')) {
        attemptUrl.searchParams.set('key', key);
      }
      const attemptInit: any = { ...(init || {}), method, headers };
      if (method === 'GET' || method === 'HEAD') delete attemptInit.body;

      const response = await baseFetch(attemptUrl.href, attemptInit);
      lastResponse = response;
      if (response.ok) {
        cooldownUntil.delete(slot);
        return response;
      }
      if (i === ordered.length - 1) return response;

      let bodyText = '';
      try {
        bodyText = await response.clone().text();
      } catch {
        bodyText = '';
      }
      if (!shouldRotate(response.status, bodyText, attemptUrl)) return response;

      if (response.status !== 404) {
        const wait = cooldownMs(response.status, bodyText, response.headers, new Date());
        cooldownUntil.set(slot, Date.now() + wait);
      }
      console.warn(
        `[gemini-key-rotation] slot ${slot} returned ${response.status}; ` +
          `switching to slot ${ordered[i + 1].slot}`,
      );
    }
    return lastResponse as Response;
  };
}

let installed = false;
let latestEnv: GeminiKeyEnv = {};

/**
 * Installs rotation once per isolate. Called from functions/api/_middleware.ts
 * so chat, image, video, TTS, transcription and website-builder backend
 * calls all rotate without each handler handling keys itself.
 */
export function installGeminiKeyRotation(env: GeminiKeyEnv): void {
  latestEnv = env || {};
  if (installed) return;
  installed = true;
  const originalFetch = globalThis.fetch.bind(globalThis) as FetchLike;
  globalThis.fetch = ((input: any, init?: any) =>
    createGeminiRotatingFetch(latestEnv, originalFetch)(input, init)) as typeof fetch;
}
