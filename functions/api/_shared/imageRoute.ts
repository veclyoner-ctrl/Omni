import {
  DETERMINISTIC_TEMPLATE_MODEL,
  DETERMINISTIC_TEMPLATE_PROVIDER,
  POLLINATIONS_BACKGROUND_MODELS,
  POLLINATIONS_BACKGROUND_PROVIDER,
} from "../../../src/utils/modelConfig.ts";
import { loadOmniRuntimeModelConfig, type ModelConfigEnv } from "./modelConfigLoader.ts";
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
import { inferImageAspectRatio } from "../../../src/utils/imageLimit.ts";
import { buildEnrichedImagePrompt } from "../../../src/utils/imagePromptEnricher.ts";
import { translateRomanUrduVisualCommand } from "../../../src/utils/romanUrduVisualTranslator.ts";
import { resolvePosterDimensions } from "../../../src/utils/freePosterCatalog.ts";
import {
  buildDeterministicPosterDataUrl,
  buildUniversalDeterministicFallbackDataUrl,
  extractPosterTextPlan,
  POSTER_BACKGROUND_MARKER,
  POSTER_CANVAS_HEIGHT,
  POSTER_CANVAS_WIDTH,
} from "../../../src/utils/posterTextOverlay.ts";
import {
  buildCvPosterDataUrl,
  isCvPosterRequest,
  renderCvPosterSvg,
} from "../../../src/utils/cvPoster.ts";
import { extractCvProfileWithGemini } from "./cvPoster.ts";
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
      ? "آپ کی تصویر اور تفصیل محفوظ ہے — براہِ کرم دوبارہ ترمیم کی کوشش کریں۔"
      : "آپ کا ڈیزائن تیار ہے — آپ Regenerate with AI سے نیا ورژن بھی بنا سکتے ہیں۔";
  }
  if (/\b(banao|bnao|tasveer|tasweer|lagao|hatao|badlo|krni|hy|mene|mje|mujhe)\b/i.test(promptText)) {
    return isEdit
      ? "Aap ki photo aur prompt mehfooz hai — edit ke liye dobara try karein."
      : "Aap ka design tayar hai — aap Regenerate with AI bhi try kar sakte hain.";
  }
  return isEdit
    ? "Your photo and prompt are saved — please try editing again."
    : "Your design is ready — you can click Regenerate with AI anytime.";
}

export interface ExecuteImageRequestBody {
  prompt?: string;
  originalPrompt?: string;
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

export function buildImageRequestCacheKey(params: {
  userId: string;
  idempotencyKey?: string;
  prompt: string;
  sourceImageDataUrl?: string | null;
  seed?: number;
  width: number;
  height: number;
  aspectRatio: string;
}): string {
  const rawIdemp = (params.idempotencyKey || "").trim().slice(0, 128);
  if (!rawIdemp) return "";
  const canonical = `${params.prompt.trim()}|${params.seed ?? "noseed"}|${params.width}x${params.height}|${params.aspectRatio}|${params.sourceImageDataUrl || ""}`;
  let h1 = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h1 ^= canonical.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  const digest = (h1 >>> 0).toString(16).padStart(8, "0");
  return `${params.userId}:${rawIdemp}:${digest}:${canonical.length}`;
}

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
      GeminiKeyEnv &
      ModelConfigEnv & {
        AI?: WorkersAIBindingLike;
        CLOUDFLARE_ACCOUNT_ID?: string;
        CLOUDFLARE_API_TOKEN?: string;
        AI_HORDE_API_KEY?: string;
        POLLINATIONS_API_KEY?: string;
      };
    body: ExecuteImageRequestBody;
    ai?: WorkersAIBindingLike;
  },
  deps: ExecuteImageDeps = {}
): Promise<ExecuteImageResponse> {
  const { userId, apiKey, env, body } = params;
  const cleanPrompt = String(body?.prompt || "").trim();
  const planSourcePrompt = String(body?.originalPrompt || "").trim() || cleanPrompt;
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

  const isCvPoster = !editMode && isCvPosterRequest(planSourcePrompt);
  const isEdit = Boolean((sourceImageResult.image || editMode) && !isCvPoster);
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
  const posterPlan = !isEdit && !isCvPoster ? extractPosterTextPlan(planSourcePrompt) : null;
  const isPosterMode =
    !isEdit &&
    !isCvPoster &&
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
        error: "Your photo and prompt are saved — please try editing again shortly.",
        code: "IMAGE_EDIT_RETRY",
        retryable: true,
        creditDeducted: 0,
      },
    };
  }

  const rawIdemp =
    typeof body?.idempotencyKey === "string" && body.idempotencyKey.trim()
      ? body.idempotencyKey.trim().slice(0, 128)
      : "";
  const cacheKey = buildImageRequestCacheKey({
    userId,
    idempotencyKey: rawIdemp,
    prompt: posterPlan ? `${posterPlan.backgroundPrompt}|${planSourcePrompt}` : cleanPrompt,
    sourceImageDataUrl: body.sourceImageDataUrl,
    seed: requestedSeed,
    width: resolvedDims.width,
    height: resolvedDims.height,
    aspectRatio: safeAspectRatio,
  });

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

    const buildDeterministicCreationResponse = (
      extraFields?: Record<string, unknown>
    ): ExecuteImageResponse => {
      if (
        isPosterMode &&
        posterPlan &&
        (posterPlan.fields.isPizzaPress ||
          posterPlan.fields.isFastFood ||
          posterPlan.fields.isStructuredAcademy)
      ) {
        return {
          status: 200,
          body: {
            dataUrl: buildDeterministicPosterDataUrl(posterPlan),
            mimeType: "image/svg+xml",
            prompt: planSourcePrompt,
            aspectRatio: safeAspectRatio,
            width: POSTER_CANVAS_WIDTH,
            height: POSTER_CANVAS_HEIGHT,
            edited: false,
            creditDeducted: 0,
            model: DETERMINISTIC_TEMPLATE_MODEL,
            fallbackUsed: true,
            canRegenerateWithAi: true,
            provider: DETERMINISTIC_TEMPLATE_PROVIDER,
            keySlotsConfigured: keySlots.length,
            posterMode: true,
            posterFallbackDisabled: true,
            ...(requestedSeed !== undefined ? { seed: requestedSeed } : {}),
            ...(extraFields || {}),
          },
        };
      }
      const universal = buildUniversalDeterministicFallbackDataUrl({
        prompt: planSourcePrompt,
        aspectRatio: safeAspectRatio,
        width: resolvedDims.width,
        height: resolvedDims.height,
        sizePreset: body.sizePreset,
        seed: requestedSeed,
      });
      return {
        status: 200,
        body: {
          dataUrl: universal.dataUrl,
          mimeType: universal.mimeType,
          prompt: planSourcePrompt,
          aspectRatio: universal.aspectRatio,
          width: universal.width,
          height: universal.height,
          edited: false,
          creditDeducted: 0,
          model: DETERMINISTIC_TEMPLATE_MODEL,
          fallbackUsed: true,
          canRegenerateWithAi: true,
          provider: DETERMINISTIC_TEMPLATE_PROVIDER,
          keySlotsConfigured: keySlots.length,
          posterMode: isPosterMode,
          ...(requestedSeed !== undefined ? { seed: requestedSeed } : {}),
          ...(extraFields || {}),
        },
      };
    };

    if (!reservationResult.ok) {
      if (!isEdit && !isCvPoster && reservationResult.reason !== "exhausted") {
        return buildDeterministicCreationResponse();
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
      if (isCvPoster) {
        const imageParts = sourceImageResult.image
          ? [{
              inlineData: {
                mimeType: sourceImageResult.image.mimeType,
                data: sourceImageResult.image.data,
              },
            }]
          : [];
        const extracted = await extractCvProfileWithGemini({
          apiKey: trimmedKey,
          keySlots,
          prompt: planSourcePrompt,
          imageParts,
          fetchFn: deps.fetchFn,
        });
        if (!extracted.ok) {
          await refundOnce();
          return {
            status: 502,
            body: {
              error: extracted.error,
              code: extracted.code,
              retryable: true,
              creditDeducted: 0,
            },
          };
        }
        if (!extracted.profile.name) {
          await refundOnce();
          return {
            status: 422,
            body: {
              error: "Please provide the person's name so I can create the CV poster accurately.",
              code: "CV_NAME_REQUIRED",
              retryable: false,
              creditDeducted: 0,
            },
          };
        }
        const photoDataUrl =
          sourceImageResult.image &&
          /^image\/(?:png|jpe?g|webp)$/i.test(sourceImageResult.image.mimeType)
            ? `data:${sourceImageResult.image.mimeType};base64,${sourceImageResult.image.data}`
            : undefined;
        const svg = renderCvPosterSvg(extracted.profile, photoDataUrl);
        const height = Number(svg.match(/<svg\b[^>]*\bheight="(\d+)"/)?.[1]) || 1350;
        const response: ExecuteImageResponse = {
          status: 200,
          body: {
            dataUrl: buildCvPosterDataUrl(extracted.profile, photoDataUrl),
            mimeType: "image/svg+xml",
            prompt: planSourcePrompt,
            aspectRatio: `1080:${height}`,
            width: 1080,
            height,
            edited: false,
            creditDeducted: 0,
            model: "deterministic-cv-poster",
            fallbackUsed: false,
            canRegenerateWithAi: false,
            provider: "cv-poster",
            posterMode: true,
            extractionModel: extracted.model,
            keySlotsConfigured: keySlots.length,
            ...(requestedSeed !== undefined ? { seed: requestedSeed } : {}),
          },
        };
        if (cacheKey) {
          completedImageSuccessCache.set(cacheKey, {
            expiresAt: Date.now() + IDEMPOTENT_SUCCESS_TTL_MS,
            response,
          });
        }
        return response;
      }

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

      const runtimeModels = await loadOmniRuntimeModelConfig(env, {
        fetchFn: deps.fetchFn,
      });
      const pollinationsApiKey = (env?.POLLINATIONS_API_KEY || "").trim() || undefined;

      const generated: GeminiImageOutcome = await generateFn(
        trimmedKey,
        parts,
        safeAspectRatio,
        {
          fetchFn: deps.fetchFn,
          sleepFn: deps.sleepFn,
          geminiTimeoutMs: isPosterMode ? 8000 : deps.geminiTimeoutMs,
          totalBudgetMs: isPosterMode ? 9000 : deps.totalBudgetMs,
          backoffMs: deps.backoffMs,
          isEdit,
          editMode,
          posterMode: isPosterMode,
          keySlots,
          ai: aiBinding,
          cloudflareAccountId: cloudflareAccountId || undefined,
          cloudflareApiToken: cloudflareApiToken || undefined,
          aiHordeApiKey: aiHordeApiKey || undefined,
          pollinationsApiKey,
          pollinationsEndpoint: runtimeModels.pollinationsEndpoint,
          pollinationsModels: runtimeModels.pollinationsModels,
          imageModels: runtimeModels.imageModels,
          imageEndpoint: runtimeModels.imageEndpoint,
          enablePublicImg2ImgFallback: deps.enablePublicImg2ImgFallback,
          width: resolvedDims.width,
          height: resolvedDims.height,
          seed: requestedSeed,
          preferFree: Boolean(body.preferFree) || isPosterMode,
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

      // Free no-key Pollinations Flux/Sana/Turbo background fallback for posters.
      // STRICTLY sends only posterPlan.backgroundPrompt (or text-free scene prompt) — zero user exact text.
      let freeBgFailure: { status?: number; errorStatus?: string; model?: string } | null = null;
      if (isPosterMode) {
        const freeBgFn = deps.generateFreeBackground ?? generatePollinationsFluxBackground;
        const freeBgPrompt = posterPlan ? posterPlan.backgroundPrompt : rawPromptForModel;
        const freeBg = await freeBgFn(freeBgPrompt, safeAspectRatio, {
          fetchFn: deps.fetchFn,
          sleepFn: deps.sleepFn,
          backoffMs: deps.backoffMs,
          width: resolvedDims.width,
          height: resolvedDims.height,
          seed: requestedSeed,
          models: runtimeModels.pollinationsBackgroundModels,
          pollinationsEndpoint: runtimeModels.pollinationsEndpoint,
          pollinationsApiKey,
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
              model: freeBg.model || POLLINATIONS_BACKGROUND_MODELS[0],
              fallbackUsed: true,
              provider: freeBg.provider || POLLINATIONS_BACKGROUND_PROVIDER,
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
        freeBgFailure = {
          status: freeBg.status,
          errorStatus: freeBg.errorStatus,
          model: freeBg.model,
        };
      }

      await refundOnce();
      // Always deliver a deterministic in-app visual design for non-edit creation requests
      // when every remote AI provider/key fails — never fail with an error or substitute stock photos.
      if (!isEdit) {
        const upstreamRateLimited = generated.status === 429 || freeBgFailure?.status === 429;
        return buildDeterministicCreationResponse({
          ...(Array.isArray(generated.keySlotsTried)
            ? { keySlotsTried: generated.keySlotsTried }
            : {}),
          ...(upstreamRateLimited ? { rateLimited: true, providerStatus: 429 } : {}),
        });
      }

      const failureStatus =
        freeBgFailure?.status === 429 || generated.status === 429 ? 429 : 502;
      const upstreamStatus = freeBgFailure?.status ?? generated.status ?? 0;
      const upstreamCode =
        freeBgFailure?.errorStatus ||
        (generated.posterFallbackDisabled
          ? "POSTER_GEMINI_UNAVAILABLE"
          : generated.quotaHit
          ? "UPSTREAM_RATE_LIMIT"
          : generated.errorStatus || "IMAGE_GENERATION_FAILED");

      return {
        status: failureStatus,
        body: {
          error: buildFriendlyImageFailureMessage(cleanPrompt, isEdit),
          code: upstreamCode,
          provider: freeBgFailure ? POLLINATIONS_BACKGROUND_PROVIDER : "gemini",
          model: freeBgFailure?.model || generated.model || runtimeModels.imageModels[0],
          providerStatus: upstreamStatus,
          ...(requestedSeed !== undefined ? { seed: requestedSeed } : {}),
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
      if (isCvPoster) {
        return {
          status: 502,
          body: {
            error: "I couldn't safely finish reading the CV details. Please try again with a clearer image.",
            code: "CV_PIPELINE_ERROR",
            retryable: true,
            creditDeducted: 0,
          },
        };
      }
      if (!isEdit) {
        return buildDeterministicCreationResponse();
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
