export interface OmniWorkspaceEnv {
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
}

export interface OmniWorkspaceState {
  chats: unknown[];
  projects: unknown[];
  library: unknown[];
  settings: Record<string, unknown>;
  updated_at?: string | null;
}

export type OmniWorkspaceKind = "chats" | "projects" | "library" | "settings";

type WorkspaceResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: "not_configured" | "unavailable" };

function getConfig(env: OmniWorkspaceEnv) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/rest\/v1$/i, "");
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "").trim();
  return url && key ? { url, key } : null;
}

async function callWorkspaceRpc<T>(
  config: { url: string; key: string },
  name: string,
  payload: Record<string, unknown>
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: config.key,
        Authorization: `Bearer ${config.key}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(`[omni/workspace] ${name} failed`, {
        status: response.status,
        detail: detail.slice(0, 240),
      });
      return null;
    }
    return (await response.json()) as T;
  } catch (error) {
    console.error(`[omni/workspace] ${name} request failed`, {
      error: error instanceof Error ? error.name : "NETWORK_ERROR",
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeState(value: unknown): OmniWorkspaceState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (
    !Array.isArray(raw.chats) ||
    !Array.isArray(raw.projects) ||
    !Array.isArray(raw.library) ||
    !raw.settings ||
    typeof raw.settings !== "object" ||
    Array.isArray(raw.settings)
  ) {
    return null;
  }
  return {
    chats: raw.chats,
    projects: raw.projects,
    library: raw.library,
    settings: raw.settings as Record<string, unknown>,
    updated_at: typeof raw.updated_at === "string" ? raw.updated_at : null,
  };
}

export async function readOmniWorkspaceState(
  env: OmniWorkspaceEnv,
  userId: string
): Promise<WorkspaceResult<OmniWorkspaceState>> {
  const config = getConfig(env);
  if (!config) return { ok: false, reason: "not_configured" };
  const raw = await callWorkspaceRpc<unknown>(config, "get_omni_workspace_state", {
    p_user_id: userId,
  });
  if (raw === null) return { ok: false, reason: "unavailable" };
  const state = normalizeState(raw);
  return state ? { ok: true, data: state } : { ok: false, reason: "unavailable" };
}

export async function writeOmniWorkspacePart(
  env: OmniWorkspaceEnv,
  userId: string,
  kind: OmniWorkspaceKind,
  value: unknown
): Promise<WorkspaceResult<OmniWorkspaceState>> {
  const config = getConfig(env);
  if (!config) return { ok: false, reason: "not_configured" };
  if (kind !== "settings" && !Array.isArray(value)) {
    return { ok: false, reason: "unavailable" };
  }
  if (
    kind === "settings" &&
    (!value || typeof value !== "object" || Array.isArray(value))
  ) {
    return { ok: false, reason: "unavailable" };
  }
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > 8 * 1024 * 1024) {
    return { ok: false, reason: "unavailable" };
  }

  const raw = await callWorkspaceRpc<unknown>(config, "save_omni_workspace_part", {
    p_user_id: userId,
    p_kind: kind,
    p_value: value,
  });
  if (raw === null) return { ok: false, reason: "unavailable" };
  const state = normalizeState(raw);
  return state ? { ok: true, data: state } : { ok: false, reason: "unavailable" };
}
