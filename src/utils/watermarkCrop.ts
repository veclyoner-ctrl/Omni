import {
  DETERMINISTIC_TEMPLATE_MODEL,
  DETERMINISTIC_TEMPLATE_PROVIDER,
  POLLINATIONS_BACKGROUND_MODELS,
  POLLINATIONS_BACKGROUND_PROVIDER,
} from "./modelConfig.ts";
import {
  computeWatermarkCropRect,
  isPollinationsProvider,
  resolvePosterDimensions,
  WATERMARK_CROP_BOTTOM_FRACTION,
} from "./freePosterCatalog.ts";
import {
  buildDeterministicPosterDataUrl,
  buildUniversalDeterministicFallbackDataUrl,
  renderPosterCanvas,
  type PosterTextPlan,
} from "./posterTextOverlay.ts";

export interface CropWatermarkOptions {
  bottomCropFraction?: number;
  timeoutMs?: number;
  // Optional hooks for unit testing in Node
  createImage?: () => HTMLImageElement;
  createCanvas?: (width: number, height: number) => HTMLCanvasElement;
}

/**
 * Loads an image onto a canvas, strips at least the bottom 10% attribution/watermark
 * strip (Pollinations logo), and cover-crops/resizes to the exact target dimensions.
 * Returns null if loading or canvas export fails (e.g. CORS taint) so the caller can
 * fall back rather than ever showing or saving a watermarked image.
 */
export async function cropPollinationsWatermarkOnCanvas(
  imageUrl: string,
  targetWidth: number,
  targetHeight: number,
  options: CropWatermarkOptions = {},
): Promise<string | null> {
  if (!imageUrl || imageUrl.startsWith("data:image/svg+xml")) {
    return null;
  }
  const hasDom = typeof document !== "undefined" && typeof Image !== "undefined";
  if (!hasDom && (!options.createImage || !options.createCanvas)) {
    return null;
  }

  const safeTargetW = Math.max(1, Math.round(targetWidth || 1080));
  const safeTargetH = Math.max(1, Math.round(targetHeight || 1350));
  const bottomCropFraction =
    options.bottomCropFraction ?? WATERMARK_CROP_BOTTOM_FRACTION;
  const timeoutMs = options.timeoutMs ?? 8_000;

  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const img = options.createImage ? options.createImage() : new Image();
    if (!imageUrl.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }

    const timer =
      typeof setTimeout === "function"
        ? setTimeout(() => finish(null), timeoutMs)
        : undefined;

    img.onload = () => {
      if (timer) clearTimeout(timer);
      try {
        const srcW = img.naturalWidth || img.width || 0;
        const srcH = img.naturalHeight || img.height || 0;
        if (srcW < 2 || srcH < 2) {
          finish(null);
          return;
        }
        const rect = computeWatermarkCropRect(
          srcW,
          srcH,
          safeTargetW,
          safeTargetH,
          bottomCropFraction,
        );
        const canvas = options.createCanvas
          ? options.createCanvas(safeTargetW, safeTargetH)
          : document.createElement("canvas");
        canvas.width = rect.dw;
        canvas.height = rect.dh;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(
          img,
          rect.sx,
          rect.sy,
          rect.sw,
          rect.sh,
          rect.dx,
          rect.dy,
          rect.dw,
          rect.dh,
        );
        const out = canvas.toDataURL("image/png");
        if (!out || !out.startsWith("data:image/png;base64,")) {
          finish(null);
          return;
        }
        finish(out);
      } catch {
        // CORS taint or canvas failure — never return the watermarked source.
        finish(null);
      }
    };

    img.onerror = () => {
      if (timer) clearTimeout(timer);
      finish(null);
    };

    img.src = imageUrl;
  });
}

export interface EnsureWatermarkFreeParams {
  dataUrl: string;
  mimeType?: string;
  provider?: string | null;
  model?: string | null;
  aspectRatio?: string;
  width?: number;
  height?: number;
  prompt?: string;
  isEdit?: boolean;
  posterPlan?: PosterTextPlan | null;
  cropFn?: (
    url: string,
    targetWidth: number,
    targetHeight: number,
  ) => Promise<string | null>;
}

export interface EnsureWatermarkFreeResult {
  ok: boolean;
  dataUrl: string;
  mimeType: string;
  provider?: string;
  model?: string;
  width: number;
  height: number;
  watermarkCropped: boolean;
  fallbackUsed: boolean;
}

/**
 * Guarantees no Pollinations watermark ever reaches display, Library, poster
 * overlay, or Download PNG. If cropping fails, falls back to a verified Unsplash
 * scenic photo or deterministic local poster template — never the watermarked image.
 */
export async function ensureWatermarkFreeImageDataUrl(
  params: EnsureWatermarkFreeParams,
): Promise<EnsureWatermarkFreeResult> {
  const dims = resolvePosterDimensions({
    aspectRatio: params.aspectRatio,
    width: params.width,
    height: params.height,
  });
  const incomingMime = params.mimeType || "image/png";

  if (!isPollinationsProvider(params.provider, params.model, params.dataUrl)) {
    return {
      ok: true,
      dataUrl: params.dataUrl,
      mimeType: incomingMime,
      provider: params.provider || undefined,
      model: params.model || undefined,
      width: dims.width,
      height: dims.height,
      watermarkCropped: false,
      fallbackUsed: false,
    };
  }

  const cropper = params.cropFn ?? cropPollinationsWatermarkOnCanvas;
  const croppedDataUrl = await cropper(params.dataUrl, dims.width, dims.height).catch(
    () => null,
  );
  if (croppedDataUrl) {
    return {
      ok: true,
      dataUrl: croppedDataUrl,
      mimeType: "image/png",
      provider: params.provider || POLLINATIONS_BACKGROUND_PROVIDER,
      model: params.model || POLLINATIONS_BACKGROUND_MODELS[0],
      width: dims.width,
      height: dims.height,
      watermarkCropped: true,
      fallbackUsed: false,
    };
  }

  // Canvas processing failed (e.g. CORS taint or non-DOM test runtime without canvas).
  // Never return a watermarked Pollinations URL or Unsplash stock image.
  if (
    params.posterPlan &&
    (params.posterPlan.fields.isFastFood || params.posterPlan.fields.isStructuredAcademy)
  ) {
    const templateUrl =
      (await renderPosterCanvas(params.posterPlan, null).catch(() => "")) ||
      buildDeterministicPosterDataUrl(params.posterPlan);
    return {
      ok: true,
      dataUrl: templateUrl,
      mimeType: templateUrl.startsWith("data:image/svg+xml")
        ? "image/svg+xml"
        : "image/png",
      provider: DETERMINISTIC_TEMPLATE_PROVIDER,
      model: DETERMINISTIC_TEMPLATE_MODEL,
      width: dims.width,
      height: dims.height,
      watermarkCropped: false,
      fallbackUsed: true,
    };
  }

  if (!params.isEdit) {
    const universal = buildUniversalDeterministicFallbackDataUrl({
      prompt: params.prompt || "",
      aspectRatio: params.aspectRatio,
      width: dims.width,
      height: dims.height,
    });
    return {
      ok: true,
      dataUrl: universal.dataUrl,
      mimeType: universal.mimeType,
      provider: DETERMINISTIC_TEMPLATE_PROVIDER,
      model: DETERMINISTIC_TEMPLATE_MODEL,
      width: universal.width,
      height: universal.height,
      watermarkCropped: false,
      fallbackUsed: true,
    };
  }

  return {
    ok: false,
    dataUrl: "",
    mimeType: "image/png",
    provider: params.provider || undefined,
    model: params.model || undefined,
    width: dims.width,
    height: dims.height,
    watermarkCropped: false,
    fallbackUsed: false,
  };
}
