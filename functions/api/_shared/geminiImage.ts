import { buildEnrichedImagePrompt } from "../../../src/utils/imagePromptEnricher.ts";

// Ordered strictly using documented Gemini Interactions image generation & editing models.
// Note: "gemini-3.1-flash-lite-image" is the default general generation/editing model;
// "gemini-nano-banana-3" and "gemini-3-pro-image" serve as supported high-quality fallbacks.
export const PUBLIC_IMAGE_MODELS = [
  "gemini-3.1-flash-lite-image",
  "gemini-nano-banana-3",
  "gemini-3-pro-image",
] as const;

export const IMAGE_FALLBACK_PROVIDER = "pollinations" as const;
export const IMAGE_FALLBACK_MODELS = ["flux", "turbo", "flux"] as const;

// Photo uploads + multimodal image editing routinely take 8-22s on Gemini.
// A 5s timeout caused premature failures before the model could finish editing.
export const GEMINI_IMAGE_TIMEOUT_MS = 22_000;
export const GEMINI_IMAGE_TOTAL_BUDGET_MS = 52_000;
export const FALLBACK_IMAGE_TIMEOUT_MS = 12_000;
const MIN_FALLBACK_IMAGE_BYTES = 32;
const MAX_FALLBACK_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_FALLBACK_PROMPT_CHARS = 780;
const MAX_SIMPLIFIED_PROMPT_CHARS = 380;

export interface GeminiImageResult {
  ok: true;
  dataUrl: string;
  mimeType: string;
  model: string;
  fallbackUsed?: boolean;
  provider?: "gemini" | "pollinations";
  width?: number;
  height?: number;
  attempts?: number;
}
export interface GeminiImageFailure {
  ok: false;
  status: number;
  errorStatus: string;
  rawText: string;
  retryAfterHeader: string | null;
  quotaHit: boolean;
  attempts?: number;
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

export function computeExponentialBackoffMs(
  retryIndex: number,
  baseBackoffMs = 300,
  randomFn: () => number = Math.random
): number {
  if (baseBackoffMs <= 0) return 0;
  const exponential = baseBackoffMs * Math.pow(2, Math.max(0, retryIndex));
  const jitterCap = Math.max(40, Math.round(baseBackoffMs * 0.5));
  const jitter = Math.floor(Math.max(0, Math.min(0.9999, randomFn())) * jitterCap);
  return Math.min(2_600, Math.round(exponential + jitter));
}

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

function buildSimplifiedEditPrompt(parts: unknown[], isEdit: boolean): string {
  const clean = extractPromptTextFromParts(parts)
    .replace(/\b(?:Photorealistic|DSLR|strictly\s+no\s+cartoon)[^.]*\./gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const base = clean.slice(0, MAX_SIMPLIFIED_PROMPT_CHARS).trim();
  if (!base) return isEdit ? "Edit this image cleanly as requested." : "Create a clean image.";
  return base;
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

function isValidBase64ImagePayload(data: string, mimeType: string): boolean {
  const cleaned = data.replace(/\s+/g, "");
  if (cleaned.length < 4) return false;
  if (!/^[A-Za-z0-9+/=_-]+$/.test(cleaned)) return false;
  const normalizedMime = (mimeType || "image/png").toLowerCase().split(";")[0].trim();
  if (normalizedMime === "image/svg+xml") return false;
  return normalizedMime.startsWith("image/");
}

function getImageFromInteraction(data: unknown): { data: string; mimeType: string } | null {
  if (!data || typeof data !== "object") return null;
  const response = data as {
    output_image?: { data?: string; mime_type?: string; mimeType?: string };
    steps?: Array<{ type?: string; content?: Array<{ type?: string; data?: string; mime_type?: string; mimeType?: string }> }>;
  };
  const direct = response.output_image;
  if (typeof direct?.data === "string" && direct.data.trim()) {
    const mimeType = (direct.mime_type || direct.mimeType || "image/png").trim();
    if (isValidBase64ImagePayload(direct.data, mimeType)) {
      return { data: direct.data.replace(/\s+/g, ""), mimeType };
    }
  }
  for (const step of response.steps || []) {
    if (step.type !== "model_output") continue;
    for (const block of step.content || []) {
      if (block.type === "image" && typeof block.data === "string" && block.data.trim()) {
        const mimeType = (block.mime_type || block.mimeType || "image/png").trim();
        if (isValidBase64ImagePayload(block.data, mimeType)) {
          return { data: block.data.replace(/\s+/g, ""), mimeType };
        }
      }
    }
  }
  return null;
}

function toInteractionInput(
  parts: unknown[],
  overrideText?: string
): Array<Record<string, unknown>> {
  const content: Array<Record<string, string>> = [];
  let addedOverrideText = false;
  for (const value of parts) {
    if (!value || typeof value !== "object") continue;
    const part = value as Record<string, unknown>;
    if (typeof part.text === "string" && part.text.trim()) {
      if (overrideText !== undefined) {
        if (!addedOverrideText) {
          content.push({ type: "text", text: overrideText });
          addedOverrideText = true;
        }
      } else {
        content.push({ type: "text", text: part.text });
      }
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
  if (overrideText !== undefined && !addedOverrideText && overrideText.trim()) {
    content.push({ type: "text", text: overrideText });
  }
  return content;
}

function classifyHttpStatus(status: number, errorStatus: string): string {
  if (status === 429) return "429";
  if (status === 504 || errorStatus === "IMAGE_GENERATION_TIMEOUT") return "timeout";
  if (status === 0) return "network";
  if (status >= 500) return "5xx";
  if (status >= 400) return "4xx";
  if (errorStatus === "NO_IMAGE_OUTPUT") return "empty";
  if (errorStatus === "MALFORMED_RESPONSE") return "malformed";
  return "other";
}

function isTransientHttpStatus(status: number): boolean {
  return (
    status === 408 ||
    status === 409 ||
    status === 425 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status >= 500
  );
}

function looksLikeParamRejection(status: number, errorStatus: string, rawText: string): boolean {
  if (status !== 400 && status !== 422) return false;
  return /aspect_ratio|mime_type|response_format|image_size|invalid_argument|unknown name|cannot find field|unsupported/i.test(
    `${errorStatus} ${rawText}`
  );
}

function looksLikePromptRejection(status: number, errorStatus: string, rawText: string): boolean {
  if (status !== 400 && status !== 422) return false;
  return /prompt|too long|token|length|character|complex|text/i.test(`${errorStatus} ${rawText}`);
}

type ResponseFormatVariant = "full" | "aspect_only" | "minimal";

function buildResponseFormat(
  variant: ResponseFormatVariant,
  aspectRatio: string
): Record<string, string> {
  if (variant === "minimal") {
    return { type: "image" };
  }
  if (variant === "aspect_only") {
    return aspectRatio ? { type: "image", aspect_ratio: aspectRatio } : { type: "image" };
  }
  return {
    type: "image",
    mime_type: "image/png",
    aspect_ratio: aspectRatio,
  };
}

function logImageDiagnostic(details: {
  stage: string;
  attempt: number;
  model: string;
  statusClass: string;
  errorStatus?: string;
  durationMs: number;
  isEdit: boolean;
  fallbackStep?: string;
}): void {
  const payload = {
    stage: details.stage,
    attempt: details.attempt,
    model: details.model,
    statusClass: details.statusClass,
    errorStatus: details.errorStatus,
    durationMs: details.durationMs,
    isEdit: details.isEdit,
    fallbackStep: details.fallbackStep,
  };
  if (details.statusClass === "ok") {
    console.info("[omni/image] diagnostic", payload);
  } else {
    console.warn("[omni/image] diagnostic", payload);
  }
}

export async function generateGeminiImage(
  apiKey: string,
  parts: unknown[],
  aspectRatio = "1:1",
  fetchFn: typeof fetch = fetch,
  options?: {
    timeoutMs?: number;
    totalBudgetMs?: number;
    backoffMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
    randomFn?: () => number;
    onProgress?: (statusText: string) => void;
    isEdit?: boolean;
  },
): Promise<GeminiImageOutcome> {
  const isEdit = options?.isEdit ?? hasInlineImagePart(parts);
  const input = toInteractionInput(parts);
  if (!input.some((part) => part.type === "text")) {
    return {
      ok: false,
      status: 400,
      errorStatus: "MISSING_IMAGE_PROMPT",
      rawText: "",
      retryAfterHeader: null,
      quotaHit: false,
      attempts: 0,
    };
  }

  const timeoutMs = options?.timeoutMs ?? GEMINI_IMAGE_TIMEOUT_MS;
  const totalBudgetMs = options?.totalBudgetMs ?? GEMINI_IMAGE_TOTAL_BUDGET_MS;
  const backoffMs = options?.backoffMs ?? 280;
  const sleepFn = options?.sleepFn ?? DEFAULT_SLEEP;
  const randomFn = options?.randomFn ?? Math.random;
  const startedAt = Date.now();

  let totalAttempts = 0;
  let lastStatus = 0;
  let lastErrorStatus = "NO_IMAGE_OUTPUT";
  let lastRawText = "";
  let lastRetryAfterHeader: string | null = null;
  let quotaFailure: { status: number; errorStatus: string; rawText: string; retryAfterHeader: string | null } | null = null;

  const waitWithBudget = async (retryIdx: number): Promise<boolean> => {
    const remaining = totalBudgetMs - (Date.now() - startedAt);
    if (remaining <= 1_000) return false;
    const waitMs = computeExponentialBackoffMs(retryIdx, backoffMs, randomFn);
    if (waitMs <= 0) return true;
    const clamped = Math.min(waitMs, Math.max(0, remaining - 1_000));
    if (clamped > 0) {
      await sleepFn(clamped);
    }
    return totalBudgetMs - (Date.now() - startedAt) > 500;
  };

  const invokeSingleAttempt = async (
    model: string,
    requestInput: Array<Record<string, unknown>>,
    formatVariant: ResponseFormatVariant,
    fallbackStep?: string
  ): Promise<
    | { ok: true; result: GeminiImageResult }
    | {
        ok: false;
        status: number;
        errorStatus: string;
        rawText: string;
        retryAfterHeader: string | null;
        quotaError: boolean;
        transient: boolean;
      }
  > => {
    totalAttempts += 1;
    const attemptStart = Date.now();
    const remaining = totalBudgetMs - (attemptStart - startedAt);
    const effectiveTimeoutMs = Math.max(500, Math.min(timeoutMs, remaining));
    let timeout: ReturnType<typeof setTimeout> | undefined;

    try {
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), effectiveTimeoutMs);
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
          input: requestInput,
          response_format: buildResponseFormat(formatVariant, aspectRatio),
        }),
      });
      const rawText = await response.text();
      if (timeout) clearTimeout(timeout);
      const durationMs = Date.now() - attemptStart;

      if (!response.ok) {
        const retryAfterHeader = response.headers.get("retry-after");
        let parsedErrorStatus = `HTTP_${response.status}`;
        try {
          const parsed = JSON.parse(rawText) as { error?: { status?: string; message?: string } };
          parsedErrorStatus = parsed.error?.status || parsed.error?.message || `HTTP_${response.status}`;
        } catch {
          parsedErrorStatus = `HTTP_${response.status}`;
        }
        const quotaError =
          response.status === 429 ||
          /resource_exhausted|rate.?limit|quota|too many requests|limit exceeded/i.test(
            `${parsedErrorStatus} ${rawText}`
          );
        logImageDiagnostic({
          stage: "gemini_interactions",
          attempt: totalAttempts,
          model,
          statusClass: classifyHttpStatus(response.status, parsedErrorStatus),
          errorStatus: parsedErrorStatus,
          durationMs,
          isEdit,
          fallbackStep,
        });
        return {
          ok: false,
          status: response.status,
          errorStatus: parsedErrorStatus,
          rawText,
          retryAfterHeader,
          quotaError,
          transient: isTransientHttpStatus(response.status) || quotaError,
        };
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText) as unknown;
      } catch {
        logImageDiagnostic({
          stage: "gemini_interactions",
          attempt: totalAttempts,
          model,
          statusClass: "malformed",
          errorStatus: "MALFORMED_RESPONSE",
          durationMs,
          isEdit,
          fallbackStep,
        });
        return {
          ok: false,
          status: 502,
          errorStatus: "MALFORMED_RESPONSE",
          rawText: rawText.slice(0, 300),
          retryAfterHeader: null,
          quotaError: false,
          transient: true,
        };
      }

      const image = getImageFromInteraction(parsed);
      if (image) {
        const mimeType = image.mimeType.startsWith("image/") ? image.mimeType : "image/png";
        logImageDiagnostic({
          stage: "gemini_interactions",
          attempt: totalAttempts,
          model,
          statusClass: "ok",
          durationMs,
          isEdit,
          fallbackStep,
        });
        return {
          ok: true,
          result: {
            ok: true,
            dataUrl: `data:${mimeType};base64,${image.data}`,
            mimeType,
            model,
            fallbackUsed: Boolean(fallbackStep),
            provider: "gemini",
            attempts: totalAttempts,
          },
        };
      }

      logImageDiagnostic({
        stage: "gemini_interactions",
        attempt: totalAttempts,
        model,
        statusClass: "empty",
        errorStatus: "NO_IMAGE_OUTPUT",
        durationMs,
        isEdit,
        fallbackStep,
      });
      return {
        ok: false,
        status: 200,
        errorStatus: "NO_IMAGE_OUTPUT",
        rawText: rawText.slice(0, 300),
        retryAfterHeader: null,
        quotaError: false,
        transient: true,
      };
    } catch (error) {
      if (timeout) clearTimeout(timeout);
      const isAbort = error instanceof Error && error.name === "AbortError";
      const status = isAbort ? 504 : 0;
      const errorStatus = isAbort
        ? "IMAGE_GENERATION_TIMEOUT"
        : error instanceof Error
        ? error.name
        : "NETWORK_ERROR";
      logImageDiagnostic({
        stage: "gemini_interactions",
        attempt: totalAttempts,
        model,
        statusClass: classifyHttpStatus(status, errorStatus),
        errorStatus,
        durationMs: Date.now() - attemptStart,
        isEdit,
        fallbackStep,
      });
      return {
        ok: false,
        status,
        errorStatus,
        rawText: error instanceof Error ? error.message : String(error),
        retryAfterHeader: null,
        quotaError: false,
        transient: true,
      };
    }
  };

  for (let i = 0; i < PUBLIC_IMAGE_MODELS.length; i++) {
    if (totalBudgetMs - (Date.now() - startedAt) <= 500) break;

    const model = PUBLIC_IMAGE_MODELS[i];
    if (i > 0) {
      options?.onProgress?.(
        isEdit
          ? "Still editing your image… trying another model…"
          : "Creating image… trying another model…"
      );
      const canContinue = await waitWithBudget(i - 1);
      if (!canContinue) break;
    }

    let attemptRes = await invokeSingleAttempt(model, input, "full");
    if (attemptRes.ok) return attemptRes.result;

    lastStatus = attemptRes.status;
    lastErrorStatus = attemptRes.errorStatus;
    lastRawText = attemptRes.rawText;
    lastRetryAfterHeader = attemptRes.retryAfterHeader;
    if (attemptRes.quotaError) {
      quotaFailure = {
        status: attemptRes.status,
        errorStatus: attemptRes.errorStatus,
        rawText: attemptRes.rawText,
        retryAfterHeader: attemptRes.retryAfterHeader,
      };
    }

    // Fallback 1: If optional parameters (mime_type / aspect_ratio) were rejected (400/422),
    // retry with safe default response_format without losing the image or prompt.
    const isPromptRejection = looksLikePromptRejection(
      attemptRes.status,
      attemptRes.errorStatus,
      attemptRes.rawText
    );
    if (
      !isPromptRejection &&
      (looksLikeParamRejection(attemptRes.status, attemptRes.errorStatus, attemptRes.rawText) ||
        attemptRes.status === 400 ||
        attemptRes.status === 422)
    ) {
      options?.onProgress?.("Still working on your image…");
      const safeFormat: ResponseFormatVariant = isEdit ? "minimal" : "aspect_only";
      const paramRetry = await invokeSingleAttempt(model, input, safeFormat, "safe_params");
      if (paramRetry.ok) return paramRetry.result;
      lastStatus = paramRetry.status;
      lastErrorStatus = paramRetry.errorStatus;
      lastRawText = paramRetry.rawText;

      if (safeFormat !== "minimal") {
        const minRetry = await invokeSingleAttempt(model, input, "minimal", "minimal_params");
        if (minRetry.ok) return minRetry.result;
        lastStatus = minRetry.status;
        lastErrorStatus = minRetry.errorStatus;
        lastRawText = minRetry.rawText;
      }
      attemptRes = paramRetry;
    }

    // Fallback 2: If prompt was rejected for length/complexity, retry once with safely simplified concise prompt.
    if (looksLikePromptRejection(attemptRes.status, attemptRes.errorStatus, attemptRes.rawText)) {
      const simplifiedText = buildSimplifiedEditPrompt(parts, isEdit);
      const rawInputText = input
        .filter((p) => p.type === "text" && typeof p.text === "string")
        .map((p) => String(p.text))
        .join(" ")
        .trim();
      if (simplifiedText && simplifiedText !== rawInputText) {
        options?.onProgress?.("Still working on your image…");
        const simplifiedInput = toInteractionInput(parts, simplifiedText);
        const promptRetry = await invokeSingleAttempt(
          model,
          simplifiedInput,
          isEdit ? "minimal" : "aspect_only",
          "simplified_prompt"
        );
        if (promptRetry.ok) return promptRetry.result;
        lastStatus = promptRetry.status;
        lastErrorStatus = promptRetry.errorStatus;
        lastRawText = promptRetry.rawText;
      }
    }

    // Fallback 3: On the primary model (i === 0), do one quick bounded backoff retry on non-429 transient failures
    // (network, timeout, 5xx, empty/no-image, malformed JSON) before rotating to alternate models.
    if (
      i === 0 &&
      attemptRes.transient &&
      attemptRes.status !== 429 &&
      !attemptRes.quotaError
    ) {
      options?.onProgress?.(isEdit ? "Still working on your edit…" : "Still working on your image…");
      const canRetrySameModel = await waitWithBudget(0);
      if (canRetrySameModel) {
        const transientRetry = await invokeSingleAttempt(
          model,
          input,
          isEdit ? "minimal" : "full",
          "transient_retry"
        );
        if (transientRetry.ok) return transientRetry.result;
        lastStatus = transientRetry.status;
        lastErrorStatus = transientRetry.errorStatus;
        lastRawText = transientRetry.rawText;
        lastRetryAfterHeader = transientRetry.retryAfterHeader;
        if (transientRetry.quotaError) {
          quotaFailure = {
            status: transientRetry.status,
            errorStatus: transientRetry.errorStatus,
            rawText: transientRetry.rawText,
            retryAfterHeader: transientRetry.retryAfterHeader,
          };
        }
      }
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
      attempts: totalAttempts,
    };
  }

  return {
    ok: false,
    status: lastStatus,
    errorStatus: lastErrorStatus,
    rawText: lastRawText,
    retryAfterHeader: lastRetryAfterHeader,
    quotaHit: false,
    attempts: totalAttempts,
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
    randomFn?: () => number;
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

  // Never allow text-to-image fallback when editing a user-uploaded photo.
  if (options?.isEdit) {
    return {
      ok: false,
      status: 503,
      errorStatus: "GEMINI_REQUIRED_FOR_IMAGE_EDIT",
      rawText: "Image editing requires the primary multimodal image model.",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  const enrichedPrompt = buildEnrichedImagePrompt(rawClean, {
    aspectRatio,
    isEdit: false,
    forFallbackProvider: true,
  }).slice(0, MAX_FALLBACK_PROMPT_CHARS);

  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? FALLBACK_IMAGE_TIMEOUT_MS;
  const backoffMs = options?.backoffMs ?? 200;
  const sleepFn = options?.sleepFn ?? DEFAULT_SLEEP;
  const randomFn = options?.randomFn ?? Math.random;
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
      const waitMs = computeExponentialBackoffMs(attempt - 1, backoffMs, randomFn);
      if (waitMs > 0) {
        await sleepFn(waitMs);
      }
    }

    let seed = options?.seedGenerator
      ? options.seedGenerator(attempt)
      : Math.floor(Math.random() * 1_000_000_000);
    while (seenSeeds.has(seed)) {
      seed = (seed + 7919) % 1_000_000_000;
    }
    seenSeeds.add(seed);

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
    totalBudgetMs?: number;
    fallbackTimeoutMs?: number;
    backoffMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
    randomFn?: () => number;
    onProgress?: (statusText: string) => void;
    seedGenerator?: (attempt: number) => number;
    isEdit?: boolean;
  },
): Promise<GeminiImageOutcome> {
  const fetchFn = options?.fetchFn ?? fetch;
  const trimmedKey = (apiKey || "").trim();
  const isEdit = options?.isEdit ?? hasInlineImagePart(parts);

  let geminiFailure: GeminiImageFailure | null = null;
  if (trimmedKey) {
    const geminiResult = await generateGeminiImage(trimmedKey, parts, aspectRatio, fetchFn, {
      timeoutMs: options?.geminiTimeoutMs ?? GEMINI_IMAGE_TIMEOUT_MS,
      totalBudgetMs: options?.totalBudgetMs ?? GEMINI_IMAGE_TOTAL_BUDGET_MS,
      backoffMs: options?.backoffMs,
      sleepFn: options?.sleepFn,
      randomFn: options?.randomFn,
      onProgress: options?.onProgress,
      isEdit,
    });
    if (geminiResult.ok) {
      return geminiResult;
    }
    geminiFailure = geminiResult;
    if (!isEdit) {
      console.warn("[omni/image] Gemini image failed; trying fallback provider", {
        status: geminiResult.status,
        errorStatus: geminiResult.errorStatus,
        attempts: geminiResult.attempts,
      });
    }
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

  // Pollinations is a text-to-image provider: it cannot edit or preserve the
  // uploaded source image. Never return a newly generated image as an edit.
  if (isEdit) {
    return geminiFailure || {
      ok: false,
      status: 503,
      errorStatus: "GEMINI_REQUIRED_FOR_IMAGE_EDIT",
      rawText: "Image editing requires the primary multimodal image model.",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  const fallbackResult = await generateFallbackImage(cleanPrompt, aspectRatio, {
    fetchFn,
    timeoutMs: options?.fallbackTimeoutMs ?? FALLBACK_IMAGE_TIMEOUT_MS,
    backoffMs: options?.backoffMs,
    sleepFn: options?.sleepFn,
    randomFn: options?.randomFn,
    onProgress: options?.onProgress,
    seedGenerator: options?.seedGenerator,
    isEdit: false,
  });

  if (fallbackResult.ok) {
    return fallbackResult;
  }

  console.warn("[omni/image] All image providers failed", {
    status: fallbackResult.status,
    errorStatus: fallbackResult.errorStatus,
  });

  return geminiFailure || fallbackResult;
}
