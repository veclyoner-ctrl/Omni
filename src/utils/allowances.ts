export type AllowancePool = "images" | "video" | "chat";

export const UNLIMITED_ALLOWANCE_VALUE = 999_999;

export const ALLOWANCE_LIMITS = {
  images: UNLIMITED_ALLOWANCE_VALUE,
  video: UNLIMITED_ALLOWANCE_VALUE,
  chat: UNLIMITED_ALLOWANCE_VALUE,
} as const;

export const REFILL_INTERVAL_HOURS = 10;
export const REFILL_INTERVAL_MS = REFILL_INTERVAL_HOURS * 60 * 60 * 1000;
export const ALLOWANCE_SCHEMA_VERSION = 4;

export interface UserAllowances {
  imagesRemaining: number;
  imagesLimit: number;
  videoRemaining: number;
  videoLimit: number;
  chatRemaining: number;
  chatLimit: number;
  lastRefillAt: number;
  nextRefillAt: number;
  source: "supabase" | "local-store" | "guest-local";
  imagesUsed?: number;
  version?: number;
}

export interface ActiveLimitPill {
  pool: AllowancePool;
  limitedUntil: number;
}

const STORAGE_PREFIX = "omni_allowances_v1:";

export function createInitialAllowances(
  now = Date.now(),
  source: UserAllowances["source"] = "guest-local"
): UserAllowances {
  return {
    imagesRemaining: ALLOWANCE_LIMITS.images,
    imagesLimit: ALLOWANCE_LIMITS.images,
    videoRemaining: ALLOWANCE_LIMITS.video,
    videoLimit: ALLOWANCE_LIMITS.video,
    chatRemaining: ALLOWANCE_LIMITS.chat,
    chatLimit: ALLOWANCE_LIMITS.chat,
    lastRefillAt: now,
    nextRefillAt: now + REFILL_INTERVAL_MS,
    source,
    imagesUsed: 0,
    version: ALLOWANCE_SCHEMA_VERSION,
  };
}

export function repairAndNormalizeAllowances(
  raw: Partial<UserAllowances> | null | undefined,
  now = Date.now(),
  fallbackSource: UserAllowances["source"] = "guest-local"
): { state: UserAllowances; repaired: boolean } {
  const source: UserAllowances["source"] =
    raw?.source === "supabase" ||
    raw?.source === "local-store" ||
    raw?.source === "guest-local"
      ? raw.source
      : fallbackSource;
  return { state: createInitialAllowances(now, source), repaired: true };
}

export function applyRefillIfDue(
  state: UserAllowances,
  now = Date.now()
): { state: UserAllowances; refilled: boolean; periodsPassed: number } {
  return {
    refilled: false,
    periodsPassed: 0,
    state: createInitialAllowances(now, state?.source || "guest-local"),
  };
}

export function getPoolRemaining(_state: UserAllowances, _pool: AllowancePool): number {
  return UNLIMITED_ALLOWANCE_VALUE;
}

export function getPoolLimit(_state: UserAllowances, _pool: AllowancePool): number {
  return UNLIMITED_ALLOWANCE_VALUE;
}

export function consumeAllowance(
  rawState: UserAllowances,
  _pool: AllowancePool,
  _amount = 1,
  now = Date.now()
): {
  ok: boolean;
  state: UserAllowances;
  remaining: number;
  limitedUntil: number | null;
  refilled: boolean;
} {
  const next = createInitialAllowances(now, rawState?.source || "guest-local");
  return {
    ok: true,
    state: next,
    remaining: UNLIMITED_ALLOWANCE_VALUE,
    limitedUntil: null,
    refilled: false,
  };
}

export function refundAllowance(
  rawState: UserAllowances,
  _pool: AllowancePool,
  _amount = 1,
  now = Date.now()
): UserAllowances {
  return createInitialAllowances(now, rawState?.source || "guest-local");
}

export function getActiveLimitPillForPool(
  _rawState: UserAllowances,
  _pool: AllowancePool,
  _now = Date.now()
): ActiveLimitPill | null {
  return null;
}

export function formatAllowanceCountdown(_remainingMs: number): string {
  return "00:00:00";
}

export function getAllowanceStorageKey(userEmail?: string | null): string {
  const scope = (userEmail || "guest").trim().toLowerCase() || "guest";
  return `${STORAGE_PREFIX}${scope}`;
}

export function loadAllowances(
  userEmail?: string | null,
  now = Date.now()
): UserAllowances {
  const fallbackSource: UserAllowances["source"] = userEmail ? "local-store" : "guest-local";
  return createInitialAllowances(now, fallbackSource);
}

export function saveAllowances(
  _state: UserAllowances,
  _userEmail?: string | null
): void {
  // No-op: app-level limits are disabled.
}

export function formatAllowanceSummary(_state: UserAllowances): string {
  return "Unlimited";
}
