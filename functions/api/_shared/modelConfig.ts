// Single source of truth for Omni model IDs (aligned 2026-12-30).
// Chat, health, server and image code import from here instead of
// hard-coding model strings. Values preserve the live fallback chains
// that were previously duplicated across those files, so aligning the
// imports does not change model behaviour. Env overrides at call sites
// still win over these defaults.
export const MODEL_CONFIG_VERSION = '2026-12-30';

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

// Free image fallback order: Pollinations models are tried in this order
// before the Workers AI image model.
export const FREE_IMAGE_MODELS = ['flux', 'turbo', 'sana'] as const;
export const FREE_IMAGE_PROVIDER_ORDER = [
  'pollinations:flux',
  'pollinations:turbo',
  'pollinations:sana',
  'workers-ai',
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
