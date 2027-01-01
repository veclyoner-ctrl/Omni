import {
  buildImageHealthReport,
  IMAGE_EDIT_FALLBACK_MODELS,
  IMAGE_FALLBACK_MODELS,
  IMAGE_FALLBACK_PROVIDER,
  PUBLIC_IMAGE_MODELS,
} from "./_shared/geminiImage.ts";
import { geminiKeySlotCount } from "./_shared/geminiKeyRotation.ts";
import { CHAT_MODELS, FREE_IMAGE_PROVIDER_ORDER, MODEL_CONFIG_VERSION } from "./_shared/modelConfig.ts";

interface Env {
  AI?: { run?: (...args: unknown[]) => Promise<unknown> };
  GEMINI_API_KEY?: string;
  GEMINI_API_KEY_1?: string;
  GEMINI_API_KEY_2?: string;
  GEMINI_API_KEY_3?: string;
  GEMINI_API_KEY_4?: string; GROQ_API_KEY?: string; GROQ_API_KEY_2?: string; OPENROUTER_API_KEY?: string; OPENROUTER_API_KEY_2?: string;
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

const PUBLIC_MODELS: readonly string[] = CHAT_MODELS;

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin && origin === url.origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
  };
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(context.request),
  });
}

export async function onRequestGet(context: EventContext): Promise<Response> {
  const { request, env } = context;
  // Count only: key values are backend secrets and are never exposed here.
  const geminiKeySlots = geminiKeySlotCount(env || {});
  const hasKey = geminiKeySlots > 0;
  const hasWorkersAI = typeof env?.AI?.run === "function";
  const supaUrl = (env?.SUPABASE_URL || env?.VITE_SUPABASE_URL || "").trim();
  const supaKey = (env?.SUPABASE_SERVICE_ROLE_KEY || env?.SUPABASE_SECRET_KEY || "").trim();
  const supabaseStatus =
    supaUrl && supaKey ? "configured" : supaUrl || supaKey ? "partial" : "not-configured";
  const supabaseUrlValid = supaUrl ? /^https:\/\/[^\s]+/i.test(supaUrl) : false;

  const imageHealth = buildImageHealthReport({
    hasGeminiKey: hasKey,
    hasWorkersAi: hasWorkersAI,
    geminiKeySlotsConfigured: geminiKeySlots,
  });

  const payload = {
    ok: true,
    service: "omni",
    time: Date.now(),
    checks: {
      chat: hasKey || hasWorkersAI ? "configured" : "not-configured",
      chatProvider: hasKey ? "gemini-primary" : hasWorkersAI ? "cloudflare-workers-ai" : "not-configured",
      geminiKeyRotation: geminiKeySlots > 1 ? "configured" : hasKey ? "single-key" : "not-configured",
      geminiKeySlotsConfigured: geminiKeySlots,
      workersAiChat: hasWorkersAI ? "configured" : "not-configured",
      ...imageHealth,
      voiceOutput: hasKey ? "gemini-cloud-tts" : "browser-speech-fallback",
      transcription: hasKey ? "gemini-primary" : hasWorkersAI ? "cloudflare-whisper" : "not-configured",
      videoGeneration: hasKey ? "configured" : "not-configured",
      websiteBuilder: hasKey ? "configured" : "not-configured",
      models: PUBLIC_MODELS,
      modelConfigVersion: MODEL_CONFIG_VERSION,
      freeImageProviderOrder: FREE_IMAGE_PROVIDER_ORDER,
      googleAuth: Boolean(env?.GOOGLE_CLIENT_ID || env?.VITE_GOOGLE_CLIENT_ID) ? "configured" : "not-configured",
      profileSyncMode: "non-blocking",
      supabaseSync: supabaseStatus,
      supabaseUrlValid,
    },
    warnings: [
      ...(!hasKey ? ["GEMINI_API_KEY is missing: Gemini primary generation, cloud TTS, video generation, and Website Builder are unavailable (image editing falls back to Workers AI / img2img)."] : []),
      ...(!hasWorkersAI ? ["Cloudflare AI binding is missing: Workers AI chat, image editing, and Whisper transcription are unavailable."] : []),
      ...(!env?.GOOGLE_CLIENT_ID && !env?.VITE_GOOGLE_CLIENT_ID ? ["Google Client ID is missing: Google sign-in and authenticated media endpoints are unavailable."] : []),
      ...(supabaseStatus !== "configured" ? ["Supabase server credentials are incomplete: authenticated cloud profile/workspace sync is unavailable."] : []),
    ],
  };

  const publicPayload = { ok: true, service: "omni", time: payload.time, checks: { chat: payload.checks.chat, imageGeneration: hasKey || hasWorkersAI ? "configured" : "fallback", voiceOutput: hasKey || hasWorkersAI ? "configured" : "fallback", googleAuth: payload.checks.googleAuth } }; return new Response(JSON.stringify(publicPayload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      ...getCorsHeaders(request),
    },
  });
}
