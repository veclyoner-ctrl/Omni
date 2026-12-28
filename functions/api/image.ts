import { isSameOriginRequest } from "./_shared/security.ts";
import { verifyOmniGoogleRequest, type OmniGoogleAuthEnv } from "./_shared/google.ts";
import { generateOmniImage } from "./_shared/geminiImage.ts";
import { inferImageAspectRatio } from "../../src/utils/imageLimit.ts";
import { buildEnrichedImagePrompt } from "../../src/utils/imagePromptEnricher.ts";

interface Env extends OmniGoogleAuthEnv {
  GEMINI_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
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

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return { mimeType: match[1].trim(), data: match[2].trim() };
}

const MAX_SOURCE_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_SOURCE_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function validateSourceImageDataUrl(value: unknown):
  | { ok: true; image: { mimeType: string; data: string } | null }
  | { ok: false; status: 400 | 413; error: string } {
  if (value === null || value === undefined || value === "") return { ok: true, image: null };
  if (typeof value !== "string") return { ok: false, status: 400, error: "Invalid source image." };
  const parsed = parseDataUrl(value);
  if (!parsed || !ALLOWED_SOURCE_IMAGE_MIME_TYPES.has(parsed.mimeType.toLowerCase())) {
    return { ok: false, status: 400, error: "Use a JPEG, PNG, or WebP image to edit." };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(parsed.data) || parsed.data.length % 4 !== 0) {
    return { ok: false, status: 400, error: "The uploaded image data is invalid." };
  }
  const padding = parsed.data.endsWith("==") ? 2 : parsed.data.endsWith("=") ? 1 : 0;
  const byteLength = Math.floor(parsed.data.length * 3 / 4) - padding;
  if (byteLength <= 0) return { ok: false, status: 400, error: "The uploaded image is empty." };
  if (byteLength > MAX_SOURCE_IMAGE_BYTES) {
    return { ok: false, status: 413, error: "Images must be 8 MB or smaller." };
  }
  return { ok: true, image: { mimeType: parsed.mimeType.toLowerCase(), data: parsed.data } };
}

function buildFriendlyImageRetryMsg(promptText: string): string {
  if (/[\u0600-\u06FF]/.test(promptText)) {
    return "ابھی یہ تصویر تیار نہیں ہو سکی — برائے مہربانی دوبارہ کوشش کریں۔";
  }
  if (/\b(banao|bnao|tasveer|tasweer|lagao|hatao|badlo|krni|hy|mene|mje|mujhe)\b/i.test(promptText)) {
    return "Abhi yeh image tayar nahi ho saki — meharbani karke dobara koshish karein.";
  }
  return "Could not create that image right now — please tap Retry.";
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
  const userId = verifiedUser?.sub || null;
  if (!userId) {
    return jsonResponse(
      { error: "Please sign in with Google first, and I will create that right away.", loginRequired: true, creditDeducted: 0 },
      401,
      request
    );
  }

  const apiKey = env?.GEMINI_API_KEY?.trim() || "";

  let body: {
    prompt?: string;
    aspectRatio?: string;
    sourceImageDataUrl?: string | null;
    editMode?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid request body.", creditDeducted: 0 }, 400, request);
  }

  const cleanPrompt = String(body?.prompt || "").trim();
  if (!cleanPrompt) {
    return jsonResponse({ error: "Please describe the image you want to create.", creditDeducted: 0 }, 400, request);
  }

  const validAspectRatios = new Set(["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"]);
  const safeAspectRatio = typeof body.aspectRatio === "string" && validAspectRatios.has(body.aspectRatio)
    ? body.aspectRatio
    : inferImageAspectRatio(cleanPrompt);

  const editMode = String(body?.editMode || "");
  let rawPromptForModel = cleanPrompt;
  if (editMode === "background") {
    rawPromptForModel = `Keep the person/subject exact identity, face, hair, and pose intact with natural lighting and clean edges, and replace the background with: ${cleanPrompt}`;
  } else if (editMode === "outfit") {
    rawPromptForModel = `Keep the person face, expression, identity, pose, and background consistent, and change the outfit to: ${cleanPrompt}`;
  } else if (editMode === "beautify") {
    rawPromptForModel = `Subtly beautify and enhance this photo while preserving exact face and identity with natural clarity and lighting: ${cleanPrompt}`;
  }

  const sourceImageResult = validateSourceImageDataUrl(body.sourceImageDataUrl);
  if (!sourceImageResult.ok) {
    return jsonResponse({ error: sourceImageResult.error, creditDeducted: 0 }, sourceImageResult.status, request);
  }
  if (body.editMode && !sourceImageResult.image) {
    return jsonResponse({ error: "Upload an image before applying an edit.", creditDeducted: 0 }, 400, request);
  }
  const isEdit = Boolean(sourceImageResult.image || editMode);
  if (isEdit && !apiKey) {
    return jsonResponse(
      {
        error: "Photo editing needs the Gemini image API key. Text-to-image fallback is available, but it cannot edit your uploaded photo.",
        retryable: false,
        creditDeducted: 0,
      },
      503,
      request
    );
  }
  const enrichedPrompt = buildEnrichedImagePrompt(rawPromptForModel, {
    aspectRatio: safeAspectRatio,
    isEdit,
    forFallbackProvider: false,
  });
  const parts: Array<Record<string, unknown>> = [];
  if (sourceImageResult.image) {
    parts.push({ inlineData: sourceImageResult.image });
  }
  parts.push({ text: enrichedPrompt });

  const generated = await generateOmniImage(apiKey, parts, safeAspectRatio, {
    isEdit,
  });
  if (generated.ok) {
    return jsonResponse(
      {
        dataUrl: generated.dataUrl,
        mimeType: generated.mimeType,
        prompt: cleanPrompt,
        aspectRatio: safeAspectRatio,
        width: generated.width,
        height: generated.height,
        edited: Boolean(body.sourceImageDataUrl),
        creditDeducted: 0,
        model: generated.model,
        fallbackUsed: Boolean(generated.fallbackUsed),
        provider: generated.provider || "gemini",
      },
      200,
      request
    );
  }

  return jsonResponse(
    {
      error: buildFriendlyImageRetryMsg(cleanPrompt),
      retryable: true,
      creditDeducted: 0,
    },
    502,
    request
  );
}
