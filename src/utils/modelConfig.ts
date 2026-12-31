/**
 * Single Source of Truth for Omni AI model IDs, provider endpoints,
 * fallback order, and safe runtime model-config merging across:
 *   - Client (`src/`)
 *   - Cloudflare Pages Functions (`functions/api/`)
 *   - Express / AI Studio server (`server.ts`)
 *   - Supabase `omni_model_config` optional overrides
 *
 * Pure Web-standard TypeScript (no Node-only imports).
 */

export const GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta" as const;
export const GEMINI_INTERACTIONS_ENDPOINT = `${GEMINI_API_BASE_URL}/interactions` as const;
export const GEMINI_API_REVISION = "2026-05-20" as const;

export function buildGeminiGenerateContentEndpoint(model: string): string {
  return `${GEMINI_API_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`;
}

export function buildGeminiStreamGenerateContentEndpoint(model: string): string {
  return `${GEMINI_API_BASE_URL}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
}

export const POLLINATIONS_IMAGE_BASE_URL = "https://image.pollinations.ai/prompt" as const;
export const POLLINATIONS_ORIGIN = "https://image.pollinations.ai" as const;

// Ordered strictly using documented Gemini Interactions image generation & editing models.
export const PUBLIC_IMAGE_MODELS = [
  "gemini-nano-banana-3",
  "gemini-3.1-flash-lite-image",
  "gemini-3-pro-image",
] as const;

export const IMAGE_FALLBACK_PROVIDER = "pollinations" as const;
export const POLLINATIONS_BACKGROUND_PROVIDER = "pollinations-flux" as const;

// Pollinations free/anonymous serves Sana only; Workers AI FLUX.2/FLUX.1 run before it (see IMAGE_FALLBACK_ORDER).
export const IMAGE_FALLBACK_MODELS = ["sana"] as const;
export const POLLINATIONS_IMAGE_MODELS = IMAGE_FALLBACK_MODELS;

// Background-only poster fallback retries Flux once with a new seed, then falls through to Sana and Turbo.
export const POLLINATIONS_BACKGROUND_MODELS = ["flux", "flux", "sana", "turbo"] as const;

export const WORKERS_AI_T2I_MODELS = [
  "@cf/black-forest-labs/flux-2-klein-4b",
  "@cf/black-forest-labs/flux-1-schnell",
] as const;

export const WORKERS_AI_IMAGE_EDIT_MODELS = [
  "@cf/black-forest-labs/flux-2-klein-4b",
  "@cf/black-forest-labs/flux-2-dev",
  "@cf/runwayml/stable-diffusion-v1-5-img2img",
] as const;

export const IMAGE_EDIT_FALLBACK_MODELS = [
  ...WORKERS_AI_IMAGE_EDIT_MODELS,
  "aihorde-img2img",
] as const;

export const DETERMINISTIC_TEMPLATE_PROVIDER = "poster-template" as const;
export const DETERMINISTIC_TEMPLATE_MODEL = "deterministic-poster-template" as const;

export const GEMINI_VISION_HELPER_MODEL = "gemini-flash-lite-latest" as const;

export const IMAGE_FALLBACK_ORDER = [
  "gemini-interactions (key-rotation)",
  "workers-ai:@cf/black-forest-labs/flux-2-klein-4b",
  "workers-ai:@cf/black-forest-labs/flux-1-schnell",
  "pollinations:sana",
  "interim-template (auto-retry)",
] as const;

// Text / Chat models (Gemini + Workers AI fallback)
export const PUBLIC_CHAT_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-flash-latest",
] as const;

export const OMNI_TIER_CHAT_MODELS = {
  "omni-0.1": "gemini-flash-lite-latest",
  "omni-0.5": "gemini-3.5-flash-lite",
  "omni-1.2": "gemini-3.5-flash",
  "omni-1.2-server": "gemini-4-hydrogen",
  "search-agent": "gemini-helium",
} as const;

export const WORKERS_AI_CHAT_MODEL = "@cf/google/gemma-4-26b-a4b-it" as const;
export const WORKERS_AI_WHISPER_MODEL = "@cf/openai/whisper" as const;

// Website builder model chains
export const WEBSITE_RESEARCH_MODELS = [
  "gemini-flash-latest",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
] as const;

export const WEBSITE_STRUCTURE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
] as const;

export const WEBSITE_BUILD_MODELS = [
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-flash-lite-latest",
] as const;

export const WEBSITE_AGENT_MODEL = "gemini-helium" as const;

// Cloud TTS & Transcription & Video models
export const GEMINI_TTS_MODELS = [
  "gemini-3.8-flash-tts",
  "gemini-3.8-flash-lite-tts",
] as const;

export const GEMINI_TRANSCRIBE_MODELS = [
  "gemini-3.5-transcribe",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
] as const;

export const GEMINI_VIDEO_MODEL = "gemini-omni-1.2-flash" as const;

// Legacy, deprecated, or known-invalid model IDs that must never be shipped or loaded from config.
export const DEPRECATED_OR_INVALID_MODEL_PATTERNS: readonly RegExp[] = [
  /^gemini-1\./i,
  /^gemini-2\./i,
  /^gemini-pro(?:-vision)?$/i,
  /^gemini-ultra$/i,
  /^gemini-3\.1-flash-image$/i,
  /placeholder|replace-me|todo|example/i,
];

export function isValidActiveModelId(modelId: unknown): modelId is string {
  if (typeof modelId !== "string") return false;
  const trimmed = modelId.trim();
  if (!trimmed || trimmed.length > 120 || /\s/.test(trimmed)) return false;
  return !DEPRECATED_OR_INVALID_MODEL_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function resolveSafeModelList(
  candidateModels: unknown,
  fallbackDefaults: readonly string[],
): string[] {
  const validCandidates = Array.isArray(candidateModels)
    ? candidateModels
        .filter((item): item is string => isValidActiveModelId(item))
        .map((item) => item.trim())
    : [];
  const merged = validCandidates.length > 0 ? validCandidates : [...fallbackDefaults];
  return Array.from(new Set(merged));
}

export interface SupabaseModelConfigRow {
  config_key: string;
  provider?: string | null;
  primary_model?: string | null;
  fallback_models?: unknown;
  endpoint?: string | null;
  enabled?: boolean | null;
}

export interface OmniRuntimeModelConfig {
  source: "code-default" | "supabase-merged";
  imageEndpoint: string;
  pollinationsEndpoint: string;
  imageModels: string[];
  pollinationsModels: string[];
  pollinationsBackgroundModels: string[];
  chatModels: string[];
  ttsModels: string[];
  transcribeModels: string[];
  videoModel: string;
  fallbackOrder: string[];
}

export const DEFAULT_OMNI_RUNTIME_MODEL_CONFIG: OmniRuntimeModelConfig = {
  source: "code-default",
  imageEndpoint: GEMINI_INTERACTIONS_ENDPOINT,
  pollinationsEndpoint: POLLINATIONS_IMAGE_BASE_URL,
  imageModels: [...PUBLIC_IMAGE_MODELS],
  pollinationsModels: [...POLLINATIONS_IMAGE_MODELS],
  pollinationsBackgroundModels: [...POLLINATIONS_BACKGROUND_MODELS],
  chatModels: [...PUBLIC_CHAT_MODELS],
  ttsModels: [...GEMINI_TTS_MODELS],
  transcribeModels: [...GEMINI_TRANSCRIBE_MODELS],
  videoModel: GEMINI_VIDEO_MODEL,
  fallbackOrder: [...IMAGE_FALLBACK_ORDER],
};

function sanitizeConfigUrl(raw: unknown, fallbackUrl: string): string {
  if (typeof raw !== "string") return fallbackUrl;
  const trimmed = raw.trim();
  if (!/^https:\/\/[^\s]+$/i.test(trimmed)) return fallbackUrl;
  return trimmed.replace(/\/+$/, "");
}

/**
 * Merges optional non-secret rows from Supabase `public.omni_model_config` over
 * code defaults. Unknown, disabled, or deprecated model IDs are filtered out
 * automatically so broken/stale DB rows can never break image or chat routing.
 */
export function mergeRuntimeModelConfig(
  rows: readonly SupabaseModelConfigRow[] | null | undefined,
): OmniRuntimeModelConfig {
  const base: OmniRuntimeModelConfig = {
    ...DEFAULT_OMNI_RUNTIME_MODEL_CONFIG,
    imageModels: [...DEFAULT_OMNI_RUNTIME_MODEL_CONFIG.imageModels],
    pollinationsModels: [...DEFAULT_OMNI_RUNTIME_MODEL_CONFIG.pollinationsModels],
    pollinationsBackgroundModels: [
      ...DEFAULT_OMNI_RUNTIME_MODEL_CONFIG.pollinationsBackgroundModels,
    ],
    chatModels: [...DEFAULT_OMNI_RUNTIME_MODEL_CONFIG.chatModels],
    ttsModels: [...DEFAULT_OMNI_RUNTIME_MODEL_CONFIG.ttsModels],
    transcribeModels: [...DEFAULT_OMNI_RUNTIME_MODEL_CONFIG.transcribeModels],
    fallbackOrder: [...DEFAULT_OMNI_RUNTIME_MODEL_CONFIG.fallbackOrder],
  };

  if (!Array.isArray(rows) || rows.length === 0) {
    return base;
  }

  let applied = false;
  for (const row of rows) {
    if (!row || row.enabled === false) continue;
    const key = String(row.config_key || "").trim().toLowerCase();
    const listFromRow = [
      ...(isValidActiveModelId(row.primary_model) ? [row.primary_model.trim()] : []),
      ...(Array.isArray(row.fallback_models)
        ? row.fallback_models
            .filter((m: unknown): m is string => isValidActiveModelId(m))
            .map((m: string) => m.trim())
        : []),
    ];

    if (key === "image_primary" && listFromRow.length > 0) {
      base.imageModels = Array.from(new Set([...listFromRow, ...PUBLIC_IMAGE_MODELS]));
      if (row.endpoint) {
        base.imageEndpoint = sanitizeConfigUrl(row.endpoint, GEMINI_INTERACTIONS_ENDPOINT);
      }
      applied = true;
    } else if (key === "image_fallback" && listFromRow.length > 0) {
      base.pollinationsModels = Array.from(new Set([...listFromRow, ...POLLINATIONS_IMAGE_MODELS]));
      base.pollinationsBackgroundModels = Array.from(
        new Set([base.pollinationsModels[0] || "flux", ...POLLINATIONS_BACKGROUND_MODELS]),
      );
      if (row.endpoint) {
        base.pollinationsEndpoint = sanitizeConfigUrl(row.endpoint, POLLINATIONS_IMAGE_BASE_URL);
      }
      applied = true;
    } else if (key === "chat_primary" && listFromRow.length > 0) {
      base.chatModels = Array.from(new Set([...listFromRow, ...PUBLIC_CHAT_MODELS]));
      applied = true;
    } else if (key === "tts_primary" && listFromRow.length > 0) {
      base.ttsModels = Array.from(new Set([...listFromRow, ...GEMINI_TTS_MODELS]));
      applied = true;
    } else if (key === "transcribe_primary" && listFromRow.length > 0) {
      base.transcribeModels = Array.from(new Set([...listFromRow, ...GEMINI_TRANSCRIBE_MODELS]));
      applied = true;
    } else if (key === "video_primary" && isValidActiveModelId(row.primary_model)) {
      base.videoModel = row.primary_model.trim();
      applied = true;
    }
  }

  if (applied) {
    base.source = "supabase-merged";
  }
  return base;
}
