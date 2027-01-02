export const SHARE_MAX_BYTES = 262144;
export interface ShareEnv { SUPABASE_URL?: string; VITE_SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string; SUPABASE_SECRET_KEY?: string; }
export function createShareId(): string { const b = new Uint8Array(24); crypto.getRandomValues(b); return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); }
export function validateSharePayload(input: unknown): { ok: true; title: string; messages: unknown[] } | { ok: false; error: string } {
 const o = input as { title?: unknown; messages?: unknown };
 if (!o || typeof o.title !== "string" || !Array.isArray(o.messages) || o.messages.length === 0 || o.messages.length > 200) return { ok: false, error: "Invalid share payload." };
 const messages = o.messages.map((m) => { const x = m as Record<string, unknown>; return { role: x.role === "assistant" ? "assistant" : "user", content: typeof x.content === "string" ? x.content.slice(0, 8000) : "", timestamp: typeof x.timestamp === "number" ? x.timestamp : Date.now() }; }).filter((m) => m.content);
 if (!messages.length) return { ok: false, error: "Invalid share payload." };
 const title = o.title.slice(0, 120) || "Shared chat";
 if (new TextEncoder().encode(JSON.stringify({ title, messages })).length > SHARE_MAX_BYTES) return { ok: false, error: "Share is too large." };
 return { ok: true, title, messages };
}
function cfg(env: ShareEnv) { const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").trim().replace(/\/$/, ""); const key = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "").trim(); return url && key ? { url, key } : null; }
async function req(env: ShareEnv, path: string, init: RequestInit): Promise<Response | null> { const c = cfg(env); if (!c) return null; try { return await fetch(`${c.url}/rest/v1/${path}`, { ...init, headers: { apikey: c.key, Authorization: `Bearer ${c.key}`, "Content-Type": "application/json", ...(init.headers || {}) } }); } catch { return null; } }
export async function createShare(env: ShareEnv, ownerId: string, title: string, messages: unknown[]): Promise<string | null> { const id = createShareId(); const r = await req(env, "omni_shares", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ id, owner_id: ownerId, title, messages }) }); return r?.ok ? id : null; }
export async function getShare(env: ShareEnv, id: string): Promise<Record<string, unknown> | null> { if (!/^[a-f0-9]{32,}$/.test(id)) return null; const r = await req(env, `omni_shares?id=eq.${encodeURIComponent(id)}&select=id,title,messages,created_at`, { method: "GET" }); if (!r?.ok) return null; const rows = await r.json().catch(() => []); return Array.isArray(rows) && rows[0] ? { ...rows[0], sharedByUser: true, label: "Shared by a user" } : null; }
export async function deleteShare(env: ShareEnv, id: string, ownerId: string): Promise<boolean> { const r = await req(env, `omni_shares?id=eq.${encodeURIComponent(id)}&owner_id=eq.${encodeURIComponent(ownerId)}`, { method: "DELETE", headers: { Prefer: "return=representation" } }); if (!r?.ok) return false; const rows = await r.json().catch(() => []); return Array.isArray(rows) && rows.length > 0; }
