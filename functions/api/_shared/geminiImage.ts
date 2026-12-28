import { buildEnrichedImagePrompt } from "../../../src/utils/imagePromptEnricher.ts";

export const PUBLIC_IMAGE_MODELS = [
  "gemini-nano-banana-3",
  "gemini-3.1-flash-image",
  "gemini-3.1-flash-lite-image",
] as const;

export const IMAGE_FALLBACK_PROVIDER = "pollinations" as const;
export const IMAGE_FALLBACK_MODELS = ["flux", "turbo", "flux"] as const;

export const GEMINI_IMAGE_TIMEOUT_MS = 5_000;
export const FALLBACK_IMAGE_TIMEOUT_MS = 9_500;
const MIN_FALLBACK_IMAGE_BYTES = 32;
const MAX_FALLBACK_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_FALLBACK_PROMPT_CHARS = 780;

export interface GeminiImageResult {
  ok: true;
  dataUrl: string;
  mimeType: string;
  model: string;
  fallbackUsed?: boolean;
  provider?: "gemini" | "pollinations";
  width?: number;
  height?: number;
}
export interface GeminiImageFailure {
  ok: false;
  status: number;
  errorStatus: string;
  rawText: string;
  retryAfterHeader: string | null;
  quotaHit: boolean;
}
export type GeminiImageOutcome = GeminiImageResult | GeminiImageFailure;

export function getImageDimensionsForAspectRatio(aspectRatio: string): { width: number; height: number } {
  switch ((aspectRatio || "1:1").trim()) {
    case "3:4":
      return { width: 768, height: 1024 };
    case "9:16":
      return { width: 720, height: 1280 };
    case "2:3":
      return { width: 768, height: 1152 };
    case "4:5":
      return { width: 832, height: 1024 };
    case "16:9":
      return { width: 1280, height: 720 };
    case "21:9":
      return { width: 1344, height: 576 };
    case "3:2":
      return { width: 1152, height: 768 };
    case "4:3":
      return { width: 1024, height: 768 };
    case "5:4":
      return { width: 1024, height: 832 };
    case "1:1":
    default:
      return { width: 1024, height: 1024 };
  }
}

const DEFAULT_SLEEP = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export function extractPromptTextFromParts(parts: unknown[]): string {
  const texts: string[] = [];
  for (const value of parts) {
    if (!value || typeof value !== "object") continue;
    const part = value as Record<string, unknown>;
    if (typeof part.text === "string" && part.text.trim()) {
      texts.push(part.text.trim());
    }
  }
  const joined = texts.join(" ").trim();
  if (!joined) return "";
  // Prefer the user's actual request when wrapped in internal instruction boilerplate.
  const markerMatch = joined.match(/(?:user request|extra instruction)\s*:\s*(.+)$/is);
  const clean = (markerMatch?.[1] || joined).replace(/\s+/g, " ").trim();
  return clean.slice(0, MAX_FALLBACK_PROMPT_CHARS);
}

function hasInlineImagePart(parts: unknown[]): boolean {
  for (const value of parts) {
    if (!value || typeof value !== "object") continue;
    const part = value as Record<string, unknown>;
    const inline = part.inlineData as { data?: string } | undefined;
    if (inline && typeof inline.data === "string" && inline.data.length > 0) {
      return true;
    }
  }
  return false;
}

export function detectImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (!bytes || bytes.byteLength < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  // GIF: GIF87a or GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }
  return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === "function") {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...chunk);
    }
    return btoa(binary);
  }
  return Buffer.from(bytes).toString("base64");
}

function isDisallowedImageContentType(contentType: string): boolean {
  const ct = (contentType || "").toLowerCase().split(";")[0].trim();
  if (!ct) return false;
  if (ct === "application/octet-stream") return false;
  if (ct === "image/svg+xml") return true;
  return !ct.startsWith("image/");
}

function getImageFromInteraction(data: unknown): { data: string; mimeType: string } | null {
  if (!data || typeof data !== "object") return null;
  const response = data as {
    output_image?: { data?: string; mime_type?: string; mimeType?: string };
    steps?: Array<{ type?: string; content?: Array<{ type?: string; data?: string; mime_type?: string; mimeType?: string }> }>;
  };
  const direct = response.output_image;
  if (typeof direct?.data === "string" && direct.data) {
    return { data: direct.data, mimeType: direct.mime_type || direct.mimeType || "image/png" };
  }
  for (const step of response.steps || []) {
    if (step.type !== "model_output") continue;
    for (const block of step.content || []) {
      if (block.type === "image" && typeof block.data === "string" && block.data) {
        return { data: block.data, mimeType: block.mime_type || block.mimeType || "image/png" };
      }
    }
  }
  return null;
}

function toInteractionInput(parts: unknown[]): Array<Record<string, unknown>> {
  const content: Array<Record<string, string>> = [];
  for (const value of parts) {
    if (!value || typeof value !== "object") continue;
    const part = value as Record<string, unknown>;
    if (typeof part.text === "string" && part.text.trim()) {
      content.push({ type: "text", text: part.text });
      continue;
    }
    const inline = part.inlineData as { mimeType?: string; data?: string } | undefined;
    if (inline && typeof inline.data === "string" && inline.data) {
      content.push({
        type: "image",
        mime_type: inline.mimeType || "image/png",
        data: inline.data,
      });
    }
  }
  // Gemini Developer API expects content blocks directly in `input`; the
  // `user_input` wrapper belongs to a different Interactions API surface.
  return content;
}

export async function generateGeminiImage(
  apiKey: string,
  parts: unknown[],
  aspectRatio = "1:1",
  fetchFn: typeof fetch = fetch,
  options?: {
    timeoutMs?: number;
    backoffMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
    onProgress?: (statusText: string) => void;
  },
): Promise<GeminiImageOutcome> {
  const input = toInteractionInput(parts);
  if (!input.some((part) => part.type === "text")) {
    return { ok: false, status: 400, errorStatus: "MISSING_IMAGE_PROMPT", rawText: "", retryAfterHeader: null, quotaHit: false };
  }

  const timeoutMs = options?.timeoutMs ?? GEMINI_IMAGE_TIMEOUT_MS;
  const backoffMs = options?.backoffMs ?? 120;
  const sleepFn = options?.sleepFn ?? DEFAULT_SLEEP;
  let lastStatus = 0;
  let lastErrorStatus = "NO_IMAGE_OUTPUT";
  let lastRawText = "";
  let lastRetryAfterHeader: string | null = null;
  let quotaFailure: { status: number; errorStatus: string; rawText: string; retryAfterHeader: string | null } | null = null;

  for (let i = 0; i < PUBLIC_IMAGE_MODELS.length; i++) {
    const model = PUBLIC_IMAGE_MODELS[i];
    if (i > 0) {
      options?.onProgress?.("Creating image… trying another model…");
      if (backoffMs > 0) {
        await sleepFn(backoffMs);
      }
    }

    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), timeoutMs);
      const response = await fetchFn("https://generativelanguage.googleapis.com/v1beta/interactions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
            "Api-Revision": "2026-05-20",
          },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            store: false,
            input,
            response_format: {
              type: "image",
              mime_type: "image/png",
              aspect_ratio: aspectRatio,
            },
          }),
      });
      const rawText = await response.text();
      if (timeout) clearTimeout(timeout);
      if (!response.ok) {
        lastStatus = response.status;
        lastRawText = rawText;
        lastRetryAfterHeader = response.headers.get("retry-after");
        try {
          const parsed = JSON.parse(rawText) as { error?: { status?: string; message?: string } };
          lastErrorStatus = parsed.error?.status || parsed.error?.message || `HTTP_${response.status}`;
        } catch {
          lastErrorStatus = `HTTP_${response.status}`;
        }
        const quotaError = response.status === 429 || /resource_exhausted|rate.?limit|quota|too many requests|limit exceeded/i.test(
          `${lastErrorStatus} ${lastRawText}`
        );
        if (quotaError) {
          quotaFailure = {
            status: lastStatus,
            errorStatus: lastErrorStatus,
            rawText: lastRawText,
            retryAfterHeader: lastRetryAfterHeader,
          };
        }
        continue;
      }

      const parsed = JSON.parse(rawText) as unknown;
      const image = getImageFromInteraction(parsed);
      if (image) {
        const mimeType = image.mimeType.startsWith("image/") ? image.mimeType : "image/png";
        return {
          ok: true,
          dataUrl: `data:${mimeType};base64,${image.data}`,
          mimeType,
          model,
          fallbackUsed: false,
          provider: "gemini",
        };
      }
      lastStatus = 200;
      lastErrorStatus = "NO_IMAGE_OUTPUT";
      lastRawText = rawText;
    } catch (error) {
      if (timeout) clearTimeout(timeout);
      lastStatus = error instanceof Error && error.name === "AbortError" ? 504 : 0;
      lastErrorStatus = error instanceof Error && error.name === "AbortError"
        ? "IMAGE_GENERATION_TIMEOUT"
        : error instanceof Error ? error.name : "NETWORK_ERROR";
      lastRawText = error instanceof Error ? error.message : String(error);
      // Automatically continue trying remaining Gemini models before moving to fallback.
      continue;
    }
  }

  if (quotaFailure) {
    return {
      ok: false,
      status: quotaFailure.status,
      errorStatus: quotaFailure.errorStatus,
      rawText: quotaFailure.rawText,
      retryAfterHeader: quotaFailure.retryAfterHeader,
      quotaHit: true,
    };
  }

  return {
    ok: false,
    status: lastStatus,
    errorStatus: lastErrorStatus,
    rawText: lastRawText,
    retryAfterHeader: lastRetryAfterHeader,
    quotaHit: false,
  };
}

export async function generateFallbackImage(
  prompt: string,
  aspectRatio = "1:1",
  options?: {
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    backoffMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
    onProgress?: (statusText: string) => void;
    seedGenerator?: (attempt: number) => number;
    isEdit?: boolean;
  },
): Promise<GeminiImageOutcome> {
  const rawClean = (prompt || "").replace(/\s+/g, " ").trim();
  if (!rawClean) {
    return {
      ok: false,
      status: 400,
      errorStatus: "MISSING_IMAGE_PROMPT",
      rawText: "",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  const enrichedPrompt = buildEnrichedImagePrompt(rawClean, {
    aspectRatio,
    isEdit: options?.isEdit,
    forFallbackProvider: true,
  }).slice(0, MAX_FALLBACK_PROMPT_CHARS);

  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? FALLBACK_IMAGE_TIMEOUT_MS;
  const backoffMs = options?.backoffMs ?? 150;
  const sleepFn = options?.sleepFn ?? DEFAULT_SLEEP;
  const { width, height } = getImageDimensionsForAspectRatio(aspectRatio);

  let lastStatus = 0;
  let lastErrorStatus = "FALLBACK_IMAGE_FAILED";
  let lastRawText = "";
  const seenSeeds = new Set<number>();

  for (let attempt = 0; attempt < IMAGE_FALLBACK_MODELS.length; attempt++) {
    const model = IMAGE_FALLBACK_MODELS[attempt];
    if (attempt === 0) {
      options?.onProgress?.("Trying backup image engine...");
    } else {
      options?.onProgress?.("Creating image… trying another model…");
      if (backoffMs > 0) {
        await sleepFn(backoffMs);
      }
    }

    let seed = options?.seedGenerator
      ? options.seedGenerator(attempt)
      : Math.floor(Math.random() * 1_000_000_000);
    while (seenSeeds.has(seed)) {
      seed = (seed + 7919) % 1_000_000_000;
    }
    seenSeeds.add(seed);

    // On final retry attempt, simplify colons/semicolons for strict URL gateways while preserving full photo tags.
    const attemptPrompt =
      attempt === IMAGE_FALLBACK_MODELS.length - 1
        ? enrichedPrompt.replace(/[:;|]+/g, " ").replace(/\s+/g, " ").trim()
        : enrichedPrompt;
    const encodedPrompt = encodeURIComponent(attemptPrompt || enrichedPrompt);
    const url = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=${width}&height=${height}&model=${model}&nologo=true&seed=${seed}`;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), timeoutMs);
      const response = await fetchFn(url, {
        method: "GET",
        headers: {
          Accept: "image/jpeg, image/png, image/webp, image/*;q=0.8",
          "User-Agent": "OmniStudio/1.0",
          "Cache-Control": "no-store",
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        if (timeout) clearTimeout(timeout);
        lastStatus = response.status;
        lastErrorStatus = `FALLBACK_HTTP_${response.status}`;
        lastRawText = (await response.text().catch(() => "")).slice(0, 300);
        continue;
      }

      const contentType = response.headers.get("content-type") || "";
      if (isDisallowedImageContentType(contentType)) {
        if (timeout) clearTimeout(timeout);
        lastStatus = 502;
        lastErrorStatus = "FALLBACK_INVALID_CONTENT_TYPE";
        lastRawText = contentType;
        continue;
      }

      const buffer = await response.arrayBuffer();
      if (timeout) clearTimeout(timeout);
      const bytes = new Uint8Array(buffer);
      if (bytes.byteLength < MIN_FALLBACK_IMAGE_BYTES || bytes.byteLength > MAX_FALLBACK_IMAGE_BYTES) {
        lastStatus = 502;
        lastErrorStatus = bytes.byteLength === 0
          ? "FALLBACK_EMPTY_IMAGE"
          : bytes.byteLength < MIN_FALLBACK_IMAGE_BYTES
          ? "FALLBACK_IMAGE_TOO_SMALL"
          : "FALLBACK_IMAGE_TOO_LARGE";
        lastRawText = `bytes=${bytes.byteLength}`;
        continue;
      }

      const detectedMime = detectImageMimeFromBytes(bytes);
      if (!detectedMime) {
        lastStatus = 502;
        lastErrorStatus = "FALLBACK_INVALID_IMAGE_BYTES";
        lastRawText = `bytes=${bytes.byteLength}`;
        continue;
      }

      const base64 = bytesToBase64(bytes);
      return {
        ok: true,
        dataUrl: `data:${detectedMime};base64,${base64}`,
        mimeType: detectedMime,
        model: `pollinations-${model}`,
        fallbackUsed: true,
        provider: "pollinations",
        width,
        height,
      };
    } catch (error) {
      if (timeout) clearTimeout(timeout);
      lastStatus = error instanceof Error && error.name === "AbortError" ? 504 : 0;
      lastErrorStatus = error instanceof Error && error.name === "AbortError"
        ? "FALLBACK_IMAGE_TIMEOUT"
        : error instanceof Error ? error.name : "FALLBACK_NETWORK_ERROR";
      lastRawText = error instanceof Error ? error.message : String(error);
    }
  }

  return {
    ok: false,
    status: lastStatus,
    errorStatus: lastErrorStatus,
    rawText: lastRawText,
    retryAfterHeader: null,
    quotaHit: false,
  };
}

export async function generateOmniImage(
  apiKey: string | null | undefined,
  parts: unknown[],
  aspectRatio = "1:1",
  options?: {
    fetchFn?: typeof fetch;
    geminiTimeoutMs?: number;
    fallbackTimeoutMs?: number;
    backoffMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
    onProgress?: (statusText: string) => void;
    seedGenerator?: (attempt: number) => number;
    isEdit?: boolean;
  },
): Promise<GeminiImageOutcome> {
  const fetchFn = options?.fetchFn ?? fetch;
  const trimmedKey = (apiKey || "").trim();

  let geminiFailure: GeminiImageFailure | null = null;
  if (trimmedKey) {
    const geminiResult = await generateGeminiImage(trimmedKey, parts, aspectRatio, fetchFn, {
      timeoutMs: options?.geminiTimeoutMs ?? GEMINI_IMAGE_TIMEOUT_MS,
      backoffMs: options?.backoffMs,
      sleepFn: options?.sleepFn,
      onProgress: options?.onProgress,
    });
    if (geminiResult.ok) {
      return geminiResult;
    }
    geminiFailure = geminiResult;
    console.warn("[omni/image] Gemini image failed; trying fallback provider", {
      status: geminiResult.status,
      errorStatus: geminiResult.errorStatus,
    });
  }

  const cleanPrompt = extractPromptTextFromParts(parts);
  if (!cleanPrompt) {
    return geminiFailure || {
      ok: false,
      status: 400,
      errorStatus: "MISSING_IMAGE_PROMPT",
      rawText: "",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  const isEdit = options?.isEdit ?? hasInlineImagePart(parts);
  // Pollinations is a text-to-image provider: it cannot edit or preserve the
  // uploaded source image. Never return a newly generated image as an edit.
  if (isEdit) {
    return geminiFailure || {
      ok: false,
      status: 503,
      errorStatus: "GEMINI_REQUIRED_FOR_IMAGE_EDIT",
      rawText: "Image editing requires the Gemini image provider.",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  const fallbackResult = await generateFallbackImage(cleanPrompt, aspectRatio, {
    fetchFn,
    timeoutMs: options?.fallbackTimeoutMs ?? FALLBACK_IMAGE_TIMEOUT_MS,
    backoffMs: options?.backoffMs,
    sleepFn: options?.sleepFn,
    onProgress: options?.onProgress,
    seedGenerator: options?.seedGenerator,
    isEdit,
  });

  if (fallbackResult.ok) {
    return fallbackResult;
  }

  console.warn("[omni/image] All real image providers failed", {
    status: fallbackResult.status,
    errorStatus: fallbackResult.errorStatus,
  });

  return geminiFailure || fallbackResult;
}
