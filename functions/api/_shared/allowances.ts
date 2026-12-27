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

export async function reserveOmniAllowance(
  env: OmniAllowanceEnv,
  userId: string,
  pool: OmniAllowancePool,
  reason: string,
  fetchFn: typeof fetch = fetch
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
  const config = getSupabaseConfig(env);
  if (!config) return { ok: false, reason: "not_configured" };

  const idempotencyKey = `omni:${pool}:${crypto.randomUUID()}`;
  const raw = await callRpc<AllowanceRpcRow | AllowanceRpcRow[]>(
    config,
    "consume_omni_allowance",
    {
      p_user_id: userId,
      p_pool: pool,
      p_amount: 1,
      p_reason: reason.slice(0, 120),
      p_idempotency_key: idempotencyKey,
    },
    fetchFn
  );
  if (!raw) return { ok: false, reason: "unavailable" };

  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!row) return { ok: false, reason: "unavailable" };

  const remaining =
    pool === "images" ? row.images_remaining :
    pool === "video" ? row.video_remaining :
    row.chat_remaining;
  const limit =
    pool === "images" ? row.images_limit :
    pool === "video" ? row.video_limit :
    row.chat_limit;

  if (
    typeof row.allowed !== "boolean" ||
    typeof remaining !== "number" ||
    typeof limit !== "number"
  ) {
    return { ok: false, reason: "unavailable" };
  }

  const parsedNext = row.next_refill_at ? Date.parse(row.next_refill_at) : NaN;
  const nextRefillAt = Number.isFinite(parsedNext) ? parsedNext : null;
  if (row.allowed !== true) {
    return {
      ok: false,
      reason: "exhausted",
      allowance: { pool, remaining, limit, nextRefillAt },
    };
  }

  return {
    ok: true,
    reservation: {
      userId,
      pool,
      idempotencyKey,
      remaining,
      limit,
      nextRefillAt,
    },
  };
}

export async function refundOmniAllowance(
  env: OmniAllowanceEnv,
  reservation: OmniAllowanceReservation,
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  const config = getSupabaseConfig(env);
  if (!config) return false;
  const result = await callRpc<boolean>(config, "refund_omni_allowance", {
    p_user_id: reservation.userId,
    p_pool: reservation.pool,
    p_amount: 1,
    p_usage_idempotency_key: reservation.idempotencyKey,
    p_refund_idempotency_key: `refund:${reservation.idempotencyKey}`,
  }, fetchFn);
  return result === true;
}
