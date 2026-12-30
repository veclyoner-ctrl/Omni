import type { WebsiteQuotaSnapshot } from "../types.ts";

export const DAILY_WEBSITE_LIMIT = 10; // Free plan, resets at local midnight

export interface StoredWebsiteQuotaRecord {
  dayKey: string;
  used: number;
  countedSiteIds?: string[];
  updatedAt: number;
}

function clampTimezoneOffset(tzOffsetMinutes?: number): number {
  if (typeof tzOffsetMinutes !== "number" || !Number.isFinite(tzOffsetMinutes)) {
    return 0;
  }
  return Math.max(-840, Math.min(840, Math.round(tzOffsetMinutes)));
}

/**
 * Computes YYYY-MM-DD in the caller's calendar day (using JS getTimezoneOffset convention:
 * UTC - local, e.g. PKT UTC+5 is -300, PST UTC-8 is +480; defaults to UTC when omitted).
 */
export function getCalendarDayKey(now = Date.now(), tzOffsetMinutes?: number): string {
  const offset = clampTimezoneOffset(tzOffsetMinutes);
  const shifted = new Date(now - offset * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns the epoch millisecond timestamp for the next local midnight (start of tomorrow).
 */
export function getNextCalendarDayMidnightMs(now = Date.now(), tzOffsetMinutes?: number): number {
  const offset = clampTimezoneOffset(tzOffsetMinutes);
  const shifted = new Date(now - offset * 60_000);
  const nextUtcMidnight = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return nextUtcMidnight + offset * 60_000;
}

export function formatWebsiteQuotaLabel(remaining: number, limit = DAILY_WEBSITE_LIMIT): string {
  const safeRemaining = Math.max(0, Math.min(limit, remaining));
  return `${safeRemaining} of ${limit} websites left today · resets at local midnight`;
}

export function formatRefillCountdown(resetAt: number, now = Date.now()): string {
  const diffMs = Math.max(0, resetAt - now);
  const totalMins = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours <= 0) {
    return `${Math.max(1, mins)}m`;
  }
  if (mins === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${mins}m`;
}

export function normalizeStoredWebsiteQuota(
  raw: unknown,
  now = Date.now(),
  tzOffsetMinutes?: number
): StoredWebsiteQuotaRecord {
  const todayKey = getCalendarDayKey(now, tzOffsetMinutes);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { dayKey: todayKey, used: 0, countedSiteIds: [], updatedAt: now };
  }
  const obj = raw as Record<string, unknown>;
  const dayKey = typeof obj.dayKey === "string" ? obj.dayKey : "";
  if (dayKey !== todayKey) {
    return { dayKey: todayKey, used: 0, countedSiteIds: [], updatedAt: now };
  }
  const used =
    typeof obj.used === "number" && Number.isFinite(obj.used)
      ? Math.max(0, Math.min(DAILY_WEBSITE_LIMIT, Math.floor(obj.used)))
      : 0;
  const countedSiteIds = Array.isArray(obj.countedSiteIds)
    ? obj.countedSiteIds.filter((s): s is string => typeof s === "string" && s.length > 0).slice(-20)
    : [];
  const updatedAt =
    typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : now;
  return { dayKey: todayKey, used, countedSiteIds, updatedAt };
}

export function getWebsiteQuotaSnapshot(
  raw: unknown,
  now = Date.now(),
  tzOffsetMinutes?: number
): WebsiteQuotaSnapshot {
  const normalized = normalizeStoredWebsiteQuota(raw, now, tzOffsetMinutes);
  const remaining = Math.max(0, DAILY_WEBSITE_LIMIT - normalized.used);
  const exhausted = remaining <= 0;
  const resetAt = getNextCalendarDayMidnightMs(now, tzOffsetMinutes);
  const refillIn = formatRefillCountdown(resetAt, now);
  return {
    limit: DAILY_WEBSITE_LIMIT,
    used: normalized.used,
    remaining,
    exhausted,
    dayKey: normalized.dayKey,
    resetAt,
    label: formatWebsiteQuotaLabel(remaining, DAILY_WEBSITE_LIMIT),
    exhaustedMessage: exhausted
      ? `You have used all ${DAILY_WEBSITE_LIMIT} website builds for today. Your daily allowance resets at local midnight (in about ${refillIn}). You can still edit, refine, preview, and export any existing website.`
      : "",
  };
}

export interface ConsumeWebsiteQuotaResult {
  allowed: boolean;
  consumed: boolean;
  record: StoredWebsiteQuotaRecord;
  snapshot: WebsiteQuotaSnapshot;
}

export function consumeWebsiteQuotaSlot(
  raw: unknown,
  options: {
    siteId?: string;
    isRefinement?: boolean;
    now?: number;
    tzOffsetMinutes?: number;
  } = {}
): ConsumeWebsiteQuotaResult {
  const now = options.now ?? Date.now();
  const normalized = normalizeStoredWebsiteQuota(raw, now, options.tzOffsetMinutes);
  const siteId = typeof options.siteId === "string" ? options.siteId.trim() : "";
  const alreadyCounted = Boolean(siteId && normalized.countedSiteIds?.includes(siteId));

  if (options.isRefinement || alreadyCounted) {
    return {
      allowed: true,
      consumed: false,
      record: normalized,
      snapshot: getWebsiteQuotaSnapshot(normalized, now, options.tzOffsetMinutes),
    };
  }

  if (normalized.used >= DAILY_WEBSITE_LIMIT) {
    return {
      allowed: false,
      consumed: false,
      record: normalized,
      snapshot: getWebsiteQuotaSnapshot(normalized, now, options.tzOffsetMinutes),
    };
  }

  const nextRecord: StoredWebsiteQuotaRecord = {
    dayKey: normalized.dayKey,
    used: normalized.used + 1,
    countedSiteIds: siteId
      ? [...(normalized.countedSiteIds || []), siteId].slice(-20)
      : normalized.countedSiteIds || [],
    updatedAt: now,
  };

  return {
    allowed: true,
    consumed: true,
    record: nextRecord,
    snapshot: getWebsiteQuotaSnapshot(nextRecord, now, options.tzOffsetMinutes),
  };
}
