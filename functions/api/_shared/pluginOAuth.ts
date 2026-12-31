import {
  PLUGIN_OAUTH_PROVIDERS,
  PLUGIN_REGISTRY,
  isBuiltInPlugin, isAccountPlugin, ACCOUNT_PLUGIN_IDS,
  type PluginRuntimeRecord,
} from "../../../src/utils/plugins.ts";
import { readOmniWorkspaceState, writeOmniWorkspacePart } from "./workspace.ts";

export interface PluginOAuthEnv {
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  SLACK_CLIENT_ID?: string;
  SLACK_CLIENT_SECRET?: string;
  NOTION_CLIENT_ID?: string;
  NOTION_CLIENT_SECRET?: string;
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  [key: string]: string | undefined;
}

export interface StoredPluginConnection {
  provider: string;
  status: "connected" | "expired";
  accountLabel?: string;
  connectedAt: number;
  expiresAt?: number;
}

export interface PluginStatusResponse {
  authenticated: boolean;
  configuredProviders: string[];
  connectedIds: string[];
  plugins: PluginRuntimeRecord[];
}

export function getConfiguredOAuthProviders(env: PluginOAuthEnv): Set<string> {
  const configured = new Set<string>();
  for (const [pluginId, spec] of Object.entries(PLUGIN_OAUTH_PROVIDERS)) {
    const clientId = (env[spec.clientIdEnv] || "").trim();
    const clientSecret = (env[spec.clientSecretEnv] || "").trim();
    if (clientId && clientSecret) {
      configured.add(pluginId);
    }
  }
  return configured;
}

export function normalizeStoredConnections(
  raw: unknown
): Record<string, StoredPluginConnection> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: Record<string, StoredPluginConnection> = {};
  for (const [pluginId, value] of Object.entries(src)) {
    if (!PLUGIN_OAUTH_PROVIDERS[pluginId] && !isAccountPlugin(pluginId)) continue;
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const rec = value as Partial<StoredPluginConnection>;
    if (rec.status !== "connected" && rec.status !== "expired") continue;
    if (typeof rec.connectedAt !== "number" || !Number.isFinite(rec.connectedAt)) {
      continue;
    }
    const expiresAt =
      typeof rec.expiresAt === "number" && Number.isFinite(rec.expiresAt)
        ? rec.expiresAt
        : undefined;
    const effectiveStatus: "connected" | "expired" =
      expiresAt && expiresAt <= Date.now() ? "expired" : rec.status;
    out[pluginId] = {
      provider: PLUGIN_OAUTH_PROVIDERS[pluginId]?.provider ?? pluginId,
      status: effectiveStatus,
      ...(typeof rec.accountLabel === "string" && rec.accountLabel.trim()
        ? { accountLabel: rec.accountLabel.trim().slice(0, 120) }
        : {}),
      connectedAt: rec.connectedAt,
      ...(expiresAt ? { expiresAt } : {}),
    };
  }
  return out;
}

export function buildPluginStatusResponse(
  env: PluginOAuthEnv,
  authenticated: boolean,
  storedConnections: Record<string, StoredPluginConnection>
): PluginStatusResponse {
  const configured = getConfiguredOAuthProviders(env);
  const connectedIds: string[] = [];
  const plugins: PluginRuntimeRecord[] = [];

  for (const plugin of PLUGIN_REGISTRY) {
    if (isBuiltInPlugin(plugin.id)) {
      plugins.push({
        id: plugin.id,
        kind: "builtin",
        available: true,
        status: "disconnected",
      });
      continue;
    }

    const spec = PLUGIN_OAUTH_PROVIDERS[plugin.id];
    const isAvailable = configured.has(plugin.id) || isAccountPlugin(plugin.id);

    if (!isAvailable) {
      plugins.push({
        id: plugin.id,
        kind: "oauth",
        available: false,
        status: "coming-soon",
        ...(spec ? { provider: spec.provider } : {}),
      });
      continue;
    }

    const stored = authenticated ? storedConnections[plugin.id] : undefined;
    if (stored && stored.status === "connected") {
      connectedIds.push(plugin.id);
      plugins.push({
        id: plugin.id,
        available: true,
        status: "connected",
        provider: spec?.provider ?? plugin.id,
        ...(stored.accountLabel ? { accountLabel: stored.accountLabel } : {}),
        connectedAt: stored.connectedAt,
        ...(stored.expiresAt ? { expiresAt: stored.expiresAt } : {}),
      });
    } else if (stored && stored.status === "expired") {
      plugins.push({
        id: plugin.id,
        available: true,
        status: "expired",
        provider: spec?.provider ?? plugin.id,
        ...(stored.accountLabel ? { accountLabel: stored.accountLabel } : {}),
        connectedAt: stored.connectedAt,
        ...(stored.expiresAt ? { expiresAt: stored.expiresAt } : {}),
        error: "Connection expired. Reconnect to keep using this integration.",
      });
    } else {
      plugins.push({
        id: plugin.id,
        available: true,
        status: "disconnected",
        provider: spec?.provider ?? plugin.id,
      });
    }
  }

  return {
    authenticated,
    configuredProviders: [...Array.from(configured), ...ACCOUNT_PLUGIN_IDS],
    connectedIds,
    plugins,
  };
}

export async function loadUserPluginConnections(
  env: PluginOAuthEnv,
  userSub: string | null
): Promise<Record<string, StoredPluginConnection>> {
  if (!userSub) return {};
  const supabaseUrl = (env.SUPABASE_URL || "").trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceKey) return {};
  const ws = await readOmniWorkspaceState(env, userSub);
  if (!ws.ok || !ws.data.settings) return {};
  return normalizeStoredConnections(ws.data.settings._omniPluginConnections);
}

export async function disconnectUserPluginConnection(
  env: PluginOAuthEnv,
  userSub: string,
  pluginId: string
): Promise<{ ok: boolean; error?: string; status?: number; connections: Record<string, StoredPluginConnection> }> {
  const existing = await loadUserPluginConnections(env, userSub);
  const next = { ...existing };
  delete next[pluginId];

  const supabaseUrl = (env.SUPABASE_URL || "").trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceKey) {
    return { ok: true, connections: next };
  }

  const ws = await readOmniWorkspaceState(env, userSub);
  if (!ws.ok) {
    return {
      ok: false,
      status: 503,
      error: "Could not reach account storage to disconnect this plugin.",
      connections: existing,
    };
  }
  const nextSettings = {
    ...(ws.data.settings || {}),
    _omniPluginConnections: next,
  };
  const saved = await writeOmniWorkspacePart(env, userSub, "settings", nextSettings);
  if (!saved.ok) {
    return {
      ok: false,
      status: 503,
      error: "Failed to persist plugin disconnect. Please try again.",
      connections: existing,
    };
  }
  return { ok: true, connections: next };
}
