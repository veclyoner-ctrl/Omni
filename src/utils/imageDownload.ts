import { computeWatermarkCropRect, isPollinationsProvider } from "./freePosterCatalog.ts";

function getExtensionFromDataUrl(dataUrl: string): string {
  const match = dataUrl.match(/^data:([^;]+);/i);
  const mime = (match?.[1] || "").toLowerCase();
  if (mime === "image/jpeg" || mime === "image/jpg") return "jpg";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  if (mime === "image/svg+xml") return "svg";
  return "png";
}

function triggerAnchorDownload(href: string, filename: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

async function rasterizeSvgDataUrlToPng(svgDataUrl: string): Promise<string | null> {
  if (typeof Image === "undefined" || typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 2000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const w = Math.max(1, img.naturalWidth || 1280);
        const h = Math.max(1, img.naturalHeight || 720);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = svgDataUrl;
  });
}

async function rasterizeRemoteImageToPng(url: string): Promise<string | null> {
  if (typeof Image === "undefined" || typeof document === "undefined") return null;
  const shouldCropWatermark = isPollinationsProvider(null, null, url);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const w = Math.max(1, img.naturalWidth || 1080);
        const h = Math.max(1, img.naturalHeight || 1350);
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        if (shouldCropWatermark) {
          const rect = computeWatermarkCropRect(w, h, w, Math.floor(h * 0.9));
          canvas.width = rect.dw;
          canvas.height = rect.dh;
          ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, rect.dw, rect.dh);
        } else {
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(img, 0, 0, w, h);
        }
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export async function downloadImageDataUrl(dataUrl: string, baseFilename = `omni-image-${Date.now()}`): Promise<void> {
  if (!dataUrl) return;
  const cleanBase = baseFilename.replace(/\.[a-z0-9]+$/i, "");
  if (dataUrl.startsWith("data:image/svg+xml")) {
    const pngDataUrl = await rasterizeSvgDataUrlToPng(dataUrl);
    if (pngDataUrl) {
      triggerAnchorDownload(pngDataUrl, `${cleanBase}.png`);
      return;
    }
    triggerAnchorDownload(dataUrl, `${cleanBase}.svg`);
    return;
  }
  if (/^https?:\/\//i.test(dataUrl)) {
    const pngDataUrl = await rasterizeRemoteImageToPng(dataUrl);
    if (pngDataUrl) {
      triggerAnchorDownload(pngDataUrl, `${cleanBase}.png`);
      return;
    }
    // Never silently download a raw uncropped Pollinations URL with watermark.
    if (isPollinationsProvider(null, null, dataUrl)) {
      return;
    }
    triggerAnchorDownload(dataUrl, `${cleanBase}.png`);
    return;
  }
  const ext = getExtensionFromDataUrl(dataUrl);
  triggerAnchorDownload(dataUrl, `${cleanBase}.${ext}`);
}
