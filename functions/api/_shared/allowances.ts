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

type AllowanceRpcRow = {
  allowed?: boolean;
  images_remaining?: number;
  images_limit?: number;
  video_remaining?: number;
  video_limit?: number;
  chat_remaining?: number;
  chat_limit?: number;
  next_refill_at?: string | null;
};

function getSupabaseConfig(env: OmniAllowanceEnv) {
  const url = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return url && key ? { url, key } : null;
}

async function callRpc<T>(
  config: { url: string; key: string },
  name: string,
  payload: Record<string, unknown>,
  fetchFn: typeof fetch = fetch
): Promise<T | null> {
  try {
    const response = await fetchFn(`${config.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: config.key,
        Authorization: `Bearer ${config.key}`,
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(`[omni/allowance] ${name} failed`, {
        status: response.status,
        detail: detail.slice(0, 240),
      });
      return null;
    }
    return (await response.json()) as T;
  } catch (error) {
    console.error(`[omni/allowance] ${name} request failed`, {
      error: error instanceof Error ? error.name : "NETWORK_ERROR",
    });
    return null;
  }
}

export const UNLIMITED_SERVER_ALLOWANCE = 999_999;

export async function reserveOmniAllowance(
  _env: OmniAllowanceEnv,
  userId: string,
  pool: OmniAllowancePool,
  _reason: string,
  _fetchFn: typeof fetch = fetch
): Promise<
  | { ok: true; reservation: OmniAllowanceReservation }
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
  return {
    ok: true,
    reservation: {
      userId,
      pool,
      idempotencyKey: `omni:${pool}:${crypto.randomUUID()}`,
      remaining: UNLIMITED_SERVER_ALLOWANCE,
      limit: UNLIMITED_SERVER_ALLOWANCE,
      nextRefillAt: null,
    },
  };
}

export async function refundOmniAllowance(
  _env: OmniAllowanceEnv,
  _reservation: OmniAllowanceReservation,
  _fetchFn: typeof fetch = fetch
): Promise<boolean> {
  return true;
}
