import { buildEnrichedImagePrompt } from "../../../src/utils/imagePromptEnricher.ts";
import { computeWatermarkFreeRequestHeight } from "../../../src/utils/freePosterCatalog.ts";
import { POSTER_BACKGROUND_MARKER } from "../../../src/utils/posterTextOverlay.ts";
import {
  clearGeminiSlotCooldown,
  INTERNAL_SKIP_KEY_ROTATION_HEADER,
  isGeminiBillingOrPermissionError,
  isGeminiQuotaError,
  orderGeminiKeySlots,
  recordGeminiSlotCooldown,
  type GeminiKeySlot,
} from "./geminiKeyRotation.ts";
import { FREE_IMAGE_MODELS, IMAGE_MODELS } from "./modelConfig.ts";
import { GEMINI_INTERACTIONS_ENDPOINT, POLLINATIONS_IMAGE_BASE_URL } from "../../../src/utils/modelConfig.ts";

// Ordered strictly using documented Gemini Interactions image generation & editing models.
// Note: "gemini-3.1-flash-lite-image" is the default general generation/editing model;
// "gemini-nano-banana-3" and "gemini-3-pro-image" serve as supported high-quality fallbacks.
export const PUBLIC_IMAGE_MODELS = IMAGE_MODELS;

export const IMAGE_FALLBACK_PROVIDER = "pollinations" as const;
export const IMAGE_FALLBACK_MODELS = FREE_IMAGE_MODELS;

export const WORKERS_AI_T2I_MODELS = [
  "@cf/black-forest-labs/flux-2-klein-4b",
  "@cf/black-forest-labs/flux-1-schnell",
] as const;

export const WORKERS_AI_IMAGE_EDIT_MODELS = [
  "@cf/black-forest-labs/flux-2-klein-4b",
  "@cf/black-forest-labs/flux-2-dev",
  "@cf/runwayml/stable-diffusion-v1-5-img2img",
] as const;

export const IMAGE_EDIT_FALLBACK_MODELS = [
  ...WORKERS_AI_IMAGE_EDIT_MODELS,
  "aihorde-img2img",
] as const;

export function buildImageHealthReport(options: {
  hasGeminiKey: boolean;
  hasWorkersAi: boolean;
  geminiKeySlotsConfigured?: number;
}) {
  const slotCount =
    typeof options.geminiKeySlotsConfigured === "number"
      ? options.geminiKeySlotsConfigured
      : options.hasGeminiKey
      ? 1
      : 0;
  return {
    primaryImageModel: PUBLIC_IMAGE_MODELS[0],
    primaryImageModelConfigured: options.hasGeminiKey,
    imageKeySlotsConfigured: slotCount,
    imageKeyRotation:
      slotCount > 1 ? "configured" : options.hasGeminiKey ? "single-key" : "not-configured",
    imageGeneration: options.hasGeminiKey ? "gemini-primary" : "workers-ai-fallback",
    imageEditing:
      options.hasGeminiKey && options.hasWorkersAi
        ? "gemini + workers-ai + img2img-fallback"
        : options.hasWorkersAi
        ? "workers-ai + img2img-fallback"
        : options.hasGeminiKey
        ? "gemini + img2img-fallback"
        : "img2img-fallback",
    imageFallback: "configured",
    posterFallback: "none",
    imageFallbackProvider: IMAGE_FALLBACK_PROVIDER,
    imageFallbackModels: IMAGE_FALLBACK_MODELS,
    imageTextFallbackModels: WORKERS_AI_T2I_MODELS,
    imageEditFallbackModels: IMAGE_EDIT_FALLBACK_MODELS,
    imageModels: PUBLIC_IMAGE_MODELS,
    imageCostTier: {
      primary: {
        provider: "gemini",
        model: PUBLIC_IMAGE_MODELS[0],
        family: "Nano Banana",
        tier: "paid",
        configured: options.hasGeminiKey,
        note: "No free-tier image quota (limit: 0 on Free Tier); requires billing-enabled GEMINI_API_KEY (~$0.0336 per 1K image at $30/1M image output tokens).",
      },
      textToImageFallbacks: [
        {
          provider: IMAGE_FALLBACK_PROVIDER,
          models: IMAGE_FALLBACK_MODELS,
          tier: "free",
          configured: true,
        },
        {
          provider: "workers-ai",
          models: WORKERS_AI_T2I_MODELS,
          tier: "free-tier (Cloudflare Workers AI)",
          configured: options.hasWorkersAi,
        },
      ],
      imageEditFallbacks: [
        {
          provider: "workers-ai",
          models: WORKERS_AI_IMAGE_EDIT_MODELS,
          tier: "free-tier (Cloudflare Workers AI)",
          configured: options.hasWorkersAi,
        },
        {
          provider: "aihorde",
          models: ["aihorde-img2img"],
          tier: "free-community-queue",
          configured: true,
        },
      ],
    },
  };
}

// Photo uploads + multimodal image editing routinely take 8-22s on Gemini.
// A 5s timeout caused premature failures before the model could finish editing.
export const GEMINI_IMAGE_TIMEOUT_MS = 13_000;
export const GEMINI_IMAGE_TOTAL_BUDGET_MS = 26_000;
export const FALLBACK_IMAGE_TIMEOUT_MS = 12_000;
export const WORKERS_AI_IMAGE_TIMEOUT_MS = 18_000;
export const AIHORDE_IMAGE_TIMEOUT_MS = 38_000;
const MIN_FALLBACK_IMAGE_BYTES = 32;
const MAX_FALLBACK_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_FALLBACK_PROMPT_CHARS = 780;
const MAX_SIMPLIFIED_PROMPT_CHARS = 380;

export interface WorkersAIBindingLike {
  run(model: string, input: unknown): Promise<unknown>;
}

export interface GeminiImageResult {
  ok: true;
  dataUrl: string;
  mimeType: string;
  model: string;
  fallbackUsed?: boolean;
  provider?: "gemini" | "pollinations" | "pollinations-flux" | "workers-ai" | "aihorde";
  keySlot?: number;
  keySlotsTried?: number[];
  width?: number;
  height?: number;
  seed?: number;
  attempts?: number;
}
export interface GeminiImageFailure {
  ok: false;
  status: number;
  model?: string;
  errorStatus: string;
  rawText: string;
  retryAfterHeader: string | null;
  quotaHit: boolean;
  freeTierZeroQuota?: boolean;
  posterFallbackDisabled?: boolean;
  keySlotsTried?: number[];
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

export function getWorkersAiDimensions(aspectRatio: string, maxSide = 768): { width: number; height: number } {
  const target = getImageDimensionsForAspectRatio(aspectRatio);
  const scale = maxSide / Math.max(target.width, target.height);
  const snap64 = (n: number) => Math.max(512, Math.min(1024, Math.round((n * scale) / 64) * 64));
  return {
    width: snap64(target.width),
    height: snap64(target.height),
  };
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

function extractFirstInlineImageFromParts(parts: unknown[]): { mimeType: string; data: string } | null {
  for (const value of parts) {
    if (!value || typeof value !== "object") continue;
    const part = value as Record<string, unknown>;
    const inline = part.inlineData as { mimeType?: string; data?: string } | undefined;
    if (inline && typeof inline.data === "string" && inline.data.trim()) {
      return {
        mimeType: (inline.mimeType || "image/jpeg").trim().toLowerCase(),
        data: inline.data.replace(/\s+/g, ""),
      };
    }
  }
  return null;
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
  return Boolean(extractFirstInlineImageFromParts(parts));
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

function base64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, "");
  if (typeof atob === "function") {
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(cleaned, "base64"));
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

export function isFreeTierZeroQuota429(status: number, errorStatus: string, rawText: string): boolean {
  if (status !== 429) return false;
  const combined = `${errorStatus} ${rawText}`;
  return /limit:\s*0\b|on\s+free\s+tier|upgrade\s+your\s+tier/i.test(combined);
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
  if (errorStatus === "FREE_TIER_ZERO_QUOTA") return "free_tier_zero_quota";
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
  keySlot?: number;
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
    ...(typeof details.keySlot === "number" ? { keySlot: details.keySlot } : {}),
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

function normalizeImageKeySlots(
  apiKey: string | null | undefined,
  keySlots?: GeminiKeySlot[],
): GeminiKeySlot[] {
  const result: GeminiKeySlot[] = [];
  const seen = new Set<string>();
  const add = (slot: GeminiKeySlot) => {
    const trimmed = (slot.key || "").trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    result.push({ slot: slot.slot, name: slot.name, key: trimmed });
  };
  if (Array.isArray(keySlots)) {
    for (const s of keySlots) add(s);
  }
  if (result.length === 0) {
    const trimmed = (apiKey || "").trim();
    if (trimmed) {
      add({ slot: 1, name: "GEMINI_API_KEY", key: trimmed });
    }
  }
  return result;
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
    keySlots?: GeminiKeySlot[];
    models?: readonly string[];
    endpoint?: string;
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

  const effectiveSlots = normalizeImageKeySlots(apiKey, options?.keySlots);
  if (effectiveSlots.length === 0) {
    return {
      ok: false,
      status: 503,
      errorStatus: "GEMINI_API_KEY_MISSING",
      rawText: "No Gemini API key configured.",
      retryAfterHeader: null,
      quotaHit: false,
      keySlotsTried: [],
      attempts: 0,
    };
  }

  const orderedSlots = orderGeminiKeySlots(effectiveSlots);
  const timeoutMs = options?.timeoutMs ?? GEMINI_IMAGE_TIMEOUT_MS;
  const totalBudgetMs = options?.totalBudgetMs ?? GEMINI_IMAGE_TOTAL_BUDGET_MS;
  const backoffMs = options?.backoffMs ?? 280;
  const sleepFn = options?.sleepFn ?? DEFAULT_SLEEP;
  const randomFn = options?.randomFn ?? Math.random;
  const startedAt = Date.now();
  const modelsToTry = options?.models && options.models.length > 0 ? options.models : PUBLIC_IMAGE_MODELS;
  let lastModel = modelsToTry[0] || PUBLIC_IMAGE_MODELS[0];
  const keySlotsTried = new Set<number>();
  // Slots that failed with billing/auth/invalid-key or zero free-tier quota
  // for this request are skipped on subsequent models.
  const deadSlotsForRequest = new Set<number>();

  let totalAttempts = 0;
  let lastStatus = 0;
  let lastErrorStatus = "NO_IMAGE_OUTPUT";
  let lastRawText = "";
  let lastRetryAfterHeader: string | null = null;
  let quotaFailure: {
    status: number;
    errorStatus: string;
    rawText: string;
    retryAfterHeader: string | null;
    freeTierZeroQuota: boolean;
  } | null = null;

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
    slot: GeminiKeySlot,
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
        keyOrBillingError: boolean;
        freeTierZeroQuota: boolean;
        transient: boolean;
      }
  > => {
    totalAttempts += 1;
    keySlotsTried.add(slot.slot);
    const attemptStart = Date.now();
    const remaining = totalBudgetMs - (attemptStart - startedAt);
    const effectiveTimeoutMs = Math.max(500, Math.min(timeoutMs, remaining));
    let timeout: ReturnType<typeof setTimeout> | undefined;

    try {
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), effectiveTimeoutMs);
      const response = await fetchFn(options?.endpoint || GEMINI_INTERACTIONS_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": slot.key,
          "Api-Revision": "2026-05-20",
          [INTERNAL_SKIP_KEY_ROTATION_HEADER]: "explicit",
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
          const parsed = JSON.parse(rawText) as { error?: { status?: string; message?: string; code?: string } };
          parsedErrorStatus =
            parsed.error?.status || parsed.error?.code || parsed.error?.message || `HTTP_${response.status}`;
        } catch {
          parsedErrorStatus = `HTTP_${response.status}`;
        }
        const freeTierZero = isFreeTierZeroQuota429(response.status, parsedErrorStatus, rawText);
        const keyOrBillingError = isGeminiBillingOrPermissionError(response.status, `${parsedErrorStatus} ${rawText}`);
        const quotaError =
          isGeminiQuotaError(response.status, `${parsedErrorStatus} ${rawText}`) ||
          /resource_exhausted|rate.?limit|quota|too many requests|limit exceeded/i.test(
            `${parsedErrorStatus} ${rawText}`
          );
        logImageDiagnostic({
          stage: "gemini_interactions",
          attempt: totalAttempts,
          model,
          keySlot: slot.slot,
          statusClass: classifyHttpStatus(
            response.status,
            freeTierZero ? "FREE_TIER_ZERO_QUOTA" : parsedErrorStatus
          ),
          errorStatus: freeTierZero ? "FREE_TIER_ZERO_QUOTA" : parsedErrorStatus.slice(0, 120),
          durationMs,
          isEdit,
          fallbackStep,
        });
        return {
          ok: false,
          status: response.status,
          errorStatus: freeTierZero ? "FREE_TIER_ZERO_QUOTA" : parsedErrorStatus,
          rawText,
          retryAfterHeader,
          quotaError,
          keyOrBillingError,
          freeTierZeroQuota: freeTierZero,
          transient: !freeTierZero && !keyOrBillingError && (isTransientHttpStatus(response.status) || quotaError),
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
          keySlot: slot.slot,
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
          keyOrBillingError: false,
          freeTierZeroQuota: false,
          transient: true,
        };
      }

      const image = getImageFromInteraction(parsed);
      if (image) {
        clearGeminiSlotCooldown(slot.slot);
        const mimeType = image.mimeType.startsWith("image/") ? image.mimeType : "image/png";
        logImageDiagnostic({
          stage: "gemini_interactions",
          attempt: totalAttempts,
          model,
          keySlot: slot.slot,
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
            keySlot: slot.slot,
            keySlotsTried: Array.from(keySlotsTried),
            attempts: totalAttempts,
          },
        };
      }

      logImageDiagnostic({
        stage: "gemini_interactions",
        attempt: totalAttempts,
        model,
        keySlot: slot.slot,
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
        keyOrBillingError: false,
        freeTierZeroQuota: false,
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
        keySlot: slot.slot,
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
        keyOrBillingError: false,
        freeTierZeroQuota: false,
        transient: true,
      };
    }
  };

  for (let i = 0; i < modelsToTry.length; i++) {
    if (totalBudgetMs - (Date.now() - startedAt) <= 500) break;

    const liveSlots = orderedSlots.filter((s) => !deadSlotsForRequest.has(s.slot));
    if (liveSlots.length === 0) break;

    const model = modelsToTry[i];
    lastModel = model;
    if (i > 0) {
      options?.onProgress?.(
        isEdit
          ? "Still editing your image… trying another model…"
          : "Creating image… trying another model…"
      );
      const canContinue = await waitWithBudget(i - 1);
      if (!canContinue) break;
    }

    let shouldStopAllModels = false;
    for (let sIdx = 0; sIdx < liveSlots.length; sIdx++) {
      if (totalBudgetMs - (Date.now() - startedAt) <= 500) break;
      const slot = liveSlots[sIdx];
      let attemptRes = await invokeSingleAttempt(slot, model, input, "full");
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
          freeTierZeroQuota: attemptRes.freeTierZeroQuota,
        };
      }

      // Rotate across remaining key slots on quota (429), billing, or 403/401/invalid-key errors.
      if (attemptRes.freeTierZeroQuota || attemptRes.keyOrBillingError) {
        deadSlotsForRequest.add(slot.slot);
        recordGeminiSlotCooldown(
          slot.slot,
          attemptRes.status,
          attemptRes.rawText || attemptRes.errorStatus,
          attemptRes.retryAfterHeader
        );
        if (sIdx < liveSlots.length - 1) {
          console.warn(
            `[omni/image] slot ${slot.slot} returned ${attemptRes.status}; rotating to slot ${liveSlots[sIdx + 1].slot}`
          );
          continue;
        }
        if (liveSlots.every((s) => deadSlotsForRequest.has(s.slot))) {
          shouldStopAllModels = true;
        }
        break;
      }

      if (attemptRes.quotaError) {
        if (orderedSlots.length > 1) {
          recordGeminiSlotCooldown(
            slot.slot,
            attemptRes.status,
            attemptRes.rawText || attemptRes.errorStatus,
            attemptRes.retryAfterHeader
          );
          if (sIdx < liveSlots.length - 1) {
            console.warn(
              `[omni/image] slot ${slot.slot} hit quota (${attemptRes.status}); rotating to slot ${liveSlots[sIdx + 1].slot}`
            );
            continue;
          }
        }
        break;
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
        const paramRetry = await invokeSingleAttempt(slot, model, input, safeFormat, "safe_params");
        if (paramRetry.ok) return paramRetry.result;
        lastStatus = paramRetry.status;
        lastErrorStatus = paramRetry.errorStatus;
        lastRawText = paramRetry.rawText;

        if (safeFormat !== "minimal") {
          const minRetry = await invokeSingleAttempt(slot, model, input, "minimal", "minimal_params");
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
            slot,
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
        sIdx === 0 &&
        liveSlots.length === 1 &&
        attemptRes.transient &&
        attemptRes.status !== 429 &&
        !attemptRes.quotaError
      ) {
        options?.onProgress?.(isEdit ? "Still working on your edit…" : "Still working on your image…");
        const canRetrySameModel = await waitWithBudget(0);
        if (canRetrySameModel) {
          const transientRetry = await invokeSingleAttempt(
            slot,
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
              freeTierZeroQuota: transientRetry.freeTierZeroQuota,
            };
            if (transientRetry.freeTierZeroQuota) {
              deadSlotsForRequest.add(slot.slot);
              continue;
            }
          }
        }
      }

      // Rotate across remaining key slots on transient provider errors (5xx/timeout/network) too
      // before switching to the next model or deterministic fallback.
      if (attemptRes.transient && sIdx < liveSlots.length - 1) {
        console.warn(
          `[omni/image] slot ${slot.slot} returned ${attemptRes.status} (${attemptRes.errorStatus}); rotating to slot ${liveSlots[sIdx + 1].slot}`
        );
        continue;
      }

      // Non-quota/non-auth failure on the last slot: try next model.
      break;
    }

    if (shouldStopAllModels) {
      break;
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
      freeTierZeroQuota: quotaFailure.freeTierZeroQuota,
      keySlotsTried: Array.from(keySlotsTried),
      attempts: totalAttempts,
      model: lastModel,
    };
  }

  return {
    ok: false,
    status: lastStatus,
    errorStatus: lastErrorStatus,
    rawText: lastRawText,
    retryAfterHeader: lastRetryAfterHeader,
    quotaHit: false,
    freeTierZeroQuota: false,
    keySlotsTried: Array.from(keySlotsTried),
    attempts: totalAttempts,
    model: lastModel,
  };
}

/**
 * Uses free-tier Gemini Vision (text output only) as a quick best-effort helper
 * to convert a raw edit instruction + source photo into a concise scene prompt
 * for diffusion img2img fallbacks so subject details stay faithful.
 */
async function buildVisionGuidedDiffusionPrompt(
  apiKey: string,
  sourceImage: { mimeType: string; data: string },
  userPrompt: string,
  fetchFn: typeof fetch
): Promise<string> {
  const cleanUser = (userPrompt || "").replace(/\s+/g, " ").trim().slice(0, 320);
  if (!apiKey || !cleanUser) return cleanUser;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3_500);
  try {
    const resp = await fetchFn(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: sourceImage.mimeType,
                    data: sourceImage.data,
                  },
                },
                {
                  text:
                    "Write one concise comma-separated photographic diffusion prompt (max 45 words, no quotes or preamble) describing the subject from this image (preserve exact face, skin tone, hair, expression, pose, and outfit) with this edit applied: " +
                    cleanUser,
                },
              ],
            },
          ],
          generationConfig: {
            maxOutputTokens: 120,
            temperature: 0.2,
          },
        }),
      }
    );
    if (!resp.ok) return cleanUser;
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = (data.candidates?.[0]?.content?.parts || [])
      .map((p) => (typeof p.text === "string" ? p.text : ""))
      .join(" ")
      .replace(/["`]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return text && text.length >= 12 ? text.slice(0, 360) : cleanUser;
  } catch {
    return cleanUser;
  } finally {
    clearTimeout(timeout);
  }
}

async function normalizeWorkerOutputToImageResult(
  rawOutput: unknown,
  model: string,
  sourceBase64Clean: string,
  dimensions: { width: number; height: number }
): Promise<GeminiImageResult | null> {
  if (!rawOutput) return null;

  let bytes: Uint8Array | null = null;
  let declaredMime = "";

  if (typeof rawOutput === "object" && !(rawOutput instanceof Uint8Array) && !(rawOutput instanceof ArrayBuffer)) {
    const obj = rawOutput as {
      image?: unknown;
      output?: unknown;
      images?: unknown[];
      data?: Array<{ b64_json?: unknown; image?: unknown }>;
      result?: { image?: unknown; images?: unknown[] };
      getReader?: unknown;
      arrayBuffer?: () => Promise<ArrayBuffer>;
    };
    const candidateB64 =
      typeof obj.image === "string"
        ? obj.image
        : typeof obj.result?.image === "string"
        ? obj.result.image
        : typeof obj.output === "string"
        ? obj.output
        : typeof obj.images?.[0] === "string"
        ? obj.images[0]
        : typeof obj.result?.images?.[0] === "string"
        ? obj.result.images[0]
        : typeof obj.data?.[0]?.b64_json === "string"
        ? obj.data[0].b64_json
        : typeof obj.data?.[0]?.image === "string"
        ? obj.data[0].image
        : null;
    if (candidateB64) {
      const stripped = candidateB64.replace(/^data:image\/[^;]+;base64,/i, "").replace(/\s+/g, "");
      if (stripped && isValidBase64ImagePayload(stripped, "image/png")) {
        bytes = base64ToBytes(stripped);
      }
    } else if (typeof obj.getReader === "function") {
      const ab = await new Response(rawOutput as ReadableStream).arrayBuffer();
      bytes = new Uint8Array(ab);
    } else if (typeof obj.arrayBuffer === "function") {
      const ab = await obj.arrayBuffer();
      bytes = new Uint8Array(ab);
    }
  } else if (rawOutput instanceof Uint8Array) {
    bytes = rawOutput;
  } else if (rawOutput instanceof ArrayBuffer) {
    bytes = new Uint8Array(rawOutput);
  }

  if (!bytes || bytes.byteLength < MIN_FALLBACK_IMAGE_BYTES || bytes.byteLength > MAX_FALLBACK_IMAGE_BYTES) {
    return null;
  }

  const detectedMime = detectImageMimeFromBytes(bytes) || declaredMime;
  if (!detectedMime) return null;

  const base64 = bytesToBase64(bytes);
  if (sourceBase64Clean && base64 === sourceBase64Clean) {
    return null;
  }

  return {
    ok: true,
    dataUrl: `data:${detectedMime};base64,${base64}`,
    mimeType: detectedMime,
    model,
    fallbackUsed: true,
    provider: "workers-ai",
    width: dimensions.width,
    height: dimensions.height,
  };
}

async function runCloudflareModel(
  model: string,
  inputPayload: unknown,
  isMultipartForm: FormData | null,
  options: {
    ai?: WorkersAIBindingLike;
    cloudflareAccountId?: string;
    cloudflareApiToken?: string;
    fetchFn: typeof fetch;
    timeoutMs: number;
  }
): Promise<unknown> {
  if (options.ai) {
    if (isMultipartForm) {
      const formRequest = new Request("http://internal", {
        method: "POST",
        body: isMultipartForm,
      });
      const contentType = formRequest.headers.get("content-type") || "multipart/form-data";
      return Promise.race([options.ai.run(model, {
        multipart: {
          body: formRequest.body,
          contentType, }, }), new Promise((_, reject) => setTimeout(() => reject(new Error("WORKERS_AI_TIMEOUT")), options.timeoutMs))]); }
        
    return Promise.race([options.ai.run(model, inputPayload), new Promise((_, reject) => setTimeout(() => reject(new Error("WORKERS_AI_TIMEOUT")), options.timeoutMs))]);
  }

  if (options.cloudflareAccountId && options.cloudflareApiToken) {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      options.cloudflareAccountId
    )}/ai/run/${model}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
    try {
      const resp = await options.fetchFn(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.cloudflareApiToken}`,
          ...(isMultipartForm ? {} : { "Content-Type": "application/json" }),
        },
        signal: controller.signal,
        body: isMultipartForm ? isMultipartForm : JSON.stringify(inputPayload),
      });
      if (!resp.ok) {
        throw new Error(`CF_AI_HTTP_${resp.status}`);
      }
      const ct = (resp.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("application/json")) {
        return resp.json();
      }
      return new Uint8Array(await resp.arrayBuffer());
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error("WORKERS_AI_NOT_CONFIGURED");
}

export async function generateWorkersAiImageEdit(
  sourceImage: { mimeType: string; data: string },
  instructionPrompt: string,
  diffusionPromptOrFn: string | (() => Promise<string>),
  aspectRatio: string,
  options: {
    ai?: WorkersAIBindingLike;
    cloudflareAccountId?: string;
    cloudflareApiToken?: string;
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    editMode?: string;
    onProgress?: (statusText: string) => void;
  }
): Promise<GeminiImageOutcome> {
  const hasBinding = Boolean(options.ai);
  const hasRest = Boolean(options.cloudflareAccountId && options.cloudflareApiToken);
  if (!hasBinding && !hasRest) {
    return {
      ok: false,
      status: 503,
      errorStatus: "WORKERS_AI_NOT_CONFIGURED",
      rawText: "",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? WORKERS_AI_IMAGE_TIMEOUT_MS;
  const rawBytes = base64ToBytes(sourceImage.data);
  const fluxDims = getWorkersAiDimensions(aspectRatio, 768);
  const sdDims = getWorkersAiDimensions(aspectRatio, 512);
  const strength = options.editMode === "beautify" ? 0.35 : 0.38;
  const bgRemove = /background[^.]{0,40}(remove|hatao|hatana|transparent|delete)/i.test(instructionPrompt); const bgChange = /background/i.test(instructionPrompt) && !bgRemove; const preserve = bgRemove ? "Remove the background completely, keep the main subject exactly unchanged, clean white background, no text. " : bgChange ? "Change only the background as requested, keep the main subject, face, clothes, pose and position exactly unchanged, photorealistic, no text. " : "Edit this same image, keep the main subject exactly unchanged. "; const cleanEditPrompt = (preserve + instructionPrompt.replace(/\s+/g, " ").trim()).slice(0, 460);
  const ext = sourceImage.mimeType.includes("png")
    ? "png"
    : sourceImage.mimeType.includes("webp")
    ? "webp"
    : "jpg";

  let lastErrorStatus = "WORKERS_AI_EDIT_FAILED";
  let lastRawText = "";
  let attemptCount = 0;

  for (const model of WORKERS_AI_IMAGE_EDIT_MODELS) {
    attemptCount += 1;
    const t0 = Date.now();
    options.onProgress?.("Still working on your edit…");

    try {
      if (model.includes("flux-2-")) {
        const buildFluxForm = (includeOptionalDims: boolean): FormData => {
          const form = new FormData();
          form.append("prompt", cleanEditPrompt);
          const blobBytes = new Uint8Array(rawBytes.byteLength);
          blobBytes.set(rawBytes);
          form.append("input_image_0", new Blob([blobBytes], { type: sourceImage.mimeType }), `input.${ext}`);
          if (includeOptionalDims) {
            form.append("width", String(fluxDims.width));
            form.append("height", String(fluxDims.height));
            if (model.includes("flux-2-dev")) {
              form.append("steps", "18");
            }
          }
          return form;
        };

        let rawOut: unknown;
        try {
          rawOut = await runCloudflareModel(model, null, buildFluxForm(true), {
            ai: options.ai,
            cloudflareAccountId: options.cloudflareAccountId,
            cloudflareApiToken: options.cloudflareApiToken,
            fetchFn,
            timeoutMs,
          });
        } catch (fluxErr) {
          const msg = fluxErr instanceof Error ? fluxErr.message : String(fluxErr);
          if (/400|schema|width|height|steps|multipart|invalid/i.test(msg)) {
            rawOut = await runCloudflareModel(model, null, buildFluxForm(false), {
              ai: options.ai,
              cloudflareAccountId: options.cloudflareAccountId,
              cloudflareApiToken: options.cloudflareApiToken,
              fetchFn,
              timeoutMs,
            });
          } else {
            throw fluxErr;
          }
        }
        const normalized = await normalizeWorkerOutputToImageResult(
          rawOut,
          model,
          sourceImage.data,
          fluxDims
        );
        if (normalized) {
          logImageDiagnostic({
            stage: "workers_ai_edit",
            attempt: attemptCount,
            model,
            statusClass: "ok",
            durationMs: Date.now() - t0,
            isEdit: true,
          });
          normalized.attempts = attemptCount;
          return normalized;
        }
        lastErrorStatus = "WORKERS_AI_EMPTY_OUTPUT";
        logImageDiagnostic({
          stage: "workers_ai_edit",
          attempt: attemptCount,
          model,
          statusClass: "empty",
          errorStatus: lastErrorStatus,
          durationMs: Date.now() - t0,
          isEdit: true,
        });
      } else {
        // @cf/runwayml/stable-diffusion-v1-5-img2img
        const resolvedDiffusion =
          typeof diffusionPromptOrFn === "function"
            ? await diffusionPromptOrFn()
            : diffusionPromptOrFn;
        const scenePrompt = (resolvedDiffusion || cleanEditPrompt).slice(0, 420);
        let rawOut: unknown;
        try {
          rawOut = await runCloudflareModel(
            model,
            {
              prompt: scenePrompt,
              image_b64: sourceImage.data,
              width: sdDims.width,
              height: sdDims.height,
              strength,
              guidance: 7.5,
              num_steps: 20,
            },
            null,
            {
              ai: options.ai,
              cloudflareAccountId: options.cloudflareAccountId,
              cloudflareApiToken: options.cloudflareApiToken,
              fetchFn,
              timeoutMs,
            }
          );
        } catch (firstErr) {
          const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
          if (/400|schema|image|input/i.test(msg)) {
            rawOut = await runCloudflareModel(
              model,
              {
                prompt: scenePrompt,
                image: Array.from(rawBytes),
                width: sdDims.width,
                height: sdDims.height,
                strength,
                guidance: 7.5,
                num_steps: 20,
              },
              null,
              {
                ai: options.ai,
                cloudflareAccountId: options.cloudflareAccountId,
                cloudflareApiToken: options.cloudflareApiToken,
                fetchFn,
                timeoutMs,
              }
            );
          } else {
            throw firstErr;
          }
        }
        const normalized = await normalizeWorkerOutputToImageResult(
          rawOut,
          model,
          sourceImage.data,
          sdDims
        );
        if (normalized) {
          logImageDiagnostic({
            stage: "workers_ai_edit",
            attempt: attemptCount,
            model,
            statusClass: "ok",
            durationMs: Date.now() - t0,
            isEdit: true,
          });
          normalized.attempts = attemptCount;
          return normalized;
        }
        lastErrorStatus = "WORKERS_AI_EMPTY_OUTPUT";
        logImageDiagnostic({
          stage: "workers_ai_edit",
          attempt: attemptCount,
          model,
          statusClass: "empty",
          errorStatus: lastErrorStatus,
          durationMs: Date.now() - t0,
          isEdit: true,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastErrorStatus = "WORKERS_AI_ERROR";
      lastRawText = msg.slice(0, 240);
      logImageDiagnostic({
        stage: "workers_ai_edit",
        attempt: attemptCount,
        model,
        statusClass: "5xx",
        errorStatus: lastRawText.slice(0, 80) || lastErrorStatus,
        durationMs: Date.now() - t0,
        isEdit: true,
      });
    }
  }

  return {
    ok: false,
    status: 502,
    errorStatus: lastErrorStatus,
    rawText: lastRawText,
    retryAfterHeader: null,
    quotaHit: false,
    attempts: attemptCount,
  };
}

export async function generateWorkersAiTextToImage(
  prompt: string,
  aspectRatio: string,
  options: {
    ai?: WorkersAIBindingLike;
    cloudflareAccountId?: string;
    cloudflareApiToken?: string;
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    onProgress?: (statusText: string) => void;
  }
): Promise<GeminiImageOutcome> {
  const hasBinding = Boolean(options.ai);
  const hasRest = Boolean(options.cloudflareAccountId && options.cloudflareApiToken);
  if (!hasBinding && !hasRest) {
    return {
      ok: false,
      status: 503,
      errorStatus: "WORKERS_AI_NOT_CONFIGURED",
      rawText: "",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? WORKERS_AI_IMAGE_TIMEOUT_MS;
  const dims = getWorkersAiDimensions(aspectRatio, 768);
  const enriched = buildEnrichedImagePrompt(prompt, {
    aspectRatio,
    isEdit: false,
    forFallbackProvider: true,
  }).slice(0, MAX_FALLBACK_PROMPT_CHARS);

  for (const model of WORKERS_AI_T2I_MODELS) {
    const t0 = Date.now();
    options.onProgress?.("Trying Workers AI image model...");
    try {
      let rawOut: unknown;
      if (model.includes("flux-2-")) {
        const form = new FormData();
        form.append("prompt", enriched);
        form.append("width", String(dims.width));
        form.append("height", String(dims.height));
        rawOut = await runCloudflareModel(model, null, form, {
          ai: options.ai,
          cloudflareAccountId: options.cloudflareAccountId,
          cloudflareApiToken: options.cloudflareApiToken,
          fetchFn,
          timeoutMs,
        });
      } else {
        rawOut = await runCloudflareModel(
          model,
          { prompt: enriched, steps: 4 },
          null,
          {
            ai: options.ai,
            cloudflareAccountId: options.cloudflareAccountId,
            cloudflareApiToken: options.cloudflareApiToken,
            fetchFn,
            timeoutMs,
          }
        );
      }
      const normalized = await normalizeWorkerOutputToImageResult(rawOut, model, "", dims);
      if (normalized) {
        logImageDiagnostic({
          stage: "workers_ai_t2i",
          attempt: 1,
          model,
          statusClass: "ok",
          durationMs: Date.now() - t0,
          isEdit: false,
        });
        return normalized;
      }
    } catch (err) {
      logImageDiagnostic({
        stage: "workers_ai_t2i",
        attempt: 1,
        model,
        statusClass: "5xx",
        errorStatus: err instanceof Error ? err.message.slice(0, 80) : "WORKERS_AI_T2I_ERROR",
        durationMs: Date.now() - t0,
        isEdit: false,
      });
    }
  }

  return {
    ok: false,
    status: 502,
    errorStatus: "WORKERS_AI_T2I_FAILED",
    rawText: "",
    retryAfterHeader: null,
    quotaHit: false,
  };
}

function isAllowedHordeAssetUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith(".r2.cloudflarestorage.com") ||
      host.endsWith(".aihorde.net") ||
      host === "aihorde.net" ||
      host.endsWith(".stablehorde.net") ||
      host === "stablehorde.net"
    );
  } catch {
    return false;
  }
}

export async function runAiHordeImageEdit(
  sourceImage: { mimeType: string; data: string },
  diffusionPrompt: string,
  aspectRatio: string,
  options?: {
    fetchFn?: typeof fetch;
    sleepFn?: (ms: number) => Promise<void>;
    timeoutMs?: number;
    apiKey?: string;
    editMode?: string;
    onProgress?: (statusText: string) => void;
  }
): Promise<GeminiImageOutcome> {
  const fetchFn = options?.fetchFn ?? fetch;
  const sleepFn = options?.sleepFn ?? DEFAULT_SLEEP;
  const timeoutMs = options?.timeoutMs ?? AIHORDE_IMAGE_TIMEOUT_MS;
  const startedAt = Date.now();
  const dims = getWorkersAiDimensions(aspectRatio, 512);
  const strength = options?.editMode === "beautify" ? 0.38 : 0.54;
  const hordeApiKey = (options?.apiKey || "").trim() || "0000000000";
  const prompt = (diffusionPrompt || "").replace(/\s+/g, " ").trim().slice(0, 420);

  options?.onProgress?.("Still working on your edit…");

  let jobId = "";
  try {
    const submitController = new AbortController();
    const submitTimeout = setTimeout(() => submitController.abort(), Math.min(8_000, timeoutMs));
    const submitResp = await fetchFn("https://aihorde.net/api/v2/generate/async", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: hordeApiKey,
        "Client-Agent": "OmniStudio:1.0:https://omni-98f.pages.dev",
      },
      signal: submitController.signal,
      body: JSON.stringify({
        prompt,
        ...(sourceImage ? { source_image: sourceImage.data } : {}),
        ...(sourceImage ? { source_processing: "img2img" } : {}),
        params: {
          width: dims.width,
          height: dims.height,
          steps: 14,
          ...(sourceImage ? { denoising_strength: strength } : {}),
          cfg_scale: 7,
          n: 1,
        },
        models: [
          "Flux.1-Schnell fp8 (Compact)",
          "AlbedoBase XL (SDXL)",
          "Lyriel",
          "AbsoluteReality",
          "Dreamshaper",
          "stable_diffusion",
        ],
        r2: true,
      }),
    }).finally(() => clearTimeout(submitTimeout));

    if (!submitResp.ok) {
      const raw = (await submitResp.text().catch(() => "")).slice(0, 200);
      logImageDiagnostic({
        stage: "aihorde_img2img",
        attempt: 1,
        model: "aihorde-img2img",
        statusClass: classifyHttpStatus(submitResp.status, `HORDE_${submitResp.status}`),
        errorStatus: `HORDE_SUBMIT_${submitResp.status}`,
        durationMs: Date.now() - startedAt,
        isEdit: true,
      });
      return {
        ok: false,
        status: submitResp.status,
        errorStatus: `HORDE_SUBMIT_${submitResp.status}`,
        rawText: raw,
        retryAfterHeader: null,
        quotaHit: submitResp.status === 429,
      };
    }

    const submitJson = (await submitResp.json()) as { id?: string };
    jobId = typeof submitJson?.id === "string" ? submitJson.id.trim() : "";
    if (!jobId) {
      return {
        ok: false,
        status: 502,
        errorStatus: "HORDE_NO_JOB_ID",
        rawText: "",
        retryAfterHeader: null,
        quotaHit: false,
      };
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    logImageDiagnostic({
      stage: "aihorde_img2img",
      attempt: 1,
      model: "aihorde-img2img",
      statusClass: isAbort ? "timeout" : "network",
      errorStatus: isAbort ? "HORDE_SUBMIT_TIMEOUT" : "HORDE_NETWORK_ERROR",
      durationMs: Date.now() - startedAt,
      isEdit: true,
    });
    return {
      ok: false,
      status: isAbort ? 504 : 0,
      errorStatus: isAbort ? "HORDE_SUBMIT_TIMEOUT" : "HORDE_NETWORK_ERROR",
      rawText: err instanceof Error ? err.message : String(err),
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  let done = false;
  for (let poll = 0; poll < 18; poll++) {
    const remaining = timeoutMs - (Date.now() - startedAt);
    if (remaining <= 1_500) break;
    await sleepFn(Math.min(2_000, Math.max(250, remaining - 1_200)));

    try {
      const checkResp = await fetchFn(
        `https://aihorde.net/api/v2/generate/check/${encodeURIComponent(jobId)}`,
        {
          headers: { "Client-Agent": "OmniStudio:1.0:https://omni-98f.pages.dev" },
        }
      );
      if (!checkResp.ok) continue;
      const checkJson = (await checkResp.json()) as {
        done?: boolean;
        faulted?: boolean;
        is_possible?: boolean;
        wait_time?: number;
        queue_position?: number;
        processing?: number;
      };
      if (checkJson.faulted || checkJson.is_possible === false) {
        logImageDiagnostic({
          stage: "aihorde_img2img",
          attempt: poll + 1,
          model: "aihorde-img2img",
          statusClass: "5xx",
          errorStatus: "HORDE_JOB_FAULTED",
          durationMs: Date.now() - startedAt,
          isEdit: true,
        });
        return {
          ok: false,
          status: 502,
          errorStatus: "HORDE_JOB_FAULTED",
          rawText: "",
          retryAfterHeader: null,
          quotaHit: false,
        };
      }
      if (checkJson.done) {
        done = true;
        break;
      }
      if (
        poll >= 1 &&
        (checkJson.processing || 0) === 0 &&
        (checkJson.wait_time || 0) > 120 &&
        (checkJson.queue_position || 0) > 40
      ) {
        logImageDiagnostic({
          stage: "aihorde_img2img",
          attempt: poll + 1,
          model: "aihorde-img2img",
          statusClass: "rate_limited",
          errorStatus: "HORDE_QUEUE_BACKED_UP",
          durationMs: Date.now() - startedAt,
          isEdit: true,
        });
        return {
          ok: false,
          status: 503,
          errorStatus: "HORDE_QUEUE_BACKED_UP",
          rawText: "",
          retryAfterHeader: null,
          quotaHit: false,
        };
      }
    } catch {
      // Transient poll error; keep polling within budget.
    }
  }

  if (!done) {
    logImageDiagnostic({
      stage: "aihorde_img2img",
      attempt: 1,
      model: "aihorde-img2img",
      statusClass: "timeout",
      errorStatus: "HORDE_POLL_TIMEOUT",
      durationMs: Date.now() - startedAt,
      isEdit: true,
    });
    return {
      ok: false,
      status: 504,
      errorStatus: "HORDE_POLL_TIMEOUT",
      rawText: "",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  try {
    const statusResp = await fetchFn(
      `https://aihorde.net/api/v2/generate/status/${encodeURIComponent(jobId)}`,
      {
        headers: { "Client-Agent": "OmniStudio:1.0:https://omni-98f.pages.dev" },
      }
    );
    if (!statusResp.ok) {
      return {
        ok: false,
        status: statusResp.status,
        errorStatus: `HORDE_STATUS_${statusResp.status}`,
        rawText: "",
        retryAfterHeader: null,
        quotaHit: false,
      };
    }
    const statusJson = (await statusResp.json()) as {
      generations?: Array<{ img?: string; model?: string }>;
    };
    const gen = statusJson.generations?.[0];
    const imgRef = typeof gen?.img === "string" ? gen.img.trim() : "";
    const genModel = typeof gen?.model === "string" && gen.model ? gen.model : "aihorde-img2img";
    if (!imgRef) {
      return {
        ok: false,
        status: 502,
        errorStatus: "HORDE_EMPTY_IMAGE",
        rawText: "",
        retryAfterHeader: null,
        quotaHit: false,
      };
    }

    let bytes: Uint8Array;
    if (imgRef.startsWith("https://")) {
      if (!isAllowedHordeAssetUrl(imgRef)) {
        return {
          ok: false,
          status: 502,
          errorStatus: "HORDE_DISALLOWED_HOST",
          rawText: "",
          retryAfterHeader: null,
          quotaHit: false,
        };
      }
      const assetResp = await fetchFn(imgRef);
      if (!assetResp.ok) {
        return {
          ok: false,
          status: 502,
          errorStatus: `HORDE_ASSET_HTTP_${assetResp.status}`,
          rawText: "",
          retryAfterHeader: null,
          quotaHit: false,
        };
      }
      const contentType = assetResp.headers.get("content-type") || "";
      if (isDisallowedImageContentType(contentType)) {
        return {
          ok: false,
          status: 502,
          errorStatus: "HORDE_INVALID_CONTENT_TYPE",
          rawText: contentType,
          retryAfterHeader: null,
          quotaHit: false,
        };
      }
      bytes = new Uint8Array(await assetResp.arrayBuffer());
    } else if (/^[A-Za-z0-9+/=_-]+$/.test(imgRef)) {
      bytes = base64ToBytes(imgRef);
    } else {
      return {
        ok: false,
        status: 502,
        errorStatus: "HORDE_UNEXPECTED_IMAGE_REF",
        rawText: "",
        retryAfterHeader: null,
        quotaHit: false,
      };
    }

    if (bytes.byteLength < MIN_FALLBACK_IMAGE_BYTES || bytes.byteLength > MAX_FALLBACK_IMAGE_BYTES) {
      return {
        ok: false,
        status: 502,
        errorStatus: "HORDE_INVALID_BYTE_LENGTH",
        rawText: `bytes=${bytes.byteLength}`,
        retryAfterHeader: null,
        quotaHit: false,
      };
    }

    const detectedMime = detectImageMimeFromBytes(bytes);
    if (!detectedMime) {
      return {
        ok: false,
        status: 502,
        errorStatus: "HORDE_INVALID_IMAGE_BYTES",
        rawText: "",
        retryAfterHeader: null,
        quotaHit: false,
      };
    }

    const base64 = bytesToBase64(bytes);
    if (base64 === sourceImage.data) {
      return {
        ok: false,
        status: 502,
        errorStatus: "HORDE_UNCHANGED_IMAGE",
        rawText: "",
        retryAfterHeader: null,
        quotaHit: false,
      };
    }

    logImageDiagnostic({
      stage: "aihorde_img2img",
      attempt: 1,
      model: genModel,
      statusClass: "ok",
      durationMs: Date.now() - startedAt,
      isEdit: true,
    });

    return {
      ok: true,
      dataUrl: `data:${detectedMime};base64,${base64}`,
      mimeType: detectedMime,
      model: genModel,
      fallbackUsed: true,
      provider: "aihorde",
      width: dims.width,
      height: dims.height,
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      errorStatus: "HORDE_FETCH_ERROR",
      rawText: err instanceof Error ? err.message : String(err),
      retryAfterHeader: null,
      quotaHit: false,
    };
  }
}

let pollinationsQueueTail: Promise<void> = Promise.resolve();

export function enqueuePollinationsTask<T>(task: () => Promise<T>): Promise<T> {
  const next = pollinationsQueueTail.then(task, task);
  pollinationsQueueTail = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function parseRetryAfterSeconds(
  retryAfterHeader: string | null | undefined,
  rawBody: string
): number {
  const headerVal = (retryAfterHeader || "").trim();
  if (headerVal) {
    if (/^\d+(?:\.\d+)?$/.test(headerVal)) {
      const sec = Math.ceil(Number(headerVal));
      if (Number.isFinite(sec) && sec > 0) return sec;
    } else {
      const parsedDate = Date.parse(headerVal);
      if (Number.isFinite(parsedDate)) {
        const deltaSec = Math.ceil((parsedDate - Date.now()) / 1000);
        if (deltaSec > 0) return deltaSec;
      }
    }
  }
  const body = rawBody || "";
  const textMatch = body.match(/retry[-_\s]*(?:after|in)?[:=\s]+["']?(\d+(?:\.\d+)?)s?/i);
  if (textMatch) {
    const sec = Math.ceil(Number(textMatch[1]));
    if (Number.isFinite(sec) && sec > 0) return sec;
  }
  return 0;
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
    width?: number;
    height?: number;
    seed?: number;
    models?: readonly string[];
    pollinationsEndpoint?: string;
    pollinationsApiKey?: string;
    skipEnrich?: boolean;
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
      rawText: "Image editing requires a true image-input edit model.",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  const enrichedPrompt = options?.skipEnrich
    ? rawClean.replace(/\s+/g, " ").trim().slice(0, MAX_FALLBACK_PROMPT_CHARS)
    : buildEnrichedImagePrompt(rawClean, {
        aspectRatio,
        isEdit: false,
        forFallbackProvider: true,
      }).slice(0, MAX_FALLBACK_PROMPT_CHARS);

  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? FALLBACK_IMAGE_TIMEOUT_MS;
  const backoffMs = options?.backoffMs ?? 200;
  const sleepFn = options?.sleepFn ?? DEFAULT_SLEEP;
  const randomFn = options?.randomFn ?? Math.random;
  const defaultDims = getImageDimensionsForAspectRatio(aspectRatio);
  const width =
    typeof options?.width === "number" && Number.isFinite(options.width) && options.width >= 512
      ? Math.min(2048, Math.round(options.width))
      : defaultDims.width;
  const height =
    typeof options?.height === "number" && Number.isFinite(options.height) && options.height >= 512
      ? Math.min(2048, Math.round(options.height))
      : defaultDims.height;
  const modelsToTry =
    options?.models && options.models.length > 0 && !options.models.every((m) => m === "sana") ? options.models : ["sana", "sana", "sana"]; // Sana-only free tier: 3 attempts, different seeds
  const pollinationsEndpoint = (options?.pollinationsEndpoint || POLLINATIONS_IMAGE_BASE_URL).replace(/\/+$/, "");

  let lastStatus = 0;
  let lastErrorStatus = "FALLBACK_IMAGE_FAILED";
  let lastRawText = "";
  let lastRetryAfterHeader: string | null = null;
  let waitedAfterRetry = false;
  const seenSeeds = new Set<number>();

  for (let attempt = 0; attempt < modelsToTry.length; attempt++) {
    const model = modelsToTry[attempt];
    if (attempt === 0) {
      options?.onProgress?.("Generating…");
    } else if (!waitedAfterRetry) {
      options?.onProgress?.("Generating… retrying...");
      const waitMs = computeExponentialBackoffMs(attempt - 1, backoffMs, randomFn);
      if (waitMs > 0) {
        await sleepFn(waitMs);
      }
    }
    waitedAfterRetry = false;

    let seed =
      attempt === 0 && typeof options?.seed === "number" && Number.isFinite(options.seed)
        ? Math.abs(Math.floor(options.seed))
        : options?.seedGenerator
        ? options.seedGenerator(attempt)
        : Math.floor(randomFn() * 1_000_000_000);
    while (seenSeeds.has(seed)) {
      seed = (seed + 7919) % 1_000_000_000;
    }
    seenSeeds.add(seed);

    const attemptPrompt =
      attempt === modelsToTry.length - 1
        ? enrichedPrompt.replace(/[:;|]+/g, " ").replace(/\s+/g, " ").trim()
        : enrichedPrompt;
    const encodedPrompt = encodeURIComponent(attemptPrompt || enrichedPrompt);
    const modelParam = model ? `&model=${model}` : "";
    const requestHeight = computeWatermarkFreeRequestHeight(height);
    const url = `${pollinationsEndpoint}/${encodedPrompt}?width=${width}&height=${requestHeight}&seed=${seed}${modelParam}&nologo=true`;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = await enqueuePollinationsTask(async () => {
        const controller = new AbortController();
        timeout = setTimeout(() => controller.abort(), timeoutMs);
        return fetchFn(url, {
          method: "GET",
          cache: "no-store",
          headers: {
            Accept: "image/jpeg, image/png, image/webp, image/*;q=0.8",
            "User-Agent": "OmniStudio/1.0",
            "Cache-Control": "no-store",
            Pragma: "no-cache",
            ...(options?.pollinationsApiKey ? { Authorization: `Bearer ${options.pollinationsApiKey}` } : {}),
          },
          signal: controller.signal,
        });
      });

      if (!response.ok) {
        if (timeout) clearTimeout(timeout);
        lastStatus = response.status;
        lastErrorStatus = `FALLBACK_HTTP_${response.status}`;
        lastRetryAfterHeader = response.headers.get("retry-after");
        lastRawText = (await response.text().catch(() => "")).slice(0, 300);
        const retrySec = parseRetryAfterSeconds(lastRetryAfterHeader, lastRawText);
        const isRetryableStatus =
          response.status === 402 ||
          response.status === 429 ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504;
        if (isRetryableStatus && retrySec > 0 && attempt < modelsToTry.length - 1) {
          const waitMs = Math.min(25_000, retrySec * 1000 + 250);
          options?.onProgress?.(`Generating… retrying in ${retrySec}s…`);
          await sleepFn(waitMs);
          waitedAfterRetry = true;
        }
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
        seed,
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
    retryAfterHeader: lastRetryAfterHeader,
    quotaHit: lastStatus === 402 || lastStatus === 429,
  };
}

/**
 * Generates a strictly text-free background image via free Pollinations Flux.
 * Used ONLY for background-only poster prompts (never raw user exact-text prompts).
 * Automatically retries once with a new seed on failure.
 */
export async function generatePollinationsFluxBackground(
  backgroundPrompt: string,
  aspectRatio = "4:5",
  options?: {
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    backoffMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
    randomFn?: () => number;
    onProgress?: (statusText: string) => void;
    width?: number;
    height?: number;
    seed?: number;
    models?: readonly string[];
    pollinationsEndpoint?: string;
    pollinationsApiKey?: string;
  },
): Promise<GeminiImageOutcome & { seed?: number }> {
  const cleanBg = (backgroundPrompt || "")
    .replace(/POSTER_BACKGROUND_ONLY_NO_TEXT/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const safePrompt = cleanBg
    ? `${cleanBg}, background only, absolutely no text anywhere, no corner text, no letters, no words, no numbers, no logos, no labels, no signage, no watermark`
    : "clean plain studio background, no text, no letters, no words, no numbers, no logos, no watermark";

  const seedsTried: number[] = [];
  const baseSeed =
    typeof options?.seed === "number" && Number.isFinite(options.seed)
      ? Math.abs(Math.floor(options.seed))
      : Math.floor((options?.randomFn ?? Math.random)() * 1_000_000_000);

  let usedSeed = baseSeed;
  const res = await generateFallbackImage(safePrompt, aspectRatio, {
    fetchFn: options?.fetchFn,
    timeoutMs: options?.timeoutMs ?? FALLBACK_IMAGE_TIMEOUT_MS,
    backoffMs: options?.backoffMs ?? 150,
    sleepFn: options?.sleepFn,
    randomFn: options?.randomFn,
    skipEnrich: true,
    onProgress: (msg) =>
      options?.onProgress?.(
        /retrying/i.test(msg)
          ? msg
          : "Generating…"
      ),
    width: options?.width,
    height: options?.height,
    models: options?.models && options.models.length > 0 ? options.models : ["flux"],
    pollinationsEndpoint: options?.pollinationsEndpoint,
    pollinationsApiKey: options?.pollinationsApiKey,
    seedGenerator: (attempt) => {
      const next = attempt === 0 ? baseSeed : (baseSeed + 7919) % 1_000_000_000;
      usedSeed = next;
      seedsTried.push(next);
      return next;
    },
  });

  if (res.ok) {
    return {
      ...res,
      provider: "pollinations-flux",
      model: "flux",
      seed: usedSeed,
    };
  }
  return res;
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
    editMode?: string;
    posterMode?: boolean;
    keySlots?: GeminiKeySlot[];
    ai?: WorkersAIBindingLike;
    cloudflareAccountId?: string;
    cloudflareApiToken?: string;
    aiHordeApiKey?: string;
    pollinationsApiKey?: string;
    pollinationsEndpoint?: string;
    pollinationsModels?: readonly string[];
    imageModels?: readonly string[];
    imageEndpoint?: string;
    enablePublicImg2ImgFallback?: boolean;
    width?: number;
    height?: number;
    seed?: number;
    preferFree?: boolean;
    allowFreeBackgroundFallback?: boolean;
  },
): Promise<GeminiImageOutcome> {
  const fetchFn = options?.fetchFn ?? fetch;
  const effectiveSlots = normalizeImageKeySlots(apiKey, options?.keySlots);
  const trimmedKey = effectiveSlots[0]?.key || "";
  const sourceImage = extractFirstInlineImageFromParts(parts);
  const isEdit = options?.isEdit ?? Boolean(sourceImage);
  const rawPartsText = parts
    .map((p) =>
      p && typeof p === "object" && "text" in p && typeof (p as { text?: unknown }).text === "string"
        ? (p as { text: string }).text
        : ""
    )
    .join(" ");
  const isPosterNoFallback =
    !isEdit &&
    (Boolean(options?.posterMode) || rawPartsText.includes(POSTER_BACKGROUND_MARKER));

  let preferFreeFailure: GeminiImageFailure | null = null;
  if (options?.preferFree && !isEdit && !isPosterNoFallback) {
    const cleanFreePrompt = extractPromptTextFromParts(parts);
    if (cleanFreePrompt) {
      if (options?.ai || (options?.cloudflareAccountId && options?.cloudflareApiToken)) { const workersFreeRes = await generateWorkersAiTextToImage(cleanFreePrompt, aspectRatio, { ai: options?.ai, cloudflareAccountId: options?.cloudflareAccountId, cloudflareApiToken: options?.cloudflareApiToken, fetchFn, onProgress: options?.onProgress }); if (workersFreeRes.ok) { return workersFreeRes; } } const freeRes = await generateFallbackImage(cleanFreePrompt, aspectRatio, {
        fetchFn,
        timeoutMs: options?.fallbackTimeoutMs ?? FALLBACK_IMAGE_TIMEOUT_MS,
        backoffMs: options?.backoffMs,
        sleepFn: options?.sleepFn,
        randomFn: options?.randomFn,
        onProgress: options?.onProgress,
        seedGenerator: options?.seedGenerator,
        isEdit: false,
        width: options?.width,
        height: options?.height,
        seed: options?.seed,
        models: options?.pollinationsModels,
        pollinationsEndpoint: options?.pollinationsEndpoint,
        pollinationsApiKey: options?.pollinationsApiKey,
      });
      if (freeRes.ok) {
        return freeRes;
      }
      preferFreeFailure = freeRes;
    }
  }

  let geminiFailure: GeminiImageFailure | null = null;
  if (effectiveSlots.length > 0) {
    const geminiResult = await generateGeminiImage(trimmedKey, parts, aspectRatio, fetchFn, {
      timeoutMs: options?.geminiTimeoutMs ?? GEMINI_IMAGE_TIMEOUT_MS,
      totalBudgetMs: options?.totalBudgetMs ?? GEMINI_IMAGE_TOTAL_BUDGET_MS,
      backoffMs: options?.backoffMs,
      sleepFn: options?.sleepFn,
      randomFn: options?.randomFn,
      onProgress: options?.onProgress,
      isEdit,
      keySlots: effectiveSlots,
      models: options?.imageModels,
      endpoint: options?.imageEndpoint,
    });
    if (geminiResult.ok) {
      return geminiResult;
    }
    geminiFailure = geminiResult;
    console.warn(
      isPosterNoFallback
        ? "[omni/image] Gemini image failed for poster (free fallbacks disabled)"
        : "[omni/image] Gemini image failed; trying fallback provider",
      {
        isEdit,
        posterMode: isPosterNoFallback,
        status: geminiResult.status,
        errorStatus: geminiResult.errorStatus,
        freeTierZeroQuota: Boolean(geminiResult.freeTierZeroQuota),
        keySlotsTried: geminiResult.keySlotsTried,
        attempts: geminiResult.attempts,
      }
    );
  }

  // HARD GUARANTEE: Posters / text-heavy designs MUST NEVER fall back to
  // Pollinations, Workers AI, Flux, or any free provider that renders garbled text.
  if (isPosterNoFallback) {
    return geminiFailure
      ? { ...geminiFailure, posterFallbackDisabled: true }
      : {
          ok: false,
          status: 503,
          errorStatus: "POSTER_GEMINI_UNAVAILABLE",
          rawText: "Gemini image generation is unavailable for poster background.",
          retryAfterHeader: null,
          quotaHit: false,
          posterFallbackDisabled: true,
          keySlotsTried: [],
        };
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

  // Real image-input edit fallbacks:
  // 1) Cloudflare Workers AI (flux-2-klein-4b -> flux-2-dev -> stable-diffusion-v1-5-img2img)
  // 2) AI Horde true img2img (source_image + source_processing: "img2img")
  // Never fall back to text-to-image Pollinations or return the original image unedited.
  if (isEdit) {
    if (!sourceImage) {
      return geminiFailure || {
        ok: false,
        status: 400,
        errorStatus: "MISSING_SOURCE_IMAGE",
        rawText: "A source image is required for editing.",
        retryAfterHeader: null,
        quotaHit: false,
      };
    }

    const hasWorkersAi = Boolean(
      options?.ai || (options?.cloudflareAccountId && options?.cloudflareApiToken)
    );
    const shouldAllowHorde = options?.enablePublicImg2ImgFallback !== false;

    // Best-effort fast Vision prompt refinement computed lazily ONLY if
    // SD1.5 / AI Horde img2img diffusion fallback runs (zero latency for FLUX.2).
    let cachedDiffusionPrompt: string | null = null;
    const getDiffusionPrompt = async (): Promise<string> => {
      if (cachedDiffusionPrompt !== null) return cachedDiffusionPrompt;
      cachedDiffusionPrompt = trimmedKey
        ? await buildVisionGuidedDiffusionPrompt(trimmedKey, sourceImage, cleanPrompt, fetchFn)
        : cleanPrompt;
      return cachedDiffusionPrompt;
    };

    let workersErr: GeminiImageFailure | null = null;
    if (hasWorkersAi) {
      const workersRes = await generateWorkersAiImageEdit(
        sourceImage,
        cleanPrompt,
        getDiffusionPrompt,
        aspectRatio,
        {
          ai: options?.ai,
          cloudflareAccountId: options?.cloudflareAccountId,
          cloudflareApiToken: options?.cloudflareApiToken,
          fetchFn,
          editMode: options?.editMode,
          onProgress: options?.onProgress,
        }
      );
      if (workersRes.ok) {
        return workersRes;
      }
      workersErr = workersRes;
    }

    let hordeErr: GeminiImageFailure | null = null;
    if (shouldAllowHorde) {
      const hordePrompt = await getDiffusionPrompt();
      const hordeRes = await runAiHordeImageEdit(
        sourceImage,
        hordePrompt,
        aspectRatio,
        {
          fetchFn,
          sleepFn: options?.sleepFn,
          timeoutMs: options?.fallbackTimeoutMs ? Math.max(options.fallbackTimeoutMs, 18_000) : AIHORDE_IMAGE_TIMEOUT_MS,
          apiKey: options?.aiHordeApiKey,
          editMode: options?.editMode,
          onProgress: options?.onProgress,
        }
      );
      if (hordeRes.ok) {
        return hordeRes;
      }
      hordeErr = hordeRes;
    }

    if (geminiFailure && !geminiFailure.freeTierZeroQuota) {
      return geminiFailure;
    }
    return hordeErr || workersErr || geminiFailure || {
      ok: false,
      status: 503,
      errorStatus: "IMAGE_EDIT_PROVIDERS_EXHAUSTED",
      rawText: "No image-editing provider could complete this edit.",
      retryAfterHeader: null,
      quotaHit: false,
    };
  }

  
  // Free realistic order: Workers AI FLUX.2 Klein 4B -> FLUX.1 Schnell
  // (WORKERS_AI_T2I_MODELS), then Pollinations Sana last. When preferFree
  // already exhausted this chain, preferFreeFailure is set and the free
  // providers are not retried here.
  const hasWorkersAiT2i = Boolean(
    options?.ai || (options?.cloudflareAccountId && options?.cloudflareApiToken)
  );
  if (!preferFreeFailure && hasWorkersAiT2i) {
    const workersT2i = await generateWorkersAiTextToImage(cleanPrompt, aspectRatio, {
      ai: options?.ai,
      cloudflareAccountId: options?.cloudflareAccountId,
      cloudflareApiToken: options?.cloudflareApiToken,
      fetchFn,
      onProgress: options?.onProgress,
    });
    if (workersT2i.ok) {
      return workersT2i;
    }
  }

  const fallbackResult: GeminiImageOutcome =
    preferFreeFailure ||
    (await generateFallbackImage(cleanPrompt, aspectRatio, {
      fetchFn,
      timeoutMs: options?.fallbackTimeoutMs ?? FALLBACK_IMAGE_TIMEOUT_MS,
      backoffMs: options?.backoffMs,
      sleepFn: options?.sleepFn,
      randomFn: options?.randomFn,
      onProgress: options?.onProgress,
      seedGenerator: options?.seedGenerator,
      isEdit: false,
      width: options?.width,
      height: options?.height,
      seed: options?.seed,
      models: options?.pollinationsModels,
      pollinationsEndpoint: options?.pollinationsEndpoint,
      pollinationsApiKey: options?.pollinationsApiKey,
    }));

  if (fallbackResult.ok) {
    return fallbackResult;
  }

  console.warn("[omni/image] All image providers failed", {
    status: fallbackResult.status,
    errorStatus: fallbackResult.errorStatus,
  });

  if (geminiFailure && !geminiFailure.freeTierZeroQuota) {
    return geminiFailure;
  }

  return fallbackResult;
}
