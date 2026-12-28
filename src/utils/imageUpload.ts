export const DEFAULT_MAX_UPLOAD_DIMENSION = 1600;
export const DEFAULT_TARGET_IMAGE_BYTES = 2_400_000; // ~3.2 MB base64 JSON payload
export const MAX_RAW_PHOTO_READ_BYTES = 25 * 1024 * 1024; // 25 MB raw camera photo cap before downscale

const BACKEND_SUPPORTED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const RASTER_IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "bmp",
  "avif",
  "heic",
  "heif",
  "tif",
  "tiff",
  "ico",
]);

export function isRasterImageFile(fileName: string, mimeType: string): boolean {
  const mime = (mimeType || "").toLowerCase().split(";")[0].trim();
  if (mime === "image/svg+xml") return false;
  if (mime.startsWith("image/")) return true;
  const lowerName = (fileName || "").toLowerCase();
  const ext = lowerName.includes(".") ? lowerName.split(".").pop() || "" : "";
  return RASTER_IMAGE_EXTENSIONS.has(ext);
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, "");
  if (!b64) return 0;
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number
): { width: number; height: number; scaled: boolean } {
  const safeW = Math.max(1, Math.round(width || 1));
  const safeH = Math.max(1, Math.round(height || 1));
  const maxSide = Math.max(safeW, safeH);
  if (maxSide <= maxDimension) {
    return { width: safeW, height: safeH, scaled: false };
  }
  const ratio = maxDimension / maxSide;
  return {
    width: Math.max(1, Math.round(safeW * ratio)),
    height: Math.max(1, Math.round(safeH * ratio)),
    scaled: true,
  };
}

export function needsImageNormalization(input: {
  mimeType: string;
  byteLength: number;
  width?: number;
  height?: number;
  targetBytes?: number;
  maxDimension?: number;
}): boolean {
  const mime = (input.mimeType || "").toLowerCase().split(";")[0].trim();
  if (!BACKEND_SUPPORTED_IMAGE_MIMES.has(mime)) return true;
  const maxBytes = input.targetBytes ?? DEFAULT_TARGET_IMAGE_BYTES;
  if (input.byteLength > maxBytes) return true;
  const maxDim = input.maxDimension ?? DEFAULT_MAX_UPLOAD_DIMENSION;
  if (
    typeof input.width === "number" &&
    typeof input.height === "number" &&
    Math.max(input.width, input.height) > maxDim
  ) {
    return true;
  }
  return false;
}

export interface NormalizedImageOutput {
  dataUrl: string;
  mimeType: string;
  byteLength: number;
  width?: number;
  height?: number;
  wasNormalized: boolean;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Could not read image."));
    reader.readAsDataURL(blob);
  });
}

async function decodeBlobToBitmapOrImage(
  blob: Blob
): Promise<{
  width: number;
  height: number;
  drawToCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToCanvas: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // ignore
          }
        },
      };
    } catch {
      // Fall through to Image() decoder
    }
  }

  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width || 1;
      const height = img.naturalHeight || img.height || 1;
      resolve({
        width,
        height,
        drawToCanvas: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Unsupported or unreadable image format."));
    };
    img.src = url;
  });
}

async function encodeDecodedImageToBudget(
  decoded: {
    width: number;
    height: number;
    drawToCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  },
  preferredMime: string,
  maxDimension: number,
  targetBytes: number
): Promise<{ dataUrl: string; mimeType: string; width: number; height: number; byteLength: number }> {
  const initialDims = computeScaledDimensions(decoded.width, decoded.height, maxDimension);
  let targetW = initialDims.width;
  let targetH = initialDims.height;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Image canvas is unavailable.");
  }

  const encodePass = (w: number, h: number, mime: string, quality?: number): string => {
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    if (mime === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
    }
    decoded.drawToCanvas(ctx, w, h);
    return quality !== undefined ? canvas.toDataURL(mime, quality) : canvas.toDataURL(mime);
  };

  // Preserve PNG if source is PNG and fits within budget; otherwise convert cleanly to JPEG.
  if (preferredMime === "image/png") {
    const pngUrl = encodePass(targetW, targetH, "image/png");
    const pngBytes = estimateDataUrlBytes(pngUrl);
    if (pngBytes > 0 && pngBytes <= targetBytes) {
      return { dataUrl: pngUrl, mimeType: "image/png", width: targetW, height: targetH, byteLength: pngBytes };
    }
  }

  const outputMime = preferredMime === "image/webp" ? "image/webp" : "image/jpeg";
  const qualities = [0.88, 0.78, 0.66, 0.54];
  let bestUrl = "";
  let bestBytes = Infinity;

  for (let scaleStep = 0; scaleStep < 3; scaleStep++) {
    for (const q of qualities) {
      const candidate = encodePass(targetW, targetH, outputMime, q);
      const bytes = estimateDataUrlBytes(candidate);
      if (bytes > 0 && bytes < bestBytes) {
        bestUrl = candidate;
        bestBytes = bytes;
      }
      if (bytes > 0 && bytes <= targetBytes) {
        return { dataUrl: candidate, mimeType: outputMime, width: targetW, height: targetH, byteLength: bytes };
      }
    }
    targetW = Math.max(256, Math.round(targetW * 0.75));
    targetH = Math.max(256, Math.round(targetH * 0.75));
  }

  if (!bestUrl) {
    throw new Error("Could not encode image.");
  }
  return {
    dataUrl: bestUrl,
    mimeType: outputMime,
    width: targetW,
    height: targetH,
    byteLength: bestBytes,
  };
}

export async function normalizeImageFile(
  file: File,
  options?: {
    maxDimension?: number;
    targetBytes?: number;
  }
): Promise<NormalizedImageOutput> {
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_UPLOAD_DIMENSION;
  const targetBytes = options?.targetBytes ?? DEFAULT_TARGET_IMAGE_BYTES;
  const sourceMime = (file.type || "").toLowerCase().split(";")[0].trim();

  if (typeof document === "undefined") {
    const rawUrl = await readBlobAsDataUrl(file);
    return {
      dataUrl: rawUrl,
      mimeType: sourceMime || "image/jpeg",
      byteLength: estimateDataUrlBytes(rawUrl) || file.size,
      wasNormalized: false,
    };
  }

  const decoded = await decodeBlobToBitmapOrImage(file);
  try {
    const shouldNormalize = needsImageNormalization({
      mimeType: sourceMime,
      byteLength: file.size,
      width: decoded.width,
      height: decoded.height,
      targetBytes,
      maxDimension,
    });

    if (!shouldNormalize) {
      const rawUrl = await readBlobAsDataUrl(file);
      const bytes = estimateDataUrlBytes(rawUrl) || file.size;
      if (bytes <= targetBytes) {
        return {
          dataUrl: rawUrl,
          mimeType: sourceMime,
          byteLength: bytes,
          width: decoded.width,
          height: decoded.height,
          wasNormalized: false,
        };
      }
    }

    const encoded = await encodeDecodedImageToBudget(decoded, sourceMime, maxDimension, targetBytes);
    return {
      ...encoded,
      wasNormalized: true,
    };
  } finally {
    decoded.cleanup();
  }
}

export async function reencodeDataUrlTighter(
  dataUrl: string,
  options?: {
    maxDimension?: number;
    targetBytes?: number;
  }
): Promise<NormalizedImageOutput> {
  const maxDimension = options?.maxDimension ?? 1024;
  const targetBytes = options?.targetBytes ?? 900_000;
  if (typeof document === "undefined" || typeof fetch === "undefined") {
    return {
      dataUrl,
      mimeType: "image/jpeg",
      byteLength: estimateDataUrlBytes(dataUrl),
      wasNormalized: false,
    };
  }

  const resp = await fetch(dataUrl);
  const blob = await resp.blob();
  const decoded = await decodeBlobToBitmapOrImage(blob);
  try {
    const encoded = await encodeDecodedImageToBudget(decoded, "image/jpeg", maxDimension, targetBytes);
    return {
      ...encoded,
      wasNormalized: true,
    };
  } finally {
    decoded.cleanup();
  }
}
