import {
  IMAGE_EDIT_FALLBACK_MODELS,
  IMAGE_FALLBACK_MODELS,
  IMAGE_FALLBACK_PROVIDER,
  PUBLIC_IMAGE_MODELS,
} from "./_shared/geminiImage.ts";

interface Env {
  AI?: { run?: (...args: unknown[]) => Promise<unknown> };
  GEMINI_API_KEY?: string;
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

const PUBLIC_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-flash-latest",
];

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
  const hasKey = Boolean(
    (env?.GEMINI_API_KEY || (typeof process !== "undefined" && process.env?.GEMINI_API_KEY) || "").trim()
  );
  const hasWorkersAI = typeof env?.AI?.run === "function";
  const supaUrl = (env?.SUPABASE_URL || env?.VITE_SUPABASE_URL || "").trim();
  const supaKey = (env?.SUPABASE_SERVICE_ROLE_KEY || env?.SUPABASE_SECRET_KEY || "").trim();
  const supabaseStatus =
    supaUrl && supaKey ? "configured" : supaUrl || supaKey ? "partial" : "not-configured";
  const supabaseUrlValid = supaUrl ? /^https:\/\/[^\s]+/i.test(supaUrl) : false;

  const payload = {
    ok: true,
    service: "omni",
    time: Date.now(),
    checks: {
      chat: hasKey || hasWorkersAI ? "configured" : "not-configured",
      chatProvider: hasKey ? "gemini-primary" : hasWorkersAI ? "cloudflare-workers-ai" : "not-configured",
      workersAiChat: hasWorkersAI ? "configured" : "not-configured",
      imageGeneration: hasKey ? "gemini-primary" : "pollinations-fallback",
      imageEditing: hasKey && hasWorkersAI
        ? "gemini + workers-ai + img2img-fallback"
        : hasWorkersAI
        ? "workers-ai + img2img-fallback"
        : hasKey
        ? "gemini + img2img-fallback"
        : "img2img-fallback",
      imageFallback: "configured",
      imageFallbackProvider: IMAGE_FALLBACK_PROVIDER,
      imageFallbackModels: IMAGE_FALLBACK_MODELS,
      imageEditFallbackModels: IMAGE_EDIT_FALLBACK_MODELS,
      imageModels: PUBLIC_IMAGE_MODELS,
      voiceOutput: hasKey ? "gemini-cloud-tts" : "browser-speech-fallback",
      transcription: hasKey ? "gemini-primary" : hasWorkersAI ? "cloudflare-whisper" : "not-configured",
      videoGeneration: hasKey ? "configured" : "not-configured",
      websiteBuilder: hasKey ? "configured" : "not-configured",
      models: PUBLIC_MODELS,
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

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      ...getCorsHeaders(request),
    },
  });
}
