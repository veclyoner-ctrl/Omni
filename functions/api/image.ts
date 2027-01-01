import { isSameOriginRequest } from "./_shared/security.ts";
import { verifyOmniGoogleRequest, type OmniGoogleAuthEnv } from "./_shared/google.ts";
import {
  executeOmniImageRequest,
  type ExecuteImageRequestBody,
} from "./_shared/imageRoute.ts";

import { type WorkersAIBindingLike } from "./_shared/geminiImage.ts";
import { getGeminiKeySlots, type GeminiKeyEnv } from "./_shared/geminiKeyRotation.ts";

interface Env extends OmniGoogleAuthEnv, GeminiKeyEnv {
  AI?: WorkersAIBindingLike;
  GEMINI_API_KEY?: string;
  GEMINI_API_KEY_1?: string;
  GEMINI_API_KEY_2?: string;
  GEMINI_API_KEY_3?: string;
  GEMINI_API_KEY_4?: string; GROQ_API_KEY?: string; GROQ_API_KEY_2?: string; OPENROUTER_API_KEY?: string; OPENROUTER_API_KEY_2?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  AI_HORDE_API_KEY?: string;
  POLLINATIONS_API_KEY?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin && origin === url.origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
  };
}

function jsonResponse(body: Record<string, unknown>, status: number, request: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...getCorsHeaders(request),
    },
  });
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: getCorsHeaders(context.request) });
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;

  if (!isSameOriginRequest(request)) {
    return jsonResponse({ error: "Cross-origin request blocked.", creditDeducted: 0 }, 403, request);
  }

  const verifiedUser = await verifyOmniGoogleRequest(request, env);
  const userId = verifiedUser?.sub || "guest";
  if (!userId) {
    return jsonResponse(
      {
        error: "Please sign in with Google first, and I will create that right away.",
        loginRequired: true,
        creditDeducted: 0,
      },
      401,
      request
    );
  }

  let body: ExecuteImageRequestBody;
  try {
    body = (await request.json()) as ExecuteImageRequestBody;
  } catch {
    return jsonResponse({ error: "Invalid request body.", creditDeducted: 0 }, 400, request);
  }

  const keySlots = getGeminiKeySlots(env || {});
  const result = await executeOmniImageRequest({
    userId,
    apiKey: keySlots[0]?.key || "",
    env,
    ai: env?.AI,
    body,
  });

  return jsonResponse(result.body, result.status, request);
}
