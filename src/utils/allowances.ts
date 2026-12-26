export type AllowancePool = "images" | "posters" | "banners" | "video" | "chat";

export const ALLOWANCE_LIMITS = {
  images: 30,
  posters: 30,
  banners: 30,
  video: 10,
  chat: 200,
} as const;

export const REFILL_INTERVAL_HOURS = 15;
export const REFILL_INTERVAL_MS = REFILL_INTERVAL_HOURS * 60 * 60 * 1000;
export const ALLOWANCE_SCHEMA_VERSION = 3;

export interface UserAllowances {
  imagesRemaining: number;
  imagesLimit: number;
  postersRemaining: number;
  postersLimit: number;
  bannersRemaining: number;
  bannersLimit: number;
  videoRemaining: number;
  videoLimit: number;
  chatRemaining: number;
  chatLimit: number;
  lastRefillAt: number;
  nextRefillAt: number;
  source: "supabase" | "local-store" | "guest-local";
  imagesUsed?: number;
  postersUsed?: number;
  bannersUsed?: number;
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
    postersRemaining: ALLOWANCE_LIMITS.posters,
    postersLimit: ALLOWANCE_LIMITS.posters,
    bannersRemaining: ALLOWANCE_LIMITS.banners,
    bannersLimit: ALLOWANCE_LIMITS.banners,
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

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Safely normalizes, clamps (<= 15h countdown), and repairs corrupt/partial/buggy
 * new-user allowance records without double-granting genuinely exhausted users.
 */
export function repairAndNormalizeAllowances(
  raw: Partial<UserAllowances> | null | undefined,
  now = Date.now(),
  fallbackSource: UserAllowances["source"] = "guest-local"
): { state: UserAllowances; repaired: boolean } {
  if (!raw || typeof raw !== "object") {
    return { state: createInitialAllowances(now, fallbackSource), repaired: true };
  }

  const imagesLimit = ALLOWANCE_LIMITS.images;
  const postersLimit = ALLOWANCE_LIMITS.posters;
  const bannersLimit = ALLOWANCE_LIMITS.banners;
  const videoLimit = ALLOWANCE_LIMITS.video;
  const chatLimit = ALLOWANCE_LIMITS.chat;

  const source: UserAllowances["source"] =
    raw.source === "supabase" ||
    raw.source === "local-store" ||
    raw.source === "guest-local"
      ? raw.source
      : fallbackSource;

  // Corrupt or missing core image pool -> grant full new-user credits
  if (!isFiniteNumber(raw.imagesRemaining)) {
    return { state: createInitialAllowances(now, source), repaired: true };
  }

  const oldImagesLimit = isFiniteNumber(raw.imagesLimit) && raw.imagesLimit > 0 ? raw.imagesLimit : 10;
  const oldVideoLimit = isFiniteNumber(raw.videoLimit) && raw.videoLimit > 0 ? raw.videoLimit : 4;
  const legacyImagesUsed = raw.version !== ALLOWANCE_SCHEMA_VERSION
    ? Math.max(0, oldImagesLimit - Math.floor(raw.imagesRemaining))
    : 0;
  const legacyVideosUsed = raw.version !== ALLOWANCE_SCHEMA_VERSION && isFiniteNumber(raw.videoRemaining)
    ? Math.max(0, oldVideoLimit - Math.floor(raw.videoRemaining))
    : 0;
  let imagesRemaining = Math.max(0, Math.min(imagesLimit, imagesLimit - legacyImagesUsed));
  let postersRemaining = isFiniteNumber(raw.postersRemaining) ? Math.max(0, Math.min(postersLimit, Math.floor(raw.postersRemaining))) : postersLimit;
  let bannersRemaining = isFiniteNumber(raw.bannersRemaining) ? Math.max(0, Math.min(bannersLimit, Math.floor(raw.bannersRemaining))) : bannersLimit;
  let videoRemaining = isFiniteNumber(raw.videoRemaining)
    ? Math.max(0, Math.min(videoLimit, videoLimit - legacyVideosUsed))
    : videoLimit;
  let chatRemaining = isFiniteNumber(raw.chatRemaining)
    ? Math.max(0, Math.min(chatLimit, Math.floor(raw.chatRemaining)))
    : chatLimit;

  let imagesUsed =
    isFiniteNumber(raw.imagesUsed) && raw.imagesUsed >= 0
      ? Math.floor(raw.imagesUsed)
      : undefined;

  let baseLast = isFiniteNumber(raw.lastRefillAt) ? raw.lastRefillAt : now;
  let baseNext = isFiniteNumber(raw.nextRefillAt)
    ? raw.nextRefillAt
    : baseLast + REFILL_INTERVAL_MS;

  let repaired = false;

  // Repair buggy zero-credit state where no image was ever generated:
  // 1) Explicitly recorded imagesUsed === 0 with imagesRemaining === 0
  // 2) Legacy record (version !== 2) with imagesRemaining === 0 and untouched video/chat pools
  const explicitNeverUsed = imagesUsed === 0;
  const legacyUntouchedBug =
    raw.version !== ALLOWANCE_SCHEMA_VERSION &&
    imagesUsed === undefined &&
    videoRemaining === videoLimit &&
    chatRemaining === chatLimit;

  if (raw.imagesRemaining <= 0 && (explicitNeverUsed || legacyUntouchedBug)) {
    imagesRemaining = imagesLimit;
    imagesUsed = 0;
    baseLast = now;
    baseNext = now + REFILL_INTERVAL_MS;
    repaired = true;
  }

  // Never allow a refill countdown longer than 15 hours from now (e.g. old 24h bug timestamps)
  if (baseNext - now > REFILL_INTERVAL_MS) {
    baseNext = now + REFILL_INTERVAL_MS;
    baseLast = now;
    repaired = true;
  }

  // Ensure lastRefillAt is sane
  if (baseLast > now) {
    baseLast = now;
    repaired = true;
  }

  const state: UserAllowances = {
    imagesRemaining,
    imagesLimit,
    postersRemaining,
    postersLimit,
    bannersRemaining,
    bannersLimit,
    videoRemaining,
    videoLimit,
    chatRemaining,
    chatLimit,
    lastRefillAt: baseLast,
    nextRefillAt: baseNext,
    source,
    imagesUsed: imagesUsed ?? Math.max(0, imagesLimit - imagesRemaining),
    version: ALLOWANCE_SCHEMA_VERSION,
  };

  return { state, repaired };
}

/**
 * Normalizes and refills all allowance pools if 15 hours have elapsed since
 * the user's refill timestamp. Advances nextRefillAt in 15-hour steps even
 * when multiple refill periods have elapsed, without double-granting.
 */
export function applyRefillIfDue(
  state: UserAllowances,
  now = Date.now()
): { state: UserAllowances; refilled: boolean; periodsPassed: number } {
  const { state: normalized } = repairAndNormalizeAllowances(
    state,
    now,
    state?.source || "guest-local"
  );

  const imagesLimit = ALLOWANCE_LIMITS.images;
  const postersLimit = ALLOWANCE_LIMITS.posters;
  const bannersLimit = ALLOWANCE_LIMITS.banners;
  const videoLimit = ALLOWANCE_LIMITS.video;
  const chatLimit = ALLOWANCE_LIMITS.chat;

  const baseNext = normalized.nextRefillAt;

  if (now >= baseNext) {
    const periodsPassed = Math.floor((now - baseNext) / REFILL_INTERVAL_MS) + 1;
    const newNext = baseNext + periodsPassed * REFILL_INTERVAL_MS;
    const newLast = newNext - REFILL_INTERVAL_MS;
    return {
      refilled: true,
      periodsPassed,
      state: {
        imagesRemaining: imagesLimit,
        imagesLimit,
        postersRemaining: postersLimit,
        postersLimit,
        bannersRemaining: bannersLimit,
        bannersLimit,
        videoRemaining: videoLimit,
        videoLimit,
        chatRemaining: chatLimit,
        chatLimit,
        lastRefillAt: newLast,
        nextRefillAt: Math.min(newNext, now + REFILL_INTERVAL_MS),
        source: normalized.source,
        imagesUsed: 0,
        version: ALLOWANCE_SCHEMA_VERSION,
      },
    };
  }

  return {
    refilled: false,
    periodsPassed: 0,
    state: normalized,
  };
}

export function getPoolRemaining(state: UserAllowances, pool: AllowancePool): number {
  if (pool === "images") return state.imagesRemaining;
  if (pool === "posters") return state.postersRemaining;
  if (pool === "banners") return state.bannersRemaining;
  if (pool === "video") return state.videoRemaining;
  return state.chatRemaining;
}

export function getPoolLimit(state: UserAllowances, pool: AllowancePool): number {
  if (pool === "images") return state.imagesLimit;
  if (pool === "posters") return state.postersLimit;
  if (pool === "banners") return state.bannersLimit;
  if (pool === "video") return state.videoLimit;
  return state.chatLimit;
}

export function consumeAllowance(
  rawState: UserAllowances,
  pool: AllowancePool,
  amount = 1,
  now = Date.now()
): {
  ok: boolean;
  state: UserAllowances;
  remaining: number;
  limitedUntil: number | null;
  refilled: boolean;
} {
  const { state: refreshed, refilled } = applyRefillIfDue(rawState, now);
  const safeAmount = Math.max(1, Math.floor(amount));
  const current = getPoolRemaining(refreshed, pool);

  if (current < safeAmount) {
    return {
      ok: false,
      state: refreshed,
      remaining: current,
      limitedUntil: Math.min(refreshed.nextRefillAt, now + REFILL_INTERVAL_MS),
      refilled,
    };
  }

  const next: UserAllowances = { ...refreshed, version: ALLOWANCE_SCHEMA_VERSION };
  if (pool === "images") {
    next.imagesRemaining = Math.max(0, refreshed.imagesRemaining - safeAmount);
    next.imagesUsed = (refreshed.imagesUsed ?? 0) + safeAmount;
  } else if (pool === "posters") {
    next.postersRemaining = Math.max(0, refreshed.postersRemaining - safeAmount);
    next.postersUsed = (refreshed.postersUsed ?? 0) + safeAmount;
  } else if (pool === "banners") {
    next.bannersRemaining = Math.max(0, refreshed.bannersRemaining - safeAmount);
    next.bannersUsed = (refreshed.bannersUsed ?? 0) + safeAmount;
  } else if (pool === "video") {
    next.videoRemaining = Math.max(0, refreshed.videoRemaining - safeAmount);
  } else {
    next.chatRemaining = Math.max(0, refreshed.chatRemaining - safeAmount);
  }

  const remaining = getPoolRemaining(next, pool);
  return {
    ok: true,
    state: next,
    remaining,
    limitedUntil:
      remaining === 0 ? Math.min(next.nextRefillAt, now + REFILL_INTERVAL_MS) : null,
    refilled,
  };
}

export function refundAllowance(
  rawState: UserAllowances,
  pool: AllowancePool,
  amount = 1,
  now = Date.now()
): UserAllowances {
  const { state: refreshed } = applyRefillIfDue(rawState, now);
  const safeAmount = Math.max(1, Math.floor(amount));
  const next: UserAllowances = { ...refreshed, version: ALLOWANCE_SCHEMA_VERSION };
  if (pool === "images") {
    next.imagesRemaining = Math.min(ALLOWANCE_LIMITS.images, refreshed.imagesRemaining + safeAmount);
    next.imagesUsed = Math.max(0, (refreshed.imagesUsed ?? 0) - safeAmount);
  } else if (pool === "posters") {
    next.postersRemaining = Math.min(ALLOWANCE_LIMITS.posters, refreshed.postersRemaining + safeAmount);
    next.postersUsed = Math.max(0, (refreshed.postersUsed ?? 0) - safeAmount);
  } else if (pool === "banners") {
    next.bannersRemaining = Math.min(ALLOWANCE_LIMITS.banners, refreshed.bannersRemaining + safeAmount);
    next.bannersUsed = Math.max(0, (refreshed.bannersUsed ?? 0) - safeAmount);
  } else if (pool === "video") {
    next.videoRemaining = Math.min(ALLOWANCE_LIMITS.video, refreshed.videoRemaining + safeAmount);
  } else {
    next.chatRemaining = Math.min(ALLOWANCE_LIMITS.chat, refreshed.chatRemaining + safeAmount);
  }
  return next;
}

export function getActiveLimitPillForPool(
  rawState: UserAllowances,
  pool: AllowancePool,
  now = Date.now()
): ActiveLimitPill | null {
  const { state } = applyRefillIfDue(rawState, now);
  if (getPoolRemaining(state, pool) <= 0 && now < state.nextRefillAt) {
    return {
      pool,
      limitedUntil: Math.min(state.nextRefillAt, now + REFILL_INTERVAL_MS),
    };
  }
  return null;
}

export function formatAllowanceCountdown(remainingMs: number): string {
  const safeMs = Math.min(REFILL_INTERVAL_MS, Math.max(0, remainingMs));
  const totalSec = Math.ceil(safeMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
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
  if (typeof localStorage === "undefined") {
    return createInitialAllowances(now, fallbackSource);
  }
  try {
    const key = getAllowanceStorageKey(userEmail);
    const raw = localStorage.getItem(key);
    if (!raw) {
      const initial = createInitialAllowances(now, fallbackSource);
      localStorage.setItem(key, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<UserAllowances>;
    const { state: repairedState, repaired } = repairAndNormalizeAllowances(
      parsed,
      now,
      fallbackSource
    );
    const { state, refilled } = applyRefillIfDue(repairedState, now);
    if (repaired || refilled || parsed?.version !== ALLOWANCE_SCHEMA_VERSION) {
      localStorage.setItem(key, JSON.stringify(state));
    }
    return state;
  } catch {
    const fresh = createInitialAllowances(now, fallbackSource);
    try {
      localStorage.setItem(getAllowanceStorageKey(userEmail), JSON.stringify(fresh));
    } catch {
      // ignore storage errors
    }
    return fresh;
  }
}

export function saveAllowances(
  state: UserAllowances,
  userEmail?: string | null
): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(
      getAllowanceStorageKey(userEmail),
      JSON.stringify({ ...state, version: ALLOWANCE_SCHEMA_VERSION })
    );
  } catch {
    // ignore quota errors
  }
}

/**
 * Formats a compact allowance summary string e.g. "Images 10/10 · Video 4/4 · Chat 200/200".
 */
export function formatAllowanceSummary(state: UserAllowances): string {
  return `Images ${state.imagesRemaining}/${state.imagesLimit} · Posters ${state.postersRemaining}/${state.postersLimit} · Banners ${state.bannersRemaining}/${state.bannersLimit} · Video ${state.videoRemaining}/${state.videoLimit} · Chat ${state.chatRemaining}/${state.chatLimit}`;
}
