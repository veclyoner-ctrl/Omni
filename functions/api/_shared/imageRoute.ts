import {
  refundOmniAllowance,
  reserveOmniAllowance,
  type OmniAllowanceEnv,
  type OmniAllowanceReservation,
} from "./allowances.ts";
import {
  generateOmniImage,
  generatePollinationsFluxBackground,
  type GeminiImageOutcome,
  type WorkersAIBindingLike,
} from "./geminiImage.ts";
import {
  buildUnderspecifiedVisualReply,
  inferImageAspectRatio,
  isUnderspecifiedVisualRequest,
} from "../../../src/utils/imageLimit.ts";
import { buildEnrichedImagePrompt } from "../../../src/utils/imagePromptEnricher.ts";
import { translateRomanUrduVisualCommand } from "../../../src/utils/romanUrduVisualTranslator.ts";
import {
  matchScenicFallbackUrl,
  resolvePosterDimensions,
} from "../../../src/utils/freePosterCatalog.ts";
import {
  buildDeterministicPosterDataUrl,
  extractPosterTextPlan,
  POSTER_BACKGROUND_MARKER,
  POSTER_CANVAS_HEIGHT,
  POSTER_CANVAS_WIDTH,
} from "../../../src/utils/posterTextOverlay.ts";
import { getGeminiKeySlots, type GeminiKeyEnv } from "./geminiKeyRotation.ts";

export const MAX_SOURCE_IMAGE_BYTES = 8 * 1024 * 1024;
export const ALLOWED_SOURCE_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export interface ParsedSourceImage {
  mimeType: string;
  data: string;
  byteLength: number;
}

export function parseImageDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return {
    mimeType: match[1].trim().toLowerCase(),
    data: match[2].replace(/\s+/g, ""),
  };
}

export function validateSourceImageDataUrl(value: unknown):
  | { ok: true; image: ParsedSourceImage | null }
  | { ok: false; status: 400 | 413; code: "UNSUPPORTED_IMAGE_FORMAT" | "INVALID_IMAGE_DATA" | "IMAGE_TOO_LARGE"; error: string; retryable: boolean } {
  if (value === null || value === undefined || value === "") return { ok: true, image: null };
  if (typeof value !== "string") {
    return {
      ok: false,
      status: 400,
      code: "INVALID_IMAGE_DATA",
      error: "The uploaded photo could not be read. Please re-select the image and try again.",
      retryable: false,
    };
  }
  const parsed = parseImageDataUrl(value);
  if (!parsed || !ALLOWED_SOURCE_IMAGE_MIME_TYPES.has(parsed.mimeType)) {
    return {
      ok: false,
      status: 400,
      code: "UNSUPPORTED_IMAGE_FORMAT",
      error: "Please upload a standard photo (JPEG, PNG, WebP, or GIF) to edit.",
      retryable: true,
    };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(parsed.data) || parsed.data.length % 4 !== 0) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_IMAGE_DATA",
      error: "The uploaded photo looks incomplete. Please upload it again.",
      retryable: false,
    };
  }
  const padding = parsed.data.endsWith("==") ? 2 : parsed.data.endsWith("=") ? 1 : 0;
  const byteLength = Math.floor((parsed.data.length * 3) / 4) - padding;
  if (byteLength <= 0) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_IMAGE_DATA",
      error: "The uploaded photo is empty. Please choose another image.",
      retryable: false,
    };
  }
  if (byteLength > MAX_SOURCE_IMAGE_BYTES) {
    return {
      ok: false,
      status: 413,
      code: "IMAGE_TOO_LARGE",
      error: "That photo is larger than 8 MB. Resizing automatically…",
      retryable: true,
    };
  }
  return { ok: true, image: { mimeType: parsed.mimeType, data: parsed.data, byteLength } };
}

export function buildFriendlyImageFailureMessage(promptText: string, isEdit = false): string {
  if (/[\u0600-\u06FF]/.test(promptText)) {
    return isEdit
      ? "ابھی اس تصویر میں ترمیم مکمل نہیں ہو سکی — آپ کی تصویر اور تفصیل محفوظ ہے، آپ دوبارہ کوشش کر سکتے ہیں۔"
      : "ابھی یہ تصویر مکمل نہیں ہو سکی — آپ کی تفصیل محفوظ ہے، آپ دوبارہ کوشش کر سکتے ہیں۔";
  }
  if (/\b(banao|bnao|tasveer|tasweer|lagao|hatao|badlo|krni|hy|mene|mje|mujhe)\b/i.test(promptText)) {
    return isEdit
      ? "Abhi is photo par edit mukammal nahi ho saka — aap ki photo aur prompt mehfooz hai, aap dobara retry kar sakte hain."
      : "Abhi yeh image mukammal nahi ho saki — aap ka prompt mehfooz hai, aap dobara retry kar sakte hain.";
  }
  return isEdit
    ? "I couldn't finish editing that photo just now — your photo and prompt are saved so you can retry anytime."
    : "I couldn't finish that image just now — your prompt is saved so you can retry anytime.";
}

export interface ExecuteImageRequestBody {
  prompt?: string;
  aspectRatio?: string;
  sourceImageDataUrl?: string | null;
  editMode?: string;
  idempotencyKey?: string;
  posterMode?: boolean;
  seed?: number;
  width?: number;
  height?: number;
  sizePreset?: string;
  preferFree?: boolean;
}

export interface ExecuteImageResponse {
  status: number;
  body: Record<string, unknown>;
}

const VALID_ASPECT_RATIOS = new Set([
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
]);

const inFlightImageRequests = new Map<string, Promise<ExecuteImageResponse>>();
const completedImageSuccessCache = new Map<
  string,
  { expiresAt: number; response: ExecuteImageResponse }
>();
const IDEMPOTENT_SUCCESS_TTL_MS = 120_000;

export function clearImageRouteIdempotencyCache(): void {
  inFlightImageRequests.clear();
  completedImageSuccessCache.clear();
}

export interface ExecuteImageDeps {
  reserveAllowance?: typeof reserveOmniAllowance;
  refundAllowance?: typeof refundOmniAllowance;
  generateImage?: typeof generateOmniImage;
  generateFreeBackground?: typeof generatePollinationsFluxBackground;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  geminiTimeoutMs?: number;
  totalBudgetMs?: number;
  backoffMs?: number;
  enablePublicImg2ImgFallback?: boolean;
}

export async function executeOmniImageRequest(
  params: {
    userId: string;
    apiKey: string;
    env: OmniAllowanceEnv &
      GeminiKeyEnv & {
        AI?: WorkersAIBindingLike;
        CLOUDFLARE_ACCOUNT_ID?: string;
        CLOUDFLARE_API_TOKEN?: string;
        AI_HORDE_API_KEY?: string;
      };
    body: ExecuteImageRequestBody;
    ai?: WorkersAIBindingLike;
  },
  deps: ExecuteImageDeps = {}
): Promise<ExecuteImageResponse> {
  const { userId, apiKey, env, body } = params;
  const cleanPrompt = String(body?.prompt || "").trim();
  if (!cleanPrompt) {
    return {
      status: 400,
      body: { error: "Please describe what you want to create or change.", creditDeducted: 0 },
    };
  }

  const editMode = String(body?.editMode || "").trim();
  const sourceImageResult = validateSourceImageDataUrl(body?.sourceImageDataUrl);
  if (!sourceImageResult.ok) {
    return {
      status: sourceImageResult.status,
      body: {
        error: sourceImageResult.error,
        code: sourceImageResult.code,
        retryable: sourceImageResult.retryable,
        creditDeducted: 0,
      },
    };
  }
  if (editMode && !sourceImageResult.image) {
    return {
      status: 400,
      body: { error: "Upload a photo before applying an edit.", creditDeducted: 0 },
    };
  }

  const isEdit = Boolean(sourceImageResult.image || editMode);
  if (!isEdit && isUnderspecifiedVisualRequest(cleanPrompt, false)) {
    return {
      status: 400,
      body: {
        error: buildUnderspecifiedVisualReply(cleanPrompt),
        code: "NEEDS_VISUAL_DETAILS",
        needsDetails: true,
        retryable: false,
        creditDeducted: 0,
      },
    };
  }
  const requestedAspectRatio =
    typeof body.aspectRatio === "string" && VALID_ASPECT_RATIOS.has(body.aspectRatio)
      ? body.aspectRatio
      : inferImageAspectRatio(cleanPrompt);
  const resolvedDims = resolvePosterDimensions({
    aspectRatio: requestedAspectRatio,
    sizePreset: body.sizePreset,
    width: body.width,
    height: body.height,
  });
  const safeAspectRatio = VALID_ASPECT_RATIOS.has(resolvedDims.aspectRatio)
    ? resolvedDims.aspectRatio
    : requestedAspectRatio;
  const requestedSeed =
    typeof body.seed === "number" && Number.isFinite(body.seed)
      ? Math.abs(Math.floor(body.seed))
      : undefined;

  const keySlots = getGeminiKeySlots({
    GEMINI_API_KEY: env?.GEMINI_API_KEY || apiKey,
    GEMINI_API_KEY_1: env?.GEMINI_API_KEY_1,
    GEMINI_API_KEY_2: env?.GEMINI_API_KEY_2,
    GEMINI_API_KEY_3: env?.GEMINI_API_KEY_3,
    GEMINI_API_KEY_4: env?.GEMINI_API_KEY_4,
  });
  const trimmedKey = keySlots[0]?.key || (apiKey || "").trim();
  const posterPlan = !isEdit ? extractPosterTextPlan(cleanPrompt) : null;
  const isPosterMode =
    !isEdit &&
    (Boolean(body.posterMode) ||
      cleanPrompt.includes(POSTER_BACKGROUND_MARKER) ||
      posterPlan !== null);
  const aiBinding = params.ai ?? env?.AI;
  const cloudflareAccountId = (env?.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const cloudflareApiToken = (env?.CLOUDFLARE_API_TOKEN || "").trim();
  const aiHordeApiKey = (env?.AI_HORDE_API_KEY || "").trim();
  const hasWorkersAi = Boolean(aiBinding || (cloudflareAccountId && cloudflareApiToken));
  if (
    isEdit &&
    keySlots.length === 0 &&
    !trimmedKey &&
    !hasWorkersAi &&
    deps.enablePublicImg2ImgFallback === false
  ) {
    return {
      status: 503,
      body: {
        error: "Photo editing is temporarily unavailable right now — your photo and prompt are saved so you can retry shortly.",
        code: "IMAGE_EDIT_UNAVAILABLE",
        retryable: false,
        creditDeducted: 0,
      },
    };
  }

  const rawIdemp =
    typeof body?.idempotencyKey === "string" && body.idempotencyKey.trim()
      ? body.idempotencyKey.trim().slice(0, 128)
      : "";
  const cacheKey = rawIdemp ? `${userId}:${rawIdemp}` : "";

  if (cacheKey) {
    const cached = completedImageSuccessCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.response;
    }
    if (cached) completedImageSuccessCache.delete(cacheKey);

    const existingPromise = inFlightImageRequests.get(cacheKey);
    if (existingPromise) {
      return existingPromise;
    }
  }

  const run = async (): Promise<ExecuteImageResponse> => {
    const reserveFn = deps.reserveAllowance ?? reserveOmniAllowance;
    const refundFn = deps.refundAllowance ?? refundOmniAllowance;
    const generateFn = deps.generateImage ?? generateOmniImage;

    const reservationResult = await reserveFn(
      env,
      userId,
      "images",
      isEdit ? "image_edit" : "image_create",
      deps.fetchFn,
      rawIdemp || undefined
    );

    if (!reservationResult.ok) {
      if (isPosterMode && posterPlan && reservationResult.reason !== "exhausted") {
        return {
          status: 200,
          body: {
            dataUrl: buildDeterministicPosterDataUrl(posterPlan),
            mimeType: "image/svg+xml",
            prompt: cleanPrompt,
            aspectRatio: safeAspectRatio,
            width: POSTER_CANVAS_WIDTH,
            height: POSTER_CANVAS_HEIGHT,
            edited: false,
            creditDeducted: 0,
            model: "deterministic-poster-template",
            fallbackUsed: true,
            provider: "poster-template",
            keySlotsConfigured: keySlots.length,
            posterMode: true,
            posterFallbackDisabled: true,
          },
        };
      }
      return {
        status: reservationResult.reason === "exhausted" ? 429 : 503,
        body: {
          error: buildFriendlyImageFailureMessage(cleanPrompt, isEdit),
          retryable: reservationResult.reason !== "exhausted",
          quotaExceeded: reservationResult.reason === "exhausted",
          creditDeducted: 0,
        },
      };
    }

    const reservation: OmniAllowanceReservation = reservationResult.reservation;
    let refunded = false;
    const refundOnce = async () => {
      if (refunded) return;
      refunded = true;
      await refundFn(env, reservation, deps.fetchFn).catch(() => false);
    };

    try {
      let rawPromptForModel = cleanPrompt;
      if (isPosterMode && posterPlan && !cleanPrompt.includes(POSTER_BACKGROUND_MARKER)) {
        rawPromptForModel = posterPlan.backgroundPrompt;
      } else if (!isEdit) {
        const translated = translateRomanUrduVisualCommand(cleanPrompt);
        if (translated.hasRomanUrdu && translated.englishVisualPrompt) {
          rawPromptForModel = translated.englishVisualPrompt;
        }
      } else if (editMode === "background") {
        rawPromptForModel = `Keep the person/subject exact identity, face, hair, and pose intact with natural lighting and clean edges, and replace the background with: ${cleanPrompt}`;
      } else if (editMode === "outfit") {
        rawPromptForModel = `Keep the person face, expression, identity, pose, and background consistent, and change the outfit to: ${cleanPrompt}`;
      } else if (editMode === "beautify") {
        rawPromptForModel = `Subtly beautify and enhance this photo while preserving exact face and identity with natural clarity and lighting: ${cleanPrompt}`;
      }

      const enrichedPrompt = buildEnrichedImagePrompt(rawPromptForModel, {
        aspectRatio: safeAspectRatio,
        isEdit,
        isPoster: isPosterMode || undefined,
        forFallbackProvider: false,
      });

      const parts: Array<Record<string, unknown>> = [];
      if (sourceImageResult.image) {
        parts.push({
          inlineData: {
            mimeType: sourceImageResult.image.mimeType,
            data: sourceImageResult.image.data,
          },
        });
      }
      parts.push({ text: enrichedPrompt });

      const generated: GeminiImageOutcome = await generateFn(
        trimmedKey,
        parts,
        safeAspectRatio,
        {
          fetchFn: deps.fetchFn,
          sleepFn: deps.sleepFn,
          geminiTimeoutMs: deps.geminiTimeoutMs,
          totalBudgetMs: deps.totalBudgetMs,
          backoffMs: deps.backoffMs,
          isEdit,
          editMode,
          posterMode: isPosterMode,
          keySlots,
          ai: aiBinding,
          cloudflareAccountId: cloudflareAccountId || undefined,
          cloudflareApiToken: cloudflareApiToken || undefined,
          aiHordeApiKey: aiHordeApiKey || undefined,
          enablePublicImg2ImgFallback: deps.enablePublicImg2ImgFallback,
          width: resolvedDims.width,
          height: resolvedDims.height,
          seed: requestedSeed,
          preferFree: Boolean(body.preferFree),
        }
      );

      if (generated.ok) {
        const successResp: ExecuteImageResponse = {
          status: 200,
          body: {
            dataUrl: generated.dataUrl,
            mimeType: generated.mimeType,
            prompt: cleanPrompt,
            aspectRatio: safeAspectRatio,
            width: generated.width ?? resolvedDims.width,
            height: generated.height ?? resolvedDims.height,
            edited: isEdit,
            creditDeducted: 0,
            model: generated.model,
            fallbackUsed: Boolean(generated.fallbackUsed),
            provider: generated.provider || "gemini",
            ...(typeof generated.keySlot === "number" ? { keySlot: generated.keySlot } : {}),
            ...(requestedSeed !== undefined ? { seed: requestedSeed } : {}),
            keySlotsConfigured: keySlots.length,
            posterMode: isPosterMode,
          },
        };
        if (cacheKey) {
          completedImageSuccessCache.set(cacheKey, {
            expiresAt: Date.now() + IDEMPOTENT_SUCCESS_TTL_MS,
            response: successResp,
          });
          if (completedImageSuccessCache.size > 200) {
            const firstKey = completedImageSuccessCache.keys().next().value;
            if (firstKey) completedImageSuccessCache.delete(firstKey);
          }
        }
        return successResp;
      }

      // Free no-key Pollinations Flux background fallback for exact-text posters.
      // STRICTLY sends only posterPlan.backgroundPrompt (zero user exact text).
      if (isPosterMode && posterPlan) {
        const freeBgFn = deps.generateFreeBackground ?? generatePollinationsFluxBackground;
        const freeBg = await freeBgFn(posterPlan.backgroundPrompt, safeAspectRatio, {
          fetchFn: deps.fetchFn,
          sleepFn: deps.sleepFn,
          backoffMs: deps.backoffMs,
          width: resolvedDims.width,
          height: resolvedDims.height,
          seed: requestedSeed,
        });
        if (freeBg.ok) {
          const fluxResp: ExecuteImageResponse = {
            status: 200,
            body: {
              dataUrl: freeBg.dataUrl,
              mimeType: freeBg.mimeType,
              prompt: cleanPrompt,
              aspectRatio: safeAspectRatio,
              width: freeBg.width ?? resolvedDims.width,
              height: freeBg.height ?? resolvedDims.height,
              edited: false,
              creditDeducted: 0,
              model: freeBg.model || "flux",
              fallbackUsed: true,
              provider: freeBg.provider || "pollinations-flux",
              ...(typeof freeBg.seed === "number" ? { seed: freeBg.seed } : {}),
              ...(Array.isArray(generated.keySlotsTried) ? { keySlotsTried: generated.keySlotsTried } : {}),
              keySlotsConfigured: keySlots.length,
              posterMode: true,
              backgroundOnly: true,
            },
          };
          if (cacheKey) {
            completedImageSuccessCache.set(cacheKey, {
              expiresAt: Date.now() + IDEMPOTENT_SUCCESS_TTL_MS,
              response: fluxResp,
            });
          }
          return fluxResp;
        }
      }

      await refundOnce();
      if (isPosterMode && posterPlan) {
        return {
          status: 200,
          body: {
            dataUrl: buildDeterministicPosterDataUrl(posterPlan),
            mimeType: "image/svg+xml",
            prompt: cleanPrompt,
            aspectRatio: safeAspectRatio,
            width: POSTER_CANVAS_WIDTH,
            height: POSTER_CANVAS_HEIGHT,
            edited: false,
            creditDeducted: 0,
            model: "deterministic-poster-template",
            fallbackUsed: true,
            provider: "poster-template",
            posterMode: true,
            posterFallbackDisabled: true,
            ...(Array.isArray(generated.keySlotsTried) ? { keySlotsTried: generated.keySlotsTried } : {}),
            keySlotsConfigured: keySlots.length,
          },
        };
      }

      // Scenic photo fallback so scenic prompts never dead-end on "Try again".
      if (!isEdit) {
        const scenicUrl = matchScenicFallbackUrl(cleanPrompt);
        if (scenicUrl) {
          return {
            status: 200,
            body: {
              dataUrl: scenicUrl,
              mimeType: "image/jpeg",
              prompt: cleanPrompt,
              aspectRatio: safeAspectRatio,
              width: resolvedDims.width,
              height: resolvedDims.height,
              edited: false,
              creditDeducted: 0,
              model: "unsplash-scenic-fallback",
              fallbackUsed: true,
              provider: "unsplash-scenic",
              keySlotsConfigured: keySlots.length,
              posterMode: isPosterMode,
            },
          };
        }
      }

      const failureStatus = generated.status === 429 ? 429 : 502;
      return {
        status: failureStatus,
        body: {
          error: buildFriendlyImageFailureMessage(cleanPrompt, isEdit),
          code: generated.posterFallbackDisabled
            ? "POSTER_GEMINI_UNAVAILABLE"
            : generated.quotaHit
            ? "UPSTREAM_RATE_LIMIT"
            : "IMAGE_GENERATION_FAILED",
          provider: "gemini",
          posterMode: isPosterMode,
          posterFallbackDisabled: Boolean(generated.posterFallbackDisabled),
          ...(Array.isArray(generated.keySlotsTried) ? { keySlotsTried: generated.keySlotsTried } : {}),
          keySlotsConfigured: keySlots.length,
          retryable: true,
          creditDeducted: 0,
        },
      };
    } catch {
      await refundOnce();
      if (isPosterMode && posterPlan) {
        return {
          status: 200,
          body: {
            dataUrl: buildDeterministicPosterDataUrl(posterPlan),
            mimeType: "image/svg+xml",
            prompt: cleanPrompt,
            aspectRatio: safeAspectRatio,
            width: POSTER_CANVAS_WIDTH,
            height: POSTER_CANVAS_HEIGHT,
            edited: false,
            creditDeducted: 0,
            model: "deterministic-poster-template",
            fallbackUsed: true,
            provider: "poster-template",
            posterMode: true,
            posterFallbackDisabled: true,
            keySlotsConfigured: keySlots.length,
          },
        };
      }
      return {
        status: 502,
        body: {
          error: buildFriendlyImageFailureMessage(cleanPrompt, isEdit),
          code: "IMAGE_PIPELINE_ERROR",
          retryable: true,
          creditDeducted: 0,
        },
      };
    }
  };

  if (!cacheKey) {
    return run();
  }

  const promise = run().finally(() => {
    inFlightImageRequests.delete(cacheKey);
  });
  inFlightImageRequests.set(cacheKey, promise);
  return promise;
}
