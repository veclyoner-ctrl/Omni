import { reserveOmniAllowance, refundOmniAllowance } from "./_shared/allowances.ts";

interface Env {
  GEMINI_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

const PUBLIC_IMAGE_CHAIN = [
  "gemini-2.5-flash-image",
  "gemini-3.1-flash-lite-image",
  "gemini-3.1-flash-image",
  "gemini-3-pro-image",
] as const;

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

function extractErrorStatus(rawText: string, httpStatus: number): string {
  try {
    const parsed = JSON.parse(rawText) as { error?: { status?: string } };
    if (typeof parsed?.error?.status === "string" && parsed.error.status.trim()) {
      return parsed.error.status.trim();
    }
  } catch {
    // ignore
  }
  return `HTTP_${httpStatus}`;
}

function isImageQuotaStatus(status: number, errorStatus: string, rawText = ""): boolean {
  const joined = `${errorStatus} ${rawText}`.toLowerCase();
  return (
    status === 429 ||
    joined.includes("resource_exhausted") ||
    joined.includes("rate limit") ||
    joined.includes("too many requests") ||
    joined.includes("quota") ||
    joined.includes("limit exceeded")
  );
}

function parseImageRetryInfo(
  retryAfterHeader: string | null | undefined,
  rawText: string
): { retryAfterMs: number; isEstimated: boolean } {
  const MIN_MS = 10 * 1000;
  const MAX_MS = 15 * 60 * 60 * 1000;
  const DEFAULT_EST_MS = 15 * 60 * 1000;

  if (retryAfterHeader && retryAfterHeader.trim()) {
    const val = retryAfterHeader.trim();
    if (/^\d+$/.test(val)) {
      return { retryAfterMs: Math.min(MAX_MS, Math.max(MIN_MS, Number(val) * 1000)), isEstimated: false };
    }
    const parsedDate = Date.parse(val);
    if (Number.isFinite(parsedDate) && parsedDate > Date.now()) {
      return { retryAfterMs: Math.min(MAX_MS, Math.max(MIN_MS, parsedDate - Date.now())), isEstimated: false };
    }
  }
  try {
    const parsed = JSON.parse(rawText) as { error?: { details?: Array<{ retryDelay?: string }> } };
    const details = parsed?.error?.details;
    if (Array.isArray(details)) {
      for (const d of details) {
        if (typeof d?.retryDelay === "string") {
          const m = d.retryDelay.match(/^([\d.]+)s$/i);
          if (m) {
            return {
              retryAfterMs: Math.min(MAX_MS, Math.max(MIN_MS, Math.ceil(Number(m[1]) * 1000))),
              isEstimated: false,
            };
          }
        }
      }
    }
  } catch {
    // ignore
  }
  const textMatch = rawText.match(/retry\s+(?:in|after)\s+([\d.]+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/i);
  if (textMatch) {
    const amount = Number(textMatch[1]);
    const unit = textMatch[2].toLowerCase();
    const mult = unit.startsWith("h") ? 3600 : unit.startsWith("m") ? 60 : 1;
    if (Number.isFinite(amount) && amount > 0) {
      return {
        retryAfterMs: Math.min(MAX_MS, Math.max(MIN_MS, Math.ceil(amount * mult * 1000))),
        isEstimated: false,
      };
    }
  }
  return { retryAfterMs: DEFAULT_EST_MS, isEstimated: true };
}

function buildImageLimitMsg(promptText: string, limitedUntil: number, isEstimated: boolean): string {
  const pillTime = new Date(limitedUntil).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  if (/[\u0600-\u06FF]/.test(promptText)) {
    return isEstimated
      ? `ابھی امیج کی حد مکمل ہے — برائے مہربانی تقریباً ${pillTime} (زیادہ سے زیادہ 15 گھنٹے) کے بعد دوبارہ کوشش کریں۔`
      : `ابھی امیج کی حد مکمل ہے — برائے مہربانی ${pillTime} کے بعد دوبارہ کوشش کریں۔`;
  }
  if (/\b(banao|bnao|tasveer|tasweer|lagao|hatao|badlo|krni|hy|mene|mje|mujhe)\b/i.test(promptText)) {
    return isEstimated
      ? `Abhi image limit full hai — meharbani karke taqreeban ${pillTime} (max 15 hours) ke baad dobara koshish karein.`
      : `Abhi image limit full hai — meharbani karke ${pillTime} ke baad dobara koshish karein.`;
  }
  return isEstimated
    ? `Your image limit is full for now — please try again around ${pillTime} (15-hour refill cycle).`
    : `Your image limit is full for now — please try again at ${pillTime}.`;
}

async function verifyGoogleIdToken(request: Request, env: Env): Promise<string | null> {
  const expectedClientId = (env?.GOOGLE_CLIENT_ID || env?.VITE_GOOGLE_CLIENT_ID || "").trim();
  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";
  if (!token || !expectedClientId) return null;
  try {
    const resp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`
    );
    if (!resp.ok) return null;
    const info = (await resp.json()) as {
      iss?: string;
      aud?: string;
      email_verified?: string | boolean;
      exp?: string | number;
      sub?: string;
      email?: string;
    };
    const issValid = info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
    const audValid = info.aud === expectedClientId;
    const emailVerified = info.email_verified === true || info.email_verified === "true";
    const expMs = Number(info.exp) * 1000;
    const valid = issValid && audValid && emailVerified && Number.isFinite(expMs) && expMs > Date.now();
    return valid && info.sub && info.email ? info.sub : null;
  } catch {
    return null;
  }
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: getCorsHeaders(context.request) });
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;

  const userId = await verifyGoogleIdToken(request, env);
  if (!userId) {
    return jsonResponse(
      { error: "Please log in with Google first, and I will create that right away.", loginRequired: true, creditDeducted: 0 },
      401,
      request
    );
  }

  const apiKey = env?.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      { error: "Omni is missing its GEMINI_API_KEY configuration.", creditDeducted: 0 },
      500,
      request
    );
  }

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
    : "1:1";

  const editMode = String(body?.editMode || "");
  let finalPrompt = cleanPrompt;
  if (editMode === "background") {
    finalPrompt = `Keep the person/subject's exact identity, face, hair, and pose intact with natural lighting and clean edges, and replace the background with: ${cleanPrompt}`;
  } else if (editMode === "outfit") {
    finalPrompt = `Keep the person's face, expression, identity, pose, and background consistent, and change the outfit to: ${cleanPrompt}`;
  } else if (editMode === "beautify") {
    finalPrompt = `Subtly beautify and professionally enhance this photo while preserving the person's exact face and identity, with balanced lighting, crisp clarity, and natural skin tones. Extra instruction: ${cleanPrompt}`;
  }

  const sourceImageResult = validateSourceImageDataUrl(body.sourceImageDataUrl);
  if (!sourceImageResult.ok) {
    return jsonResponse({ error: sourceImageResult.error, creditDeducted: 0 }, sourceImageResult.status, request);
  }
  if (body.editMode && !sourceImageResult.image) {
    return jsonResponse({ error: "Upload an image before applying an edit.", creditDeducted: 0 }, 400, request);
  }
  const parts: Array<Record<string, unknown>> = [];
  if (sourceImageResult.image) {
    parts.push({ inlineData: sourceImageResult.image });
  }
  parts.push({ text: finalPrompt });

  const allowanceResult = await reserveOmniAllowance(env, userId, "images", "pages_image_generation");
  if (!allowanceResult.ok) {
    return jsonResponse(
      {
        error: allowanceResult.reason === "exhausted"
          ? "Your image allowance is exhausted. It will refill on your next 15-hour cycle."
          : "Omni could not verify your image allowance right now. Please try again shortly.",
        quotaExceeded: allowanceResult.reason === "exhausted",
        allowance: allowanceResult.reason === "exhausted" ? allowanceResult.allowance : undefined,
        creditDeducted: 0,
      },
      allowanceResult.reason === "exhausted" ? 429 : 503,
      request
    );
  }
  const reservation = allowanceResult.reservation;

  let lastStatus = 0;
  let lastErrorStatus = "NO_IMAGE_OUTPUT";
  let lastRawErr = "";
  let lastRetryAfterHeader: string | null = null;
  let quotaHit = false;

  for (let i = 0; i < PUBLIC_IMAGE_CHAIN.length; i++) {
    const model = PUBLIC_IMAGE_CHAIN[i];
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 250 + Math.floor(Math.random() * 150)));
    }
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: { responseModalities: ["IMAGE", "TEXT"], imageConfig: { aspectRatio: safeAspectRatio } },
          }),
        }
      );
      const rawText = await resp.text();
      if (!resp.ok) {
        lastStatus = resp.status;
        lastErrorStatus = extractErrorStatus(rawText, resp.status);
        lastRawErr = rawText;
        lastRetryAfterHeader = resp.headers.get("retry-after");
        if (isImageQuotaStatus(resp.status, lastErrorStatus, rawText)) {
          quotaHit = true;
        }
        console.error("[omni/image] failed", { model, status: resp.status, errorStatus: lastErrorStatus });
        continue;
      }
      const data = JSON.parse(rawText) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }>;
          };
        }>;
      };
      const imgPart = (data.candidates?.[0]?.content?.parts ?? []).find(
        (p) => p?.inlineData?.data && (p.inlineData.mimeType || "image/png").startsWith("image/")
      );
      if (imgPart?.inlineData?.data) {
        const mimeType = imgPart.inlineData.mimeType || "image/png";
        return jsonResponse(
          {
            dataUrl: `data:${mimeType};base64,${imgPart.inlineData.data}`,
            mimeType,
            prompt: cleanPrompt,
            aspectRatio: safeAspectRatio,
            edited: Boolean(body.sourceImageDataUrl),
            creditDeducted: 0,
            model,
            allowance: {
              pool: "images",
              remaining: reservation.remaining,
              limit: reservation.limit,
              nextRefillAt: reservation.nextRefillAt,
            },
          },
          200,
          request
        );
      }
      lastStatus = 200;
      lastErrorStatus = "NO_IMAGE_PART";
    } catch (e) {
      lastStatus = 0;
      lastErrorStatus = e instanceof Error ? e.name : "NETWORK_ERROR";
      console.error("[omni/image] fetch error", { model, status: 0, errorStatus: lastErrorStatus });
    }
  }

  await refundOmniAllowance(env, reservation);

  if (quotaHit) {
    const { retryAfterMs, isEstimated } = parseImageRetryInfo(lastRetryAfterHeader, lastRawErr);
    const limitedUntil = Date.now() + retryAfterMs;
    const limitMsg = buildImageLimitMsg(cleanPrompt, limitedUntil, isEstimated);
    return jsonResponse(
      {
        error: limitMsg,
        imageLimited: true,
        limitedUntil,
        isEstimated,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
        status: lastStatus,
        errorStatus: lastErrorStatus,
        creditDeducted: 0,
      },
      429,
      request
    );
  }

  return jsonResponse(
    {
      error: `Image generation hit a temporary provider issue (${lastStatus > 0 ? `${lastStatus} ` : ""}${lastErrorStatus}). Your prompt is kept — tap Retry to try again in Omni. No credits were deducted.`,
      creditDeducted: 0,
    },
    502,
    request
  );
}
