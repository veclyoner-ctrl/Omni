import {
  GEMINI_TRANSCRIBE_MODELS,
  WORKERS_AI_WHISPER_MODEL,
  buildGeminiGenerateContentEndpoint,
} from "../../src/utils/modelConfig.ts";
import { getGeminiKeySlots, type GeminiKeyEnv } from "./_shared/geminiKeyRotation.ts";
import { isSameOriginRequest } from "./_shared/security.ts";

interface WorkersAIBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

interface Env extends GeminiKeyEnv {
  GEMINI_API_KEY?: string;
  AI?: WorkersAIBinding;
}

interface EventContext {
  request: Request;
  env: Env;
}

const TRANSCRIBE_MODELS = GEMINI_TRANSCRIBE_MODELS;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return { mimeType: match[1].trim().toLowerCase(), data: match[2].trim() };
}

function decodeAudioBase64(data: string): Uint8Array | null {
  if (!data || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  try {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin && origin === url.origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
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

async function transcribeWithWorkersAI(
  env: Env,
  audioBytes: Uint8Array
): Promise<string> {
  if (typeof env?.AI?.run !== "function") return "";
  try {
    const result = await env.AI.run(WORKERS_AI_WHISPER_MODEL, {
      audio: Array.from(audioBytes),
    });
    if (!result || typeof result !== "object") return "";
    const record = result as Record<string, unknown>;
    return typeof record.text === "string" ? record.text.trim() : "";
  } catch (error) {
    console.error("[omni/transcribe] Workers AI Whisper failed", {
      error: error instanceof Error ? error.name : "AI_BINDING_ERROR",
    });
    return "";
  }
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: getCorsHeaders(context.request) });
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;
  if (!isSameOriginRequest(request)) {
    return jsonResponse({ error: "Cross-origin request blocked." }, 403, request);
  }
  const keySlots = getGeminiKeySlots(env || {});
  const apiKey = keySlots[0]?.key || "";

  let body: { audioDataUrl?: string; languageHint?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400, request);
  }

  const parsed = typeof body?.audioDataUrl === "string" ? parseDataUrl(body.audioDataUrl) : null;
  if (!parsed || !parsed.mimeType.startsWith("audio/")) {
    return jsonResponse({ error: "No valid audio received." }, 400, request);
  }
  if (
    !parsed.data ||
    parsed.data.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(parsed.data)
  ) {
    return jsonResponse({ error: "The audio data is invalid." }, 400, request);
  }
  const padding = parsed.data.endsWith("==") ? 2 : parsed.data.endsWith("=") ? 1 : 0;
  const estimatedBytes = Math.floor(parsed.data.length * 3 / 4) - padding;
  if (estimatedBytes <= 0) {
    return jsonResponse({ error: "The audio data is empty." }, 400, request);
  }
  if (estimatedBytes > MAX_AUDIO_BYTES) {
    return jsonResponse({ error: "Audio must be 8 MB or smaller." }, 413, request);
  }
  const audioBytes = decodeAudioBase64(parsed.data);
  if (!audioBytes?.byteLength) {
    return jsonResponse({ error: "The audio data is invalid." }, 400, request);
  }

  const hint = body.languageHint || "auto";
  const instruction =
    hint?.startsWith("ja") ? "Transcribe the spoken audio verbatim in Japanese. Output ONLY the transcribed words, nothing else." : hint?.startsWith("zh") ? "Transcribe the spoken audio verbatim in Simplified Chinese. Output ONLY the transcribed words, nothing else." : hint?.startsWith("en") ? "Transcribe the spoken audio verbatim in English. Output ONLY the transcribed words, nothing else." : hint === "ur-PK"
      ? "Transcribe the spoken audio verbatim in Urdu script. Output ONLY the transcribed words, nothing else."
      : hint === "en-PK"
      ? "Transcribe the spoken audio verbatim in Roman Urdu or English as spoken. Output ONLY the transcribed words, nothing else."
      : "Transcribe the spoken audio accurately in its spoken language (English, Japanese, Chinese, Urdu, or Roman Urdu). Output ONLY the transcribed words, nothing else.";

  if (keySlots.length > 0) {
    for (const model of TRANSCRIBE_MODELS) {
      for (const slot of keySlots) {
        try {
          const resp = await fetch(
            buildGeminiGenerateContentEndpoint(model),
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": slot.key,
              },
              body: JSON.stringify({
                contents: [
                  {
                    role: "user",
                    parts: [
                      { inlineData: { mimeType: parsed.mimeType, data: parsed.data } },
                      { text: instruction },
                    ],
                  },
                ],
                generationConfig: { temperature: 0, maxOutputTokens: 512 },
              }),
            }
          );
          if (!resp.ok) continue;
          const data = (await resp.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const text = (data.candidates?.[0]?.content?.parts ?? [])
            .map((p) => p.text ?? "")
            .join("")
            .trim();
          if (text) return jsonResponse({ text, provider: "gemini", model }, 200, request);
        } catch {
          // Try the next key slot or model before using the Cloudflare fallback.
        }
      }
    }
  }

  const workersAiText = await transcribeWithWorkersAI(env, audioBytes);
  if (workersAiText) {
    return jsonResponse({ text: workersAiText, provider: "cloudflare-workers-ai-whisper" }, 200, request);
  }

  if (!apiKey && typeof env?.AI?.run !== "function") {
    return jsonResponse(
      { error: "Voice transcription is temporarily unavailable on this server." },
      503,
      request
    );
  }
  return jsonResponse({ error: "Could not transcribe audio right now. Please try again." }, 502, request);
}
