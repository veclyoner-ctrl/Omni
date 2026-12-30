// Single source of truth for Omni model IDs (model audit, 2026-12-30).
// Cloudflare Functions, health diagnostics and future server/client code
// should import from here instead of hard-coding model strings.
// Env overrides (GEMINI_CHAT_MODEL, GEMINI_IMAGE_MODEL, ...) still win
// at the call site; these are the audited defaults and fallback chains.

export const MODEL_CONFIG_VERSION = '2026-12-30';

export const CHAT_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

export const IMAGE_MODELS = [
  'gemini-nano-banana-3',
  'gemini-3.1-flash-lite-image',
  'gemini-3-pro-image',
] as const;

export const TTS_MODELS = [
  'gemini-3.1-flash-tts-preview',
  'gemini-2.5-flash-preview-tts',
  'gemini-2.5-pro-preview-tts',
] as const;

export const TRANSCRIBE_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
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
  tts: TTS_MODELS,
  transcribe: TRANSCRIBE_MODELS,
  workersAiChat: WORKERS_AI_CHAT_MODELS,
} as const;
