import { PUBLIC_IMAGE_MODELS } from "./_shared/geminiImage.ts";

interface Env {
  GEMINI_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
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

  const payload = {
    ok: true,
    service: "omni",
    time: Date.now(),
    checks: {
      chat: hasKey ? "configured" : "not-configured",
      imageGeneration: hasKey ? "configured" : "not-configured",
      imageModels: PUBLIC_IMAGE_MODELS,
      models: PUBLIC_MODELS,
      googleAuth: Boolean(env?.GOOGLE_CLIENT_ID || env?.VITE_GOOGLE_CLIENT_ID) ? "configured" : "not-configured",
    },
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
