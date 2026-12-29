import { reencodeDataUrlTighter } from "./imageUpload.ts";
import {
  matchScenicFallbackUrl,
  resolvePosterDimensions,
} from "./freePosterCatalog.ts";
import {
  applyPosterTextOverlay,
  buildDeterministicPosterDataUrl,
  extractPosterTextPlan,
  renderPosterCanvas,
} from "./posterTextOverlay.ts";
import { ensureWatermarkFreeImageDataUrl } from "./watermarkCrop.ts";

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
      credits?: number;
      idempotencyKey: string;
    }
  | {
      ok: false;
      aborted: boolean;
      loginRequired?: boolean;
      error: string;
      idempotencyKey: string;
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

const DEFAULT_SLEEP = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function requestImageWithAutoRetry(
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
    fetchFn = fetch,
    sleepFn = DEFAULT_SLEEP,
    randomFn = Math.random,
    refreshSessionFn,
    reencodeFn = reencodeDataUrlTighter,
  } = params;
  const posterPlan = !editMode && !params.sourceImageDataUrl ? extractPosterTextPlan(prompt) : null;
  const effectivePrompt = posterPlan ? posterPlan.backgroundPrompt : prompt;
  const effectiveAspectRatio =
    posterPlan && (!aspectRatio || aspectRatio === "1:1") && !/\b(16:9|9:16|1:1|3:4|4:3|4:5|2:3|3:2|21:9)\b/.test(prompt)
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
  const startedAt = Date.now();
  let didReencode = false;
  let didRefreshAuth = false;
  let attemptSuffix = "";

  onStatus?.(isEdit ? "Editing your image..." : "Creating your image...");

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
      onStatus?.(isEdit ? "Still working on your edit..." : "Still working on your image...");
      const waitMs = Math.min(
        computeClientBackoffMs(attempt - 1, baseDelayMs, randomFn),
        Math.max(0, remaining - 1_500)
      );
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
        headers,
        signal: attemptController.signal,
        body: JSON.stringify({
          prompt: effectivePrompt.trim(),
          aspectRatio: effectiveAspectRatio,
          width: resolvedDims.width,
          height: resolvedDims.height,
          ...(sizePreset ? { sizePreset } : {}),
          ...(typeof seed === "number" && Number.isFinite(seed) ? { seed: Math.abs(Math.floor(seed)) } : {}),
          ...(preferFree ? { preferFree: true } : {}),
          sourceImageDataUrl: currentSourceDataUrl,
          editMode,
          ...(posterPlan ? { posterMode: true } : {}),
          idempotencyKey: `${idempotencyKey}${attemptSuffix}`,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;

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
            posterPlan,
          });
          if (!cleanRes.ok) {
            return {
              ok: false,
              aborted: false,
              error: buildClientImageFailureMessage(prompt, isEdit),
              idempotencyKey,
            };
          }
          rawDataUrl = cleanRes.dataUrl;
          rawMime = cleanRes.mimeType;
          resolvedProvider = cleanRes.provider ?? resolvedProvider;
          resolvedModel = cleanRes.model ?? resolvedModel;
        }

        let renderedDataUrl = rawDataUrl;
        let renderedMime = rawMime;
        if (posterPlan) {
          if (isServerTemplate || resolvedProvider === "poster-template") {
            const canvasUrl = await renderPosterCanvas(posterPlan, null).catch(() => "");
            if (canvasUrl) {
              renderedDataUrl = canvasUrl;
              renderedMime = canvasUrl.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png";
            }
          } else {
            renderedDataUrl = await applyPosterTextOverlay(rawDataUrl, posterPlan).catch(
              () => rawDataUrl
            );
            renderedMime = renderedDataUrl.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png";
          }
        }
        return {
          ok: true,
          dataUrl: renderedDataUrl,
          mimeType: renderedMime,
          prompt: String(data.prompt || prompt.trim()),
          aspectRatio: posterPlan ? effectiveAspectRatio : String(data.aspectRatio || effectiveAspectRatio),
          width: targetW,
          height: targetH,
          seed: typeof data.seed === "number" ? data.seed : seed,
          edited: Boolean(data.edited ?? isEdit),
          model: resolvedModel,
          provider: resolvedProvider,
          keySlot: typeof data.keySlot === "number" ? data.keySlot : undefined,
          posterMode: Boolean(posterPlan || data.posterMode),
          credits: typeof data.credits === "number" ? data.credits : undefined,
          idempotencyKey,
        };
      }

      const buildLocalPosterSuccess = async (): Promise<ImageClientRequestResult | null> => {
        if (!posterPlan) return null;
        const canvasUrl = await renderPosterCanvas(posterPlan, null).catch(() => "");
        const templateUrl = canvasUrl || buildDeterministicPosterDataUrl(posterPlan);
        const mimeType = templateUrl.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png";
        return {
          ok: true,
          dataUrl: templateUrl,
          mimeType,
          prompt: prompt.trim(),
          aspectRatio: "4:5",
          edited: false,
          model: "deterministic-poster-template",
          provider: "poster-template",
          posterMode: true,
          idempotencyKey,
        };
      };

      // If Gemini failed on a poster (no free fallback allowed), immediately
      // render the deterministic 1080x1350 template on its built-in background.
      if (posterPlan && (data?.posterFallbackDisabled || data?.code === "POSTER_GEMINI_UNAVAILABLE")) {
        const posterRes = await buildLocalPosterSuccess();
        if (posterRes) return posterRes;
      }

      const isTransient =
        TRANSIENT_HTTP_STATUSES.has(resp.status) ||
        resp.status >= 500 ||
        (resp.ok && (!data.dataUrl || typeof data.dataUrl !== "string")) ||
        Boolean(data?.retryable);

      if (!isTransient) {
        if (posterPlan) {
          const posterRes = await buildLocalPosterSuccess();
          if (posterRes) return posterRes;
        }
        return {
          ok: false,
          aborted: false,
          error:
            typeof data?.error === "string" && data.error.trim()
              ? data.error
              : buildClientImageFailureMessage(prompt, isEdit),
          idempotencyKey,
        };
      }
    } catch {
      if (signal?.aborted) {
        return { ok: false, aborted: true, error: "", idempotencyKey };
      }
      // Network error or timeout — auto-retry cleanly on next attempt inside budget.
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onParentAbort);
    }
  }

  // Final deterministic template fallback for posters if all Gemini keys/attempts failed
  if (posterPlan && !signal?.aborted) {
    const canvasUrl = await renderPosterCanvas(posterPlan, null).catch(() => "");
    const templateUrl = canvasUrl || buildDeterministicPosterDataUrl(posterPlan);
    const mimeType = templateUrl.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png";
    return {
      ok: true,
      dataUrl: templateUrl,
      mimeType,
      prompt: prompt.trim(),
      aspectRatio: "4:5",
      edited: false,
      model: "deterministic-poster-template",
      provider: "poster-template",
      posterMode: true,
      idempotencyKey,
    };
  }

  // Final scenic Unsplash fallback if all remote providers fail for a scenic prompt
  if (!isEdit && !signal?.aborted) {
    const scenicUrl = matchScenicFallbackUrl(prompt);
    if (scenicUrl) {
      return {
        ok: true,
        dataUrl: scenicUrl,
        mimeType: "image/jpeg",
        prompt: prompt.trim(),
        aspectRatio: effectiveAspectRatio,
        width: resolvedDims.width,
        height: resolvedDims.height,
        seed,
        edited: false,
        model: "unsplash-scenic-fallback",
        provider: "unsplash-scenic",
        posterMode: false,
        idempotencyKey,
      };
    }
  }

  return {
    ok: false,
    aborted: Boolean(signal?.aborted),
    error: signal?.aborted ? "" : buildClientImageFailureMessage(prompt, isEdit),
    idempotencyKey,
  };
}
