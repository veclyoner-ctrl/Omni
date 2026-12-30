import {
  DEFAULT_OMNI_RUNTIME_MODEL_CONFIG,
  mergeRuntimeModelConfig,
  type OmniRuntimeModelConfig,
  type SupabaseModelConfigRow,
} from "../../../src/utils/modelConfig.ts";

export interface ModelConfigEnv {
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

interface CachedModelConfig {
  expiresAt: number;
  config: OmniRuntimeModelConfig;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 1_200;

let cachedEntry: CachedModelConfig | null = null;

export function clearRuntimeModelConfigCache(): void {
  cachedEntry = null;
}

/**
 * Loads non-secret runtime model configuration from Supabase `public.omni_model_config`
 * (or RPC `get_omni_model_config`) when configured, caching for 5 minutes and immediately
 * falling back to `DEFAULT_OMNI_RUNTIME_MODEL_CONFIG` when absent, unreachable, or disabled.
 */
export async function loadOmniRuntimeModelConfig(
  env?: ModelConfigEnv | null,
  options?: { fetchFn?: typeof fetch; bypassCache?: boolean },
): Promise<OmniRuntimeModelConfig> {
  if (!options?.bypassCache && cachedEntry && cachedEntry.expiresAt > Date.now()) {
    return cachedEntry.config;
  }

  const supabaseUrl = (env?.SUPABASE_URL || env?.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const authKey = (
    env?.SUPABASE_SERVICE_ROLE_KEY ||
    env?.SUPABASE_SECRET_KEY ||
    env?.SUPABASE_ANON_KEY ||
    env?.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!supabaseUrl || !authKey || !/^https:\/\/[^\s]+$/i.test(supabaseUrl)) {
    return DEFAULT_OMNI_RUNTIME_MODEL_CONFIG;
  }

  const fetchFn = options?.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const resp = await fetchFn(`${supabaseUrl}/rest/v1/rpc/get_omni_model_config`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: authKey,
        Authorization: `Bearer ${authKey}`,
      },
      body: "{}",
      signal: controller.signal,
    });

    if (!resp.ok) {
      return DEFAULT_OMNI_RUNTIME_MODEL_CONFIG;
    }

    const rows = (await resp.json()) as SupabaseModelConfigRow[];
    const merged = mergeRuntimeModelConfig(rows);
    cachedEntry = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      config: merged,
    };
    return merged;
  } catch {
    return DEFAULT_OMNI_RUNTIME_MODEL_CONFIG;
  } finally {
    clearTimeout(timer);
  }
}
