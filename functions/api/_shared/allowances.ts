export type OmniAllowancePool = "images" | "video" | "chat";

export interface OmniAllowanceEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export interface OmniAllowanceReservation {
  userId: string;
  pool: OmniAllowancePool;
  idempotencyKey: string;
  remaining: number;
  limit: number;
  nextRefillAt: number | null;
}

export const UNLIMITED_SERVER_ALLOWANCE = 999_999;

const reservedKeys = new Set<string>();
const refundedKeys = new Set<string>();

export async function reserveOmniAllowance(
  _env: OmniAllowanceEnv,
  userId: string,
  pool: OmniAllowancePool,
  _reason: string,
  _fetchFn: typeof fetch = fetch,
  idempotencyKey?: string
): Promise<
  | { ok: true; reservation: OmniAllowanceReservation; deduplicated?: boolean }
  | {
      ok: false;
      reason: "not_configured" | "unavailable";
    }
  | {
      ok: false;
      reason: "exhausted";
      allowance: {
        pool: OmniAllowancePool;
        remaining: number;
        limit: number;
        nextRefillAt: number | null;
      };
    }
> {
  const cleanKey =
    typeof idempotencyKey === "string" && idempotencyKey.trim()
      ? `${userId}:${pool}:${idempotencyKey.trim().slice(0, 128)}`
      : `omni:${pool}:${crypto.randomUUID()}`;

  const deduplicated = reservedKeys.has(cleanKey);
  reservedKeys.add(cleanKey);
  if (reservedKeys.size > 500) {
    const first = reservedKeys.values().next().value;
    if (first) reservedKeys.delete(first);
  }

  return {
    ok: true,
    deduplicated,
    reservation: {
      userId,
      pool,
      idempotencyKey: cleanKey,
      remaining: UNLIMITED_SERVER_ALLOWANCE,
      limit: UNLIMITED_SERVER_ALLOWANCE,
      nextRefillAt: null,
    },
  };
}

export async function refundOmniAllowance(
  _env: OmniAllowanceEnv,
  reservation: OmniAllowanceReservation,
  _fetchFn: typeof fetch = fetch
): Promise<boolean> {
  const key = reservation?.idempotencyKey;
  if (!key) return false;
  if (refundedKeys.has(key)) {
    return false;
  }
  refundedKeys.add(key);
  if (refundedKeys.size > 500) {
    const first = refundedKeys.values().next().value;
    if (first) refundedKeys.delete(first);
  }
  return true;
}
