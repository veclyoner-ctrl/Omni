import React, { useEffect, useRef, useState } from "react";
import { Download, Bookmark, Check, Upload, X, RotateCw } from "lucide-react";
import type { LibraryItem, UserProfile } from "../types";
import {
  formatCountdown,
  formatReturnTime,
  getVisibleLimitPill,
  type ImageLimitState,
} from "../utils/imageLimit";
import type { ActiveLimitPill } from "../utils/allowances";
import type { StreamAllowanceSnapshot } from "../utils/chatStream";
import { GoogleGIcon } from "./OmniLogo";

interface ImagesViewProps {
  user: UserProfile | null;
  idToken: string | null;
  onRequireAuth: (reason: string) => void;
  onSaveToLibrary: (item: LibraryItem) => void;
  onCreditsUpdated: (credits: number) => void;
  onImageLimitHit?: (state: ImageLimitState) => void;
  onAllowanceUpdated?: (snapshot: StreamAllowanceSnapshot) => void;
  imageLimit?: ImageLimitState | null;
  activeLimitPill?: ActiveLimitPill | null;
  onImageLimitExpired?: () => void;
  onLimitPillExpired?: () => void;
}

const PRESETS = [
  { id: "banner", label: "Banner", ratio: "16:9", hint: "Modern wide promotional banner for..." },
  { id: "poster", label: "Poster", ratio: "3:4", hint: "High-impact vertical event poster for..." },
  { id: "dp", label: "DP", ratio: "1:1", hint: "Clean studio portrait profile picture of..." },
  { id: "product", label: "Product", ratio: "4:3", hint: "Minimalist commercial studio photo of..." },
  { id: "certificate", label: "Certificate", ratio: "16:9", hint: "Elegant formal award certificate template..." },
  { id: "thumbnail", label: "Thumbnail", ratio: "16:9", hint: "Bold high-contrast YouTube thumbnail for..." },
];

const EDIT_MODES = [
  { id: "background", label: "Replace background" },
  { id: "outfit", label: "Change outfit" },
  { id: "beautify", label: "Beautify photo" },
  { id: "custom", label: "Custom edit" },
];

const RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4"];

interface ResultImage {
  dataUrl: string;
  prompt: string;
  aspectRatio: string;
  saved: boolean;
}

export function ImagesView({
  user,
  idToken,
  onRequireAuth,
  onSaveToLibrary,
  onCreditsUpdated,
  onImageLimitHit,
  onAllowanceUpdated,
  imageLimit = null,
  activeLimitPill = null,
  onImageLimitExpired,
  onLimitPillExpired,
}: ImagesViewProps) {
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [editMode, setEditMode] = useState("background");
  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [notice, setNotice] = useState("");
  const [canRetry, setCanRetry] = useState(false);
  const [result, setResult] = useState<ResultImage | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const fileRef = useRef<HTMLInputElement>(null);

  const visibleImagePill = user
    ? getVisibleLimitPill({
        surface: "images",
        activeLimitPill,
        imageLimit,
        chatRemaining: 200,
        now: nowTick,
      })
    : null;
  const activeImageUntil = visibleImagePill?.limitedUntil ?? null;

  useEffect(() => {
    if (!activeImageUntil) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowTick(current);
      if (current >= activeImageUntil) {
        window.clearInterval(id);
        onImageLimitExpired?.();
        onLimitPillExpired?.();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeImageUntil, onImageLimitExpired, onLimitPillExpired]);

  const handleUpload = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowedTypes.has(file.type.toLowerCase())) {
      setNotice("Please upload a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setNotice("Image must be 8 MB or smaller.");
      return;
    }
    setNotice("");
    const reader = new FileReader();
    reader.onerror = () => setNotice("Could not read this image. Please try another file.");
    reader.onload = () => {
      if (typeof reader.result === "string") setSourceImage(reader.result);
      else setNotice("Could not read this image. Please try another file.");
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !idToken) {
      onRequireAuth("Sign in with Google to create or edit images.");
      return;
    }
    if (!prompt.trim()) {
      setNotice("Please describe what you want to create or change.");
      return;
    }
    if (mode === "edit" && !sourceImage) {
      setNotice("Please upload an image to edit first.");
      return;
    }

    setNotice("");
    setCanRetry(false);
    setLoading(true);
    setStatusText(mode === "edit" ? "Editing image..." : "Creating image...");

    try {
      let resp: Response | null = null;
      let data: Record<string, unknown> = {};
      const controller = new AbortController();
      const requestTimeout = window.setTimeout(() => controller.abort(), 60_000);
      try {
        resp = await fetch("/api/image", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            prompt: prompt.trim(),
            aspectRatio,
            sourceImageDataUrl: mode === "edit" ? sourceImage : null,
            editMode: mode === "edit" ? editMode : "",
          }),
          signal: controller.signal,
        });
        data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      } catch (requestError) {
        if (requestError instanceof Error && requestError.name === "AbortError") {
          setNotice("Image generation timed out after 60 seconds. No long-running request is left in the page. Your prompt is kept — tap Retry.");
          setCanRetry(true);
          return;
        }
        throw requestError;
      } finally {
        window.clearTimeout(requestTimeout);
      }

      if (!resp) {
        setNotice("Image generation hit a temporary provider issue. Your prompt is kept — tap Retry.");
        setCanRetry(true);
        return;
      }
      if (resp.status === 401 || data?.loginRequired) {
        onRequireAuth(String(data?.error || data?.message || "Please sign in with Google to create or edit images."));
        return;
      }
      if (data?.providerQuotaLimited) {
        setNotice(String(data?.error || "Gemini image service is temporarily unavailable. Please try again later."));
        setCanRetry(false);
        return;
      }
      if (resp.status === 429 || data?.imageLimited) {
        if (data?.allowance && typeof data.allowance === "object") {
          onAllowanceUpdated?.(data.allowance as StreamAllowanceSnapshot);
        }
        if (data?.quotaExceeded) {
          setNotice(String(data?.error || "Your image allowance is exhausted. It will refill on your next 15-hour cycle."));
          setCanRetry(false);
          return;
        }
        const maxUntil = Date.now() + 15 * 60 * 60 * 1000;
        const limitedUntil =
          typeof data?.limitedUntil === "number" && Number.isFinite(data.limitedUntil)
            ? Math.min(data.limitedUntil, maxUntil)
            : maxUntil;
        onImageLimitHit?.({
          limitedUntil,
          isEstimated: Boolean(data?.isEstimated ?? true),
          reason: typeof data?.error === "string" ? data.error : undefined,
          errorStatus: data?.errorStatus != null ? String(data.errorStatus) : undefined,
          setAt: Date.now(),
        });
        setNotice(String(data?.error || "Generation hit a temporary provider quota limit. Your prompt is kept — tap Retry later."));
        setCanRetry(true);
        return;
      }
      if (!resp.ok || typeof data.dataUrl !== "string" || !data.dataUrl) {
        setNotice(String(data.error || "Image generation hit a temporary provider issue. Your prompt is kept — tap Retry."));
        setCanRetry(true);
      } else {
        if (data?.allowance && typeof data.allowance === "object") {
          onAllowanceUpdated?.(data.allowance as StreamAllowanceSnapshot);
        }
        setCanRetry(false);
        setResult({
          dataUrl: data.dataUrl,
          prompt: String(data.prompt || prompt.trim()),
          aspectRatio: String(data.aspectRatio || aspectRatio),
          saved: false,
        });
        if (typeof data.credits === "number") {
          onCreditsUpdated(data.credits);
        }
      }
    } catch {
      setNotice("Image generation hit a temporary provider issue. Your prompt is kept — tap Retry.");
      setCanRetry(true);
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const a = document.createElement("a");
    a.href = result.dataUrl;
    a.download = `omni-${mode}-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleSave = () => {
    if (!result || result.saved) return;
    onSaveToLibrary({
      id: crypto.randomUUID(),
      title: result.prompt.slice(0, 60) || "Omni image",
      type: "image",
      dataUrl: result.dataUrl,
      prompt: result.prompt,
      createdAt: Date.now(),
    });
    setResult({ ...result, saved: true });
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Images
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              Create banners, posters, DPs, products, certificates, thumbnails, or edit any photo.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {visibleImagePill && activeImageUntil && nowTick < activeImageUntil && (() => {
              const remainingMs = Math.min(15 * 60 * 60 * 1000, Math.max(0, activeImageUntil - nowTick));
              const { hhmmss } = formatCountdown(remainingMs);
              const returnFull = formatReturnTime(activeImageUntil);
              const a11yText = `Image refill countdown: ${hhmmss} remaining (refills at ${returnFull})`;
              return (
                <span
                  role="status"
                  aria-live="polite"
                  aria-label={a11yText}
                  title={a11yText}
                  className="inline-flex items-center justify-center rounded-full bg-black text-white px-3 py-1 text-xs font-medium tabular-nums tracking-tight shadow-xs select-none"
                >
                  {hhmmss}
                </span>
              );
            })()}
            {!user && (
              <button
                type="button"
                onClick={() => onRequireAuth("Sign in with Google to create or edit images.")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <GoogleGIcon className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" />
                <span>Continue with Google</span>
              </button>
            )}
          </div>
        </div>

        {/* Mode switch */}
        <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 mb-6">
          <button
            type="button"
            onClick={() => setMode("create")}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              mode === "create"
                ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setMode("edit")}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              mode === "edit"
                ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            Edit photo
          </button>
        </div>

        <form onSubmit={handleGenerate} className="space-y-5">
          {mode === "create" ? (
            <div>
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                Format
              </div>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setAspectRatio(p.ratio);
                      if (!prompt.trim()) setPrompt(`${p.hint} `);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleUpload(e.target.files)}
              />
              {sourceImage ? (
                <div className="relative inline-block">
                  <img
                    src={sourceImage}
                    alt="Source to edit"
                    className="max-h-56 rounded-2xl border border-zinc-200 dark:border-zinc-800 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setSourceImage(null)}
                    aria-label="Remove uploaded image"
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!user || !idToken) {
                      onRequireAuth("Sign in with Google to upload or edit photos.");
                      return;
                    }
                    fileRef.current?.click();
                  }}
                  className="w-full py-10 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
                >
                  <Upload className="w-5 h-5" />
                  <span className="text-sm font-medium">Upload photo from gallery or device</span>
                </button>
              )}

              <div className="flex flex-wrap gap-2">
                {EDIT_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setEditMode(m.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      editMode === m.id
                        ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                        : "border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="omni-image-prompt"
              className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2"
            >
              {mode === "create" ? "Describe your image" : "Describe your edit"}
            </label>
            <textarea
              id="omni-image-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                mode === "create"
                  ? "Studio product shot of a matte black wristwatch on warm stone, soft natural lighting..."
                  : editMode === "background"
                  ? "Modern sunlit office interior with soft bokeh..."
                  : editMode === "outfit"
                  ? "Tailored navy blue blazer and crisp white shirt..."
                  : "Clean natural lighting, balanced skin tones, sharp details..."
              }
              className="w-full rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 mr-1">Ratio</span>
              {RATIOS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspectRatio(r)}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                    aspectRatio === r
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? statusText || "Working..." : mode === "create" ? "Generate" : "Apply edit"}
            </button>
          </div>
        </form>

        {notice && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 bg-zinc-50 dark:bg-zinc-900">
            <span>{notice}</span>
            {canRetry && !loading && (
              <button
                type="button"
                onClick={(e) => void handleGenerate(e as unknown as React.FormEvent)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shrink-0 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {result && (
          <div className="mt-8 pt-6 border-t border-zinc-200 dark:border-zinc-800 animate-omni-in">
            <div className="rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 max-w-xl">
              <img
                src={result.dataUrl}
                alt={result.prompt}
                referrerPolicy="no-referrer"
                className="w-full h-auto object-contain"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </button>
              <button
                type="button"
                disabled={result.saved}
                onClick={handleSave}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {result.saved ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Saved to Library</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4" />
                    <span>Save to Library</span>
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              Images are not saved automatically. Tap Save to Library if you want to keep it.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
