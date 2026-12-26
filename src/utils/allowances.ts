export type AllowancePool = "images" | "video" | "chat";

export const ALLOWANCE_LIMITS = {
  images: 10,
  video: 4,
  chat: 200,
} as const;

export const REFILL_INTERVAL_HOURS = 15;
export const REFILL_INTERVAL_MS = REFILL_INTERVAL_HOURS * 60 * 60 * 1000;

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
  };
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
  const imagesLimit = ALLOWANCE_LIMITS.images;
  const videoLimit = ALLOWANCE_LIMITS.video;
  const chatLimit = ALLOWANCE_LIMITS.chat;

  const baseLast =
    typeof state.lastRefillAt === "number" && Number.isFinite(state.lastRefillAt)
      ? state.lastRefillAt
      : now;
  const baseNext =
    typeof state.nextRefillAt === "number" && Number.isFinite(state.nextRefillAt)
      ? state.nextRefillAt
      : baseLast + REFILL_INTERVAL_MS;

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
        videoRemaining: videoLimit,
        videoLimit,
        chatRemaining: chatLimit,
        chatLimit,
        lastRefillAt: newLast,
        nextRefillAt: newNext,
        source: state.source,
      },
    };
  }

  return {
    refilled: false,
    periodsPassed: 0,
    state: {
      imagesRemaining: Math.max(0, Math.min(imagesLimit, Math.floor(state.imagesRemaining))),
      imagesLimit,
      videoRemaining: Math.max(0, Math.min(videoLimit, Math.floor(state.videoRemaining))),
      videoLimit,
      chatRemaining: Math.max(0, Math.min(chatLimit, Math.floor(state.chatRemaining))),
      chatLimit,
      lastRefillAt: baseLast,
      nextRefillAt: baseNext,
      source: state.source,
    },
  };
}

export function getPoolRemaining(state: UserAllowances, pool: AllowancePool): number {
  if (pool === "images") return state.imagesRemaining;
  if (pool === "video") return state.videoRemaining;
  return state.chatRemaining;
}

export function getPoolLimit(state: UserAllowances, pool: AllowancePool): number {
  if (pool === "images") return state.imagesLimit;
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
      limitedUntil: refreshed.nextRefillAt,
      refilled,
    };
  }

  const next: UserAllowances = { ...refreshed };
  if (pool === "images") {
    next.imagesRemaining = Math.max(0, refreshed.imagesRemaining - safeAmount);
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
    limitedUntil: remaining === 0 ? next.nextRefillAt : null,
    refilled,
  };
}

export function getActiveLimitPillForPool(
  rawState: UserAllowances,
  pool: AllowancePool,
  now = Date.now()
): ActiveLimitPill | null {
  const { state } = applyRefillIfDue(rawState, now);
  if (getPoolRemaining(state, pool) <= 0 && now < state.nextRefillAt) {
    return { pool, limitedUntil: state.nextRefillAt };
  }
  return null;
}

export function formatAllowanceCountdown(remainingMs: number): string {
  const safeMs = Math.max(0, remainingMs);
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
    const hydrated: UserAllowances = {
      imagesRemaining:
        typeof parsed.imagesRemaining === "number"
          ? parsed.imagesRemaining
          : ALLOWANCE_LIMITS.images,
      imagesLimit: ALLOWANCE_LIMITS.images,
      videoRemaining:
        typeof parsed.videoRemaining === "number"
          ? parsed.videoRemaining
          : ALLOWANCE_LIMITS.video,
      videoLimit: ALLOWANCE_LIMITS.video,
      chatRemaining:
        typeof parsed.chatRemaining === "number"
          ? parsed.chatRemaining
          : ALLOWANCE_LIMITS.chat,
      chatLimit: ALLOWANCE_LIMITS.chat,
      lastRefillAt:
        typeof parsed.lastRefillAt === "number" ? parsed.lastRefillAt : now,
      nextRefillAt:
        typeof parsed.nextRefillAt === "number"
          ? parsed.nextRefillAt
          : now + REFILL_INTERVAL_MS,
      source:
        parsed.source === "supabase" ||
        parsed.source === "local-store" ||
        parsed.source === "guest-local"
          ? parsed.source
          : fallbackSource,
    };
    const { state, refilled } = applyRefillIfDue(hydrated, now);
    if (refilled) {
      localStorage.setItem(key, JSON.stringify(state));
    }
    return state;
  } catch {
    return createInitialAllowances(now, fallbackSource);
  }
}

export function saveAllowances(
  state: UserAllowances,
  userEmail?: string | null
): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(getAllowanceStorageKey(userEmail), JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

/**
 * Formats a compact allowance summary string e.g. "Images 10/10 · Video 4/4 · Chat 200/200".
 */
export function formatAllowanceSummary(state: UserAllowances): string {
  return `Images ${state.imagesRemaining}/${state.imagesLimit} · Video ${state.videoRemaining}/${state.videoLimit} · Chat ${state.chatRemaining}/${state.chatLimit}`;
}
