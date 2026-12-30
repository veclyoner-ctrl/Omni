import { reencodeDataUrlTighter } from "./imageUpload.ts"; import { buildMasterPrompt } from "./masterPrompt.ts";
import {
  resolvePosterDimensions,
  validateGeneratedImagePayload,
} from "./freePosterCatalog.ts";
import {
  applyPosterTextOverlay,
  buildDeterministicPosterDataUrl,
  buildUniversalDeterministicFallbackDataUrl,
  extractPosterTextPlan,
  POSTER_CANVAS_HEIGHT,
  POSTER_CANVAS_WIDTH,
  renderPosterCanvas,
} from "./posterTextOverlay.ts";
import { ensureWatermarkFreeImageDataUrl } from "./watermarkCrop.ts";
import { FREE_IMAGE_PROVIDER_ORDER } from "../../functions/api/_shared/modelConfig.ts";
import { isCvPosterRequest } from "./cvPoster.ts";

// Client-visible copy of the server free-image fallback order (modelConfig).
export const CLIENT_FREE_IMAGE_PROVIDER_ORDER = FREE_IMAGE_PROVIDER_ORDER;

export interface ImageClientRequestParams {
  prompt: string;
  aspectRatio?: string;
  sizePreset?: string;
  width?: number;
  height?: number;
  seed?: number;
  preferFree?: boolean;
  sourceImageDataUrl?: string | null;
  editMode?: string;
  idempotencyKey?: string;
  isSignedIn: boolean;
  idToken?: string | null;
  signal?: AbortSignal;
  maxAttempts?: number;
  attemptTimeoutMs?: number;
  totalBudgetMs?: number;
  baseDelayMs?: number;
  onStatus?: (statusText: string) => void;
  onInterimImage?: (interim: ImageClientRequestResult & { ok: true }) => void;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  randomFn?: () => number;
  refreshSessionFn?: () => void | Promise<void>;
  reencodeFn?: (dataUrl: string) => Promise<{ dataUrl: string }>;
}

export type ImageClientRequestResult =
  | {
      ok: true;
      dataUrl: string;
      mimeType: string;
      prompt: string;
      aspectRatio: string;
      width?: number;
      height?: number;
      seed?: number;
      edited: boolean;
      model?: string;
      provider?: string;
      keySlot?: number;
      posterMode?: boolean;
      fallbackUsed?: boolean;
      canRegenerateWithAi?: boolean;
      isInterimPreview?: boolean;
      credits?: number;
      idempotencyKey: string;
      httpStatus?: number;
    }
  | {
      ok: false;
      aborted: boolean;
      loginRequired?: boolean;
      error: string;
      idempotencyKey: string;
      provider?: string;
      model?: string;
      httpStatus?: number;
      errorCode?: string;
      seed?: number;
    };

const TRANSIENT_HTTP_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

export function computeClientBackoffMs(
  retryIndex: number,
  baseDelayMs = 450,
  randomFn: () => number = Math.random
): number {
  if (baseDelayMs <= 0) return 0;
  const exp = baseDelayMs * Math.pow(2, Math.max(0, retryIndex));
  const jitterCap = Math.max(60, Math.round(baseDelayMs * 0.5));
  const jitter = Math.floor(Math.max(0, Math.min(0.9999, randomFn())) * jitterCap);
  return Math.min(4_000, Math.round(exp + jitter));
}

export function buildClientImageFailureMessage(promptText: string, isEdit: boolean): string {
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

const DEFAULT_SLEEP = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export function parseClientRetryAfterMs(
  resp: Pick<Response, "headers"> | undefined,
  data: Record<string, unknown>
): number | null {
  if (typeof data?.retryAfterMs === "number" && Number.isFinite(data.retryAfterMs) && data.retryAfterMs > 0) {
    return Math.min(20_000, Math.round(data.retryAfterMs));
  }
  if (typeof data?.retryAfter === "number" && Number.isFinite(data.retryAfter) && data.retryAfter > 0) {
    return Math.min(20_000, Math.round(data.retryAfter * 1000));
  }
  const headerVal = resp?.headers?.get?.("Retry-After");
  if (headerVal) {
    const asSec = Number(headerVal.trim());
    if (Number.isFinite(asSec) && asSec > 0) {
      return Math.min(20_000, Math.round(asSec * 1000));
    }
    const asDate = Date.parse(headerVal);
    if (Number.isFinite(asDate)) {
      const diff = asDate - Date.now();
      if (diff > 0) return Math.min(20_000, Math.round(diff));
    }
  }
  return null;
}

function rotateRetrySeed(seedValue: number, attempt: number): number {
  return ((((seedValue + attempt * 7919) * 1664525 + 1013904223) >>> 0) % 899_999_999) + 100_000;
}

const inFlightImageRequests = new Map<string, Promise<ImageClientRequestResult>>(); const MAX_CONCURRENT_IMAGE_REQUESTS = 2; export function requestImageWithAutoRetry(params: ImageClientRequestParams): Promise<ImageClientRequestResult> { const src = params.sourceImageDataUrl || ""; const key = [params.prompt.trim(), params.editMode || "", params.aspectRatio || "", String(params.seed ?? ""), src ? src.length + ":" + src.slice(0, 64) + src.slice(-64) : ""].join("|"); const existing = inFlightImageRequests.get(key); if (existing) return existing; const start = () => requestImageWithAutoRetryInner(params); const queued = inFlightImageRequests.size >= MAX_CONCURRENT_IMAGE_REQUESTS ? Promise.allSettled(Array.from(inFlightImageRequests.values())).then(start) : start(); const run = queued.finally(() => { if (inFlightImageRequests.get(key) === run) inFlightImageRequests.delete(key); }); inFlightImageRequests.set(key, run); return run; } async function requestImageWithAutoRetryInner(
  params: ImageClientRequestParams
): Promise<ImageClientRequestResult> {
  const {
    prompt,
    aspectRatio = "1:1",
    sizePreset,
    width,
    height,
    seed,
    preferFree,
    editMode = "",
    isSignedIn,
    idToken,
    signal,
    maxAttempts = 3,
    attemptTimeoutMs = 55_000,
    totalBudgetMs = 100_000,
    baseDelayMs = 450,
    onStatus,
    onInterimImage,
    fetchFn = fetch,
    sleepFn = DEFAULT_SLEEP,
    randomFn = Math.random,
    refreshSessionFn,
    reencodeFn = reencodeDataUrlTighter,
  } = params;
  const cvPosterRequest = isCvPosterRequest(prompt);
  const posterPlan =
    !cvPosterRequest && !editMode && !params.sourceImageDataUrl
      ? extractPosterTextPlan(prompt)
      : null;
  const masterAnalysis = buildMasterPrompt(prompt, { hasImage: Boolean(params.sourceImageDataUrl) }); const exactRule = "Exact duplicate rule: reproduce the same image and subject exactly as described or shown. Do not add, remove, duplicate, or invent any extra accessory, clothing item, strap or patti, anklet or jhanjhar, jewellery, person, object, text, or decoration unless the original request explicitly asks for it. If an item is not in the original, it must not appear."; const analyzedPrompt = "Read and analyze this exact image request before generating. Follow it exactly, nothing added and nothing removed: " + String.fromCharCode(10) +
prompt.trim().slice(0, 4500) + String.fromCharCode(10) +
exactRule + (masterAnalysis.exactText.length ? String.fromCharCode(10) +
"Exact text to render verbatim: " + masterAnalysis.exactText.join(" | ") : ""); const effectivePrompt = posterPlan ? posterPlan.backgroundPrompt : analyzedPrompt.slice(0, 6000);
  const effectiveAspectRatio =
    posterPlan &&
    !posterPlan.fields.isLogoWithBrandText &&
    (!aspectRatio || aspectRatio === "1:1") &&
    !/\b(16:9|9:16|1:1|3:4|4:3|4:5|2:3|3:2|21:9)\b/.test(prompt)
      ? "4:5"
      : aspectRatio;
  const resolvedDims = resolvePosterDimensions({
    aspectRatio: effectiveAspectRatio,
    sizePreset,
    width,
    height,
  });

  const idempotencyKey =
    params.idempotencyKey ||
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  let currentSourceDataUrl = params.sourceImageDataUrl || null;
  const isEdit = Boolean(currentSourceDataUrl || editMode);
  const effectiveSeed =
    typeof seed === "number" && Number.isFinite(seed)
      ? Math.abs(Math.floor(seed))
      : Math.floor(100_000 + randomFn() * 899_999_999);
  const allowStructuredTemplateFallback = Boolean(
    posterPlan &&
      (posterPlan.fields.isPizzaPress ||
        posterPlan.fields.isFastFood ||
        posterPlan.fields.isStructuredAcademy)
  );
  const startedAt = Date.now();
  let didReencode = false;
  let didRefreshAuth = false;
  let attemptSuffix = "";
  let currentAttemptSeed = effectiveSeed;
  let nextWaitOverrideMs: number | null = null;
  let lastInterimPreview: (ImageClientRequestResult & { ok: true }) | null = null;
  let didEmitInterim = false;
  let lastHttpStatus: number | undefined;
  let lastErrorCode: string | undefined;
  let lastErrorMessage: string | undefined;
  let lastProvider: string | undefined;

  const buildUniversalLocalCreationSuccess = async (options?: {
    isInterimPreview?: boolean;
  }): Promise<ImageClientRequestResult & { ok: true }> => {
    const isInterim = Boolean(options?.isInterimPreview);
    if (allowStructuredTemplateFallback && posterPlan) {
      const canvasUrl = await renderPosterCanvas(posterPlan, null).catch(() => "");
      const templateUrl = canvasUrl || buildDeterministicPosterDataUrl(posterPlan);
      const mimeType = templateUrl.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png";
      return {
        ok: true,
        dataUrl: templateUrl,
        mimeType,
        prompt: prompt.trim(),
        aspectRatio: "4:5",
        width: POSTER_CANVAS_WIDTH,
        height: POSTER_CANVAS_HEIGHT,
        seed: currentAttemptSeed,
        edited: false,
        model: "deterministic-poster-template",
        provider: "poster-template",
        posterMode: true,
        fallbackUsed: true,
        canRegenerateWithAi: !isInterim,
        isInterimPreview: isInterim,
        idempotencyKey,
      };
    }
    const universal = buildUniversalDeterministicFallbackDataUrl({
      prompt: prompt.trim(),
      aspectRatio: effectiveAspectRatio,
      width: resolvedDims.width,
      height: resolvedDims.height,
      sizePreset,
      seed: currentAttemptSeed,
    });
    return {
      ok: true,
      dataUrl: universal.dataUrl,
      mimeType: universal.mimeType,
      prompt: prompt.trim(),
      aspectRatio: universal.aspectRatio,
      width: universal.width,
      height: universal.height,
      seed: currentAttemptSeed,
      edited: false,
      model: "deterministic-poster-template",
      provider: "poster-template",
      posterMode: Boolean(posterPlan),
      fallbackUsed: true,
      canRegenerateWithAi: !isInterim,
      isInterimPreview: isInterim,
      idempotencyKey,
    };
  };

  const emitInterimAndScheduleRetry = async (
    attempt: number,
    explicitRetryAfterMs: number | null,
    overridePreview?: ImageClientRequestResult & { ok: true }
  ): Promise<void> => {
    const interim =
      overridePreview ??
      lastInterimPreview ??
      (await buildUniversalLocalCreationSuccess({ isInterimPreview: true }));
    lastInterimPreview = {
      ...interim,
      isInterimPreview: true,
      canRegenerateWithAi: false,
    };
    if (!didEmitInterim && onInterimImage) {
      didEmitInterim = true;
      onInterimImage(lastInterimPreview);
    }
    onStatus?.("Generating professional 3D image…");
    currentAttemptSeed = rotateRetrySeed(effectiveSeed, attempt + 1);
    attemptSuffix = `:ai_retry_${attempt + 1}`;
    nextWaitOverrideMs = explicitRetryAfterMs;
  };

  const finalizeFallbackResult = async (): Promise<ImageClientRequestResult> => {
    if (cvPosterRequest) {
      return {
        ok: false,
        aborted: false,
        error:
          lastErrorMessage ||
          "I couldn't verify the CV details. Please try again with a clearer image or typed details.",
        idempotencyKey,
        provider: lastProvider,
        httpStatus: lastHttpStatus,
        errorCode: lastErrorCode,
        seed: effectiveSeed,
      };
    }
    if (lastInterimPreview) {
      return {
        ...lastInterimPreview,
        isInterimPreview: false,
        canRegenerateWithAi: true,
      };
    }
    return buildUniversalLocalCreationSuccess();
  };

  onStatus?.(
    cvPosterRequest
      ? "Reading your CV details and building the poster..."
      : isEdit
        ? "Editing your image..."
        : "Creating your image..."
  );

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal?.aborted) {
      return { ok: false, aborted: true, error: "", idempotencyKey };
    }

    const elapsed = Date.now() - startedAt;
    const remaining = totalBudgetMs - elapsed;
    if (attempt > 0 && remaining <= 1_500) {
      break;
    }

    if (attempt > 0) {
      if (!didEmitInterim) {
        onStatus?.(isEdit ? "Still working on your edit..." : "Generating professional 3D image…");
      }
      const computedWait =
        nextWaitOverrideMs !== null
          ? nextWaitOverrideMs
          : computeClientBackoffMs(attempt - 1, baseDelayMs, randomFn);
      nextWaitOverrideMs = null;
      const waitMs = Math.min(computedWait, Math.max(0, remaining - 1_500));
      if (waitMs > 0) {
        await sleepFn(waitMs);
      }
      if (signal?.aborted) {
        return { ok: false, aborted: true, error: "", idempotencyKey };
      }
    }

    const attemptController = new AbortController();
    const onParentAbort = () => attemptController.abort();
    signal?.addEventListener("abort", onParentAbort, { once: true });
    const timeoutMs = Math.max(1_500, Math.min(attemptTimeoutMs, totalBudgetMs - (Date.now() - startedAt)));
    const timeoutId = setTimeout(() => attemptController.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;

      const resp = await fetchFn("/api/image", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers,
        signal: attemptController.signal,
        body: JSON.stringify({
          prompt: effectivePrompt.trim(),
          originalPrompt: prompt.trim(), exactPrompt: prompt.trim(), exactDuplicate: true, noExtraAccessories: true,
          aspectRatio: effectiveAspectRatio,
          width: resolvedDims.width,
          height: resolvedDims.height,
          ...(sizePreset ? { sizePreset } : {}),
          seed: currentAttemptSeed,
          ...(preferFree ? { preferFree: true } : {}),
          sourceImageDataUrl: currentSourceDataUrl,
          editMode,
          ...(posterPlan ? { posterMode: true } : {}),
          idempotencyKey: `${idempotencyKey}${attemptSuffix}`,
        }),
      });

      lastHttpStatus = resp.status;
      const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      const retryAfterMs = parseClientRetryAfterMs(resp, data);
      if (typeof data?.code === "string" && data.code.trim()) {
        lastErrorCode = data.code.trim();
      }
      if (typeof data?.error === "string" && data.error.trim()) {
        lastErrorMessage = data.error.trim();
      }
      if (typeof data?.provider === "string" && data.provider.trim()) {
        lastProvider = data.provider.trim();
      }
      if (typeof data?.providerStatus === "number" && data.providerStatus > 0) {
        lastHttpStatus = data.providerStatus;
      }

      if (signal?.aborted) {
        return { ok: false, aborted: true, error: "", idempotencyKey };
      }

      if (resp.status === 401 || data?.loginRequired) {
        if (isSignedIn && refreshSessionFn && !didRefreshAuth) {
          didRefreshAuth = true;
          onStatus?.("Refreshing session...");
          await Promise.resolve(refreshSessionFn()).catch(() => {});
          continue;
        }
        return {
          ok: false,
          aborted: false,
          loginRequired: true,
          error: String(data?.error || data?.message || "Please sign in with Google to continue."),
          idempotencyKey,
        };
      }

      // If uploaded photo was still too large or unsupported format for backend,
      // automatically re-encode tighter in browser and retry without exposing an error.
      if (
        (resp.status === 413 ||
          data?.code === "IMAGE_TOO_LARGE" ||
          data?.code === "UNSUPPORTED_IMAGE_FORMAT") &&
        currentSourceDataUrl &&
        !didReencode
      ) {
        didReencode = true;
        onStatus?.("Optimizing image for editing...");
        try {
          const smaller = await reencodeFn(currentSourceDataUrl);
          if (smaller?.dataUrl) {
            currentSourceDataUrl = smaller.dataUrl;
            attemptSuffix = ":reencoded";
            continue;
          }
        } catch {
          // If client re-encode fails, surface clear validation error below.
        }
      }

      if (cvPosterRequest && !resp.ok) {
        return finalizeFallbackResult();
      }

      if (resp.ok && typeof data.dataUrl === "string" && data.dataUrl) {
        const isServerTemplate =
          data.provider === "poster-template" ||
          String(data.mimeType || "").toLowerCase() === "image/svg+xml";
        let rawDataUrl = String(data.dataUrl);
        let rawMime = typeof data.mimeType === "string" ? data.mimeType : "image/png";
        let resolvedProvider = typeof data.provider === "string" ? data.provider : undefined;
        let resolvedModel = typeof data.model === "string" ? data.model : undefined;
        const targetW = typeof data.width === "number" ? data.width : resolvedDims.width;
        const targetH = typeof data.height === "number" ? data.height : resolvedDims.height;

        // Reject any silent stock/catalog URL, malformed MIME, or empty image before display!
        const validation = validateGeneratedImagePayload({
          dataUrl: rawDataUrl,
          mimeType: rawMime,
          provider: resolvedProvider,
          allowTemplate: isServerTemplate,
        });
        if (!validation.ok) {
          if (cvPosterRequest) {
            return {
              ok: false,
              aborted: false,
              error: "The CV poster could not be validated. Please retry with a clear image.",
              idempotencyKey,
              provider: resolvedProvider,
              httpStatus: lastHttpStatus,
              errorCode: validation.reason,
            };
          }
          if (!isEdit) {
            return buildUniversalLocalCreationSuccess();
          }
          return {
            ok: false,
            aborted: false,
            error: buildClientImageFailureMessage(prompt, isEdit),
            idempotencyKey,
            provider: resolvedProvider,
            httpStatus: lastHttpStatus,
            errorCode: validation.reason,
            seed: typeof data.seed === "number" ? data.seed : effectiveSeed,
          };
        }

        // Post-process every free Pollinations image: strip bottom 10% watermark strip
        // and cover-crop to exact target dimensions BEFORE overlay, display, Library, or download.
        if (!isServerTemplate) {
          const cleanRes = await ensureWatermarkFreeImageDataUrl({
            dataUrl: rawDataUrl,
            mimeType: rawMime,
            provider: resolvedProvider,
            model: resolvedModel,
            aspectRatio: effectiveAspectRatio,
            width: targetW,
            height: targetH,
            prompt,
            isEdit,
            posterPlan,
          });
          if (!cleanRes.ok) {
            if (cvPosterRequest) {
              return {
                ok: false,
                aborted: false,
                error: "The CV poster image could not be processed. Please retry.",
                idempotencyKey,
                provider: resolvedProvider,
                httpStatus: lastHttpStatus,
                errorCode: "CV_POSTER_PROCESSING_FAILED",
              };
            }
            if (!isEdit) {
              return buildUniversalLocalCreationSuccess();
            }
            return {
              ok: false,
              aborted: false,
              error: buildClientImageFailureMessage(prompt, isEdit),
              idempotencyKey,
              provider: resolvedProvider,
              httpStatus: lastHttpStatus,
              errorCode: "WATERMARK_CROP_FAILED",
              seed: typeof data.seed === "number" ? data.seed : effectiveSeed,
            };
          }
          rawDataUrl = cleanRes.dataUrl;
          rawMime = cleanRes.mimeType;
          resolvedProvider = cleanRes.provider ?? resolvedProvider;
          resolvedModel = cleanRes.model ?? resolvedModel;
        }

        let renderedDataUrl = rawDataUrl;
        let renderedMime = rawMime;
        const usedDeterministicProvider =
          isServerTemplate || resolvedProvider === "poster-template";
        if (posterPlan) {
          if (usedDeterministicProvider) {
            if (allowStructuredTemplateFallback) {
              const canvasUrl = await renderPosterCanvas(posterPlan, null).catch(() => "");
              if (canvasUrl) {
                renderedDataUrl = canvasUrl;
                renderedMime = canvasUrl.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png";
              }
            } else {
              // Guarantee verbatim overlay text (e.g. "Meri Cycle", quoted logo text)
              const localFallback = buildUniversalDeterministicFallbackDataUrl({
                prompt: prompt.trim(),
                aspectRatio: effectiveAspectRatio,
                width: resolvedDims.width,
                height: resolvedDims.height,
                sizePreset,
                seed: currentAttemptSeed,
              });
              renderedDataUrl = localFallback.dataUrl;
              renderedMime = localFallback.mimeType;
            }
          } else {
            renderedDataUrl = await applyPosterTextOverlay(rawDataUrl, posterPlan).catch(
              () => rawDataUrl
            );
            renderedMime = renderedDataUrl.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png";
          }
        }

        const candidateResult: ImageClientRequestResult & { ok: true } = {
          ok: true,
          dataUrl: renderedDataUrl,
          mimeType: renderedMime,
          prompt: String(data.prompt || prompt.trim()),
          aspectRatio: posterPlan ? effectiveAspectRatio : String(data.aspectRatio || effectiveAspectRatio),
          width: targetW,
          height: targetH,
          seed: typeof data.seed === "number" ? data.seed : currentAttemptSeed,
          edited: Boolean(data.edited ?? isEdit),
          model: resolvedModel,
          provider: resolvedProvider,
          keySlot: typeof data.keySlot === "number" ? data.keySlot : undefined,
          posterMode: Boolean(posterPlan || data.posterMode),
          fallbackUsed: Boolean(data.fallbackUsed || usedDeterministicProvider),
          canRegenerateWithAi:
            Boolean(data.canRegenerateWithAi) || resolvedProvider === "poster-template",
          isInterimPreview: false,
          credits: typeof data.credits === "number" ? data.credits : undefined,
          idempotencyKey,
          httpStatus: resp.status,
        };

        const canRetryForAiUpgrade =
          !cvPosterRequest &&
          !isEdit &&
          usedDeterministicProvider &&
          attempt + 1 < maxAttempts &&
          totalBudgetMs - (Date.now() - startedAt) > 1_500;

        if (canRetryForAiUpgrade) {
          await emitInterimAndScheduleRetry(attempt, retryAfterMs, candidateResult);
          continue;
        }

        return candidateResult;
      }

      if (!isEdit && (data?.posterFallbackDisabled || data?.code === "POSTER_GEMINI_UNAVAILABLE")) {
        if (cvPosterRequest) return finalizeFallbackResult();
        if (attempt + 1 < maxAttempts && totalBudgetMs - (Date.now() - startedAt) > 1_500) {
          await emitInterimAndScheduleRetry(attempt, retryAfterMs);
          continue;
        }
        return finalizeFallbackResult();
      }

      const isTransient =
        TRANSIENT_HTTP_STATUSES.has(resp.status) ||
        resp.status === 402 ||
        resp.status >= 500 ||
        (resp.ok && (!data.dataUrl || typeof data.dataUrl !== "string")) ||
        Boolean(data?.retryable);

      if (!isTransient) {
        if (!isEdit && !cvPosterRequest) {
          if (attempt + 1 < maxAttempts && totalBudgetMs - (Date.now() - startedAt) > 1_500) {
            await emitInterimAndScheduleRetry(attempt, retryAfterMs);
            continue;
          }
          return finalizeFallbackResult();
        }
        return {
          ok: false,
          aborted: false,
          error:
            typeof data?.error === "string" && data.error.trim()
              ? data.error
              : buildClientImageFailureMessage(prompt, isEdit),
          idempotencyKey,
          provider: lastProvider,
          httpStatus: lastHttpStatus,
          errorCode: lastErrorCode,
          seed: effectiveSeed,
        };
      }

      if (!isEdit && !cvPosterRequest && attempt + 1 < maxAttempts && totalBudgetMs - (Date.now() - startedAt) > 1_500) {
        await emitInterimAndScheduleRetry(attempt, retryAfterMs);
      }
    } catch {
      if (signal?.aborted) {
        return { ok: false, aborted: true, error: "", idempotencyKey };
      }
      if (!isEdit && !cvPosterRequest && attempt + 1 < maxAttempts && totalBudgetMs - (Date.now() - startedAt) > 1_500) {
        await emitInterimAndScheduleRetry(attempt, null);
      }
      // Network error or timeout — auto-retry cleanly on next attempt inside budget.
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onParentAbort);
    }
  }

  // Final deterministic visual fallback guarantees every non-edit creation succeeds cleanly.
  if (!isEdit && !signal?.aborted) {
    return finalizeFallbackResult();
  }

  return {
    ok: false,
    aborted: Boolean(signal?.aborted),
    error: signal?.aborted ? "" : buildClientImageFailureMessage(prompt, isEdit),
    idempotencyKey,
    provider: lastProvider,
    httpStatus: lastHttpStatus,
    errorCode: lastErrorCode,
    seed: effectiveSeed,
  };
}
