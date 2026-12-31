// Single source of truth for Omni model IDs (aligned 2026-12-31).
// Chat, health, server and image code import from here instead of
// hard-coding model strings. Env overrides at call sites still win
// over these defaults.
export const MODEL_CONFIG_VERSION = '2026-12-31';

export const CHAT_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-latest',
] as const;

export const IMAGE_MODELS = [
  'gemini-nano-banana-3',
  'gemini-3.1-flash-lite-image',
  'gemini-3-pro-image',
] as const;

// Free realistic image order (2026-12-31): Cloudflare Workers AI
// FLUX.2 Klein 4B first (latest free-tier realistic model with an
// Apache-2.0 licence, inside the 10,000 free Neurons/day pool), then
// FLUX.1 Schnell for volume, then Pollinations Sana last. Pollinations
// free/anonymous now serves Sana only (flux/turbo requests silently
// return Sana), so those names are no longer listed as free models.
// FREE_IMAGE_MODELS is the Pollinations model list only.
export const FREE_IMAGE_MODELS = ['sana'] as const;
export const FREE_IMAGE_PROVIDER_ORDER = [
  'workers-ai:@cf/black-forest-labs/flux-2-klein-4b',
  'workers-ai:@cf/black-forest-labs/flux-1-schnell',
  'pollinations:sana',
] as const;

export const TTS_MODELS = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
] as const;

export const TRANSCRIBE_MODELS = [
  'gemini-2.5-flash',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-lite',
] as const;

export const WORKERS_AI_CHAT_MODELS = [
  '@cf/meta/llama-3.1-8b-instruct-fast',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/qwen/qwen3-30b-a3b-fp8',
  '@cf/google/gemma-4-26b-a4b-it',
] as const;

export const MODEL_CONFIG = {
  version: MODEL_CONFIG_VERSION,
  chat: CHAT_MODELS,
  image: IMAGE_MODELS,
  freeImage: FREE_IMAGE_MODELS,
  freeImageProviderOrder: FREE_IMAGE_PROVIDER_ORDER,
  tts: TTS_MODELS,
  transcribe: TRANSCRIBE_MODELS,
  workersAiChat: WORKERS_AI_CHAT_MODELS,
} as const;
