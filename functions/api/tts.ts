import {
  GEMINI_TTS_MODELS,
  buildGeminiGenerateContentEndpoint,
} from "../../src/utils/modelConfig.ts";
import { getGeminiKeySlots, type GeminiKeyEnv } from "./_shared/geminiKeyRotation.ts";
import { isSameOriginRequest } from "./_shared/security.ts";

interface Env extends GeminiKeyEnv {
  GEMINI_API_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

export type CloudVoiceName = "Kore" | "Charon" | "Leda";

export const MAX_CLOUD_TTS_CHARS = 1200;
export { GEMINI_TTS_MODELS };

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin && origin === url.origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
      "Access-Control-Expose-Headers": "X-Omni-TTS-Voice, X-Omni-TTS-Provider",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
    "Access-Control-Expose-Headers": "X-Omni-TTS-Voice, X-Omni-TTS-Provider",
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  request: Request
): Response {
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

export function mapCloudTtsVoice(voiceType?: string): {
  voiceName: CloudVoiceName;
  isChild: boolean;
} {
  const normalized = String(voiceType || "default").toLowerCase().trim();
  if (normalized === "man") {
    return { voiceName: "Charon", isChild: false };
  }
  if (normalized === "child") {
    return { voiceName: "Leda", isChild: true };
  }
  return { voiceName: "Kore", isChild: false };
}

export function cleanTextForCloudTts(rawText: string, language?: string): string {
  const input = String(rawText || "");
  if (!input.trim()) return "";
  const isUrduHint =
    /[\u0600-\u06FF]/.test(input) ||
    String(language || "").toLowerCase().startsWith("ur") ||
    /\b(mein|main|aap|hai|hain|hoon|krni|krna|mje|mujhe|batao|kya|kyun|kaise|nahi|theek|shukriya)\b/i.test(
      input
    );

  const codeMsg = isUrduHint
    ? " Code screen par diya gaya hai. "
    : " Code snippet is shown on screen. ";
  const diagramMsg = isUrduHint
    ? " Diagram screen par diya gaya hai. "
    : " Diagram is shown on screen. ";

  let out = input
    .replace(/```diagram[\s\S]*?```/gi, diagramMsg)
    .replace(/```[\s\S]*?```/g, codeMsg)
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*(\d+)\.\s+/gm, "$1. ")
    .replace(/[*_~#>|\\/]+/g, " ")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n+/g, ". ")
    .replace(/\.\s*\.+/g, ".")
    .replace(/\s+/g, " ")
    .trim();

  if (out.length > MAX_CLOUD_TTS_CHARS) {
    const sliced = out.slice(0, MAX_CLOUD_TTS_CHARS);
    const lastBreak = Math.max(
      sliced.lastIndexOf(". "),
      sliced.lastIndexOf("? "),
      sliced.lastIndexOf("! "),
      sliced.lastIndexOf("۔ "),
      sliced.lastIndexOf(", "),
      sliced.lastIndexOf(" ")
    );
    out = (lastBreak > MAX_CLOUD_TTS_CHARS * 0.6 ? sliced.slice(0, lastBreak) : sliced).trim();
  }
  return out;
}

export function buildCloudTtsPrompt(
  cleanText: string,
  options: { language?: string; isChild?: boolean } = {}
): string {
  const toneNote = options.isChild
    ? "Speak in a warm, friendly, bright, slightly higher-pitched youthful human voice."
    : "Speak in a warm, friendly, calm, natural human voice, clearly and at full comfortable volume, like a real person talking naturally, with correct native pronunciation of every word. ";
  const langHint = String(options.language || "").trim();
  const langNote = langHint
    ? `Speak only in ${langHint.startsWith("ja") ? "Japanese" : langHint.startsWith("zh") ? "Simplified Chinese" : langHint.startsWith("en") ? "English" : langHint}, with native pronunciation, like a real human speaker. Do not switch language. `
    : "";
  return [
    `${toneNote} ${langNote}Read the following text aloud verbatim, word-for-word, at a comfortable natural conversational pace.`,
    "If the text is in Roman Urdu or mixes Roman Urdu with English, pronounce all Roman Urdu words naturally as authentic spoken Pakistani Urdu (not English phonetics), while keeping English words natural.",
    "Do NOT translate, summarize, add commentary, or speak any extra words before or after the text.",
    "",
    cleanText,
  ].join("\n");
}

export function parsePcmSampleRate(mimeType?: string): number {
  if (!mimeType) return 24000;
  const match = mimeType.match(/rate=(\d{4,6})/i);
  if (!match) return 24000;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000 ? parsed : 24000;
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const clean = base64.replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isWavBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  );
}

export function wrapPcmAsWav(
  pcmBytes: Uint8Array,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Uint8Array<ArrayBuffer> {
  if (isWavBytes(pcmBytes)) {
    const copy = new Uint8Array(new ArrayBuffer(pcmBytes.byteLength));
    copy.set(pcmBytes);
    return copy;
  }
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = pcmBytes.byteLength;
  const wav = new Uint8Array(new ArrayBuffer(44 + dataSize));
  const view = new DataView(wav.buffer);

  // "RIFF"
  wav[0] = 0x52;
  wav[1] = 0x49;
  wav[2] = 0x46;
  wav[3] = 0x46;
  view.setUint32(4, 36 + dataSize, true);
  // "WAVE"
  wav[8] = 0x57;
  wav[9] = 0x41;
  wav[10] = 0x56;
  wav[11] = 0x45;
  // "fmt "
  wav[12] = 0x66;
  wav[13] = 0x6d;
  wav[14] = 0x74;
  wav[15] = 0x20;
  view.setUint32(16, 16, true); // PCM subchunk1 size
  view.setUint16(20, 1, true); // PCM linear quantization
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  // "data"
  wav[36] = 0x64;
  wav[37] = 0x61;
  wav[38] = 0x74;
  wav[39] = 0x61;
  view.setUint32(40, dataSize, true);
  wav.set(pcmBytes, 44);
  return wav;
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
  if (false) {
    return jsonResponse({ error: "Cloud voice synthesis is not configured on this server." }, 503, request);
  }

  let body: { text?: string; language?: string; voiceType?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400, request);
  }

  const rawText = typeof body?.text === "string" ? body.text : "";
  if (rawText.length > 16000) {
    return jsonResponse({ error: "Text is too long for voice synthesis." }, 413, request);
  }
  const language = typeof body?.language === "string" ? body.language.trim() : "auto";
  const cleanText = cleanTextForCloudTts(rawText, language);
  if (!cleanText) {
    return jsonResponse({ error: "No readable text provided." }, 400, request);
  }

  const { voiceName, isChild } = mapCloudTtsVoice(body?.voiceType);
  if (!apiKey) { try { const tlRaw = (language || "en").toLowerCase().split("-")[0]; const tl = /[\u0600-\u06FF]/.test(cleanText) ? (tlRaw === "fa" ? "fa" : tlRaw === "ar" ? "ar" : "ur") : tlRaw === "ur" ? "hi" : tlRaw || "en"; const q = encodeURIComponent(cleanText.slice(0, 190)); const freeResp = await fetch("https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=" + tl + "&q=" + q, { headers: { "User-Agent": "Mozilla/5.0" } }); if (freeResp.ok) { const buf = await freeResp.arrayBuffer(); if (buf.byteLength > 500) return new Response(buf, { status: 200, headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Omni-TTS-Voice": voiceName, "X-Omni-TTS-Provider": "free", ...getCorsHeaders(request) } }); } } catch {} } const ttsPrompt = buildCloudTtsPrompt(cleanText, { language, isChild });

  let lastStatus = 502;
  let lastErrText = "";

  for (const ttsModel of GEMINI_TTS_MODELS) {
    const endpoint = buildGeminiGenerateContentEndpoint(ttsModel);

    for (const slot of keySlots) {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, 180 + Math.random() * 120));
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 14000);
        try {
          const resp = await fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": slot.key,
            },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: ttsPrompt }],
              },
            ],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName,
                  },
                },
              },
            },
          }),
        });

        if (!resp.ok) {
          lastStatus = resp.status;
          lastErrText = await resp.text().catch(() => "");
          console.error(`[omni/tts] model=${ttsModel} status=${resp.status}`);
          if (resp.status >= 500 || resp.status === 429 || resp.status === 408 || resp.status === 404) {
            continue;
          }
          break;
        }

        const data = (await resp.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{
                inlineData?: { mimeType?: string; data?: string };
              }>;
            };
          }>;
        };

        const audioPart = (data.candidates?.[0]?.content?.parts ?? []).find(
          (p) => typeof p?.inlineData?.data === "string" && p.inlineData.data.length > 0
        );
        const inlineData = audioPart?.inlineData;
        if (!inlineData?.data) {
          continue;
        }

        const rawBytes = base64ToBytes(inlineData.data);
        if (rawBytes.byteLength === 0) {
          continue;
        }

        const sampleRate = parsePcmSampleRate(inlineData.mimeType);
        const wavBytes =
          inlineData.mimeType?.toLowerCase().includes("wav") || isWavBytes(rawBytes)
            ? rawBytes
            : wrapPcmAsWav(rawBytes, sampleRate, 1, 16);

        return new Response(wavBytes, {
          status: 200,
          headers: {
            "Content-Type": "audio/wav",
            "Content-Length": String(wavBytes.byteLength),
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Omni-TTS-Voice": voiceName,
            "X-Omni-TTS-Provider": "gemini",
            "X-Omni-TTS-Model": ttsModel,
            "Access-Control-Expose-Headers": "X-Omni-TTS-Voice, X-Omni-TTS-Provider, X-Omni-TTS-Model",
            ...getCorsHeaders(request),
          },
        });
      } catch (err: unknown) {
        console.error(`[omni/tts] fetch error: model=${ttsModel}`, err instanceof Error ? err.message : err);
      } finally {
        clearTimeout(timer);
      }
      }
    }
  }

  return jsonResponse(
    {
      error: "Cloud voice synthesis unavailable. Please try again shortly.",
    },
    lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502,
    request
  );
}
