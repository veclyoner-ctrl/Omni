export type OmniAllowancePool = "images" | "video" | "chat";
export interface OmniAllowanceEnv { SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string; SUPABASE_SECRET_KEY?: string; }
export interface OmniAllowanceReservation { userId: string; pool: OmniAllowancePool; idempotencyKey: string; remaining: number; limit: number; nextRefillAt: number | null; }
export const UNLIMITED_SERVER_ALLOWANCE = 0;export const OMNI_ALLOWANCE_LIMITS: Record<OmniAllowancePool, number> = { images: 30, video: 2, chat: 200 };
export const OMNI_ALLOWANCE_WINDOW_MS: Record<OmniAllowancePool, number> = { images: 10*60*60*1000, video: 24*60*60*1000, chat: 10*60*60*1000 };
type Result = { ok: true; reservation: OmniAllowanceReservation; deduplicated?: boolean } | { ok: false; reason: "not_configured" | "unavailable" } | { ok: false; reason: "exhausted"; allowance: { pool: OmniAllowancePool; remaining: number; limit: number; nextRefillAt: number | null } };
async function rpc(env: OmniAllowanceEnv, name: string, body: unknown, fetchFn: typeof fetch): Promise<any | null> {
 const url = env.SUPABASE_URL?.trim().replace(/\/$/, ""); const key = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "").trim();
 if (!url || !key) return null;
 try { const r = await fetchFn(`${url}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }); if (!r.ok) return null; const data = await r.json(); return Array.isArray(data) ? data[0] : data; } catch { return null; }
}
function configured(env: OmniAllowanceEnv): boolean { return Boolean(env.SUPABASE_URL?.trim() && (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY)?.trim()); }
export async function reserveOmniAllowance(env: OmniAllowanceEnv, userId: string, pool: OmniAllowancePool, reason: string, fetchFn: typeof fetch = fetch, idempotencyKey?: string): Promise<Result> {
 const cleanKey = idempotencyKey?.trim() ? `${userId}:${pool}:${idempotencyKey.trim().slice(0,128)}` : `omni:${pool}:${crypto.randomUUID()}`;
 if (!configured(env)) return { ok: false, reason: "not_configured" };
 const row = await rpc(env, "consume_omni_allowance", { p_user_id: userId, p_pool: pool, p_reason: reason, p_idempotency_key: cleanKey }, fetchFn);
 if (!row) return { ok: false, reason: "unavailable" };
 const remaining = Number(row[`${pool}_remaining`] ?? 0); const limit = Number(row[`${pool}_limit`] ?? OMNI_ALLOWANCE_LIMITS[pool]); const nextRefillAt = row.next_refill_at ? Date.parse(row.next_refill_at) : null;
 if (!row.allowed) return { ok: false, reason: "exhausted", allowance: { pool, remaining, limit, nextRefillAt } };
 return { ok: true, deduplicated: Boolean(row.deduplicated), reservation: { userId, pool, idempotencyKey: cleanKey, remaining, limit, nextRefillAt } };
}
export async function refundOmniAllowance(env: OmniAllowanceEnv, reservation: OmniAllowanceReservation, fetchFn: typeof fetch = fetch): Promise<boolean> {
 if (!configured(env)) return false;
 const row = await rpc(env, "refund_omni_allowance", { p_user_id: reservation.userId, p_pool: reservation.pool, p_idempotency_key: reservation.idempotencyKey }, fetchFn);
 return Boolean(row?.refunded ?? row?.allowed ?? row);
}
