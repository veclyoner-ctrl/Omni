import React, { useEffect, useRef, useState } from "react";
import { Download, Bookmark, Check, Upload, X, RotateCw } from "lucide-react";
import type { LibraryItem, UserProfile } from "../types";
import {
  buildUnderspecifiedVisualReply,
  isUnderspecifiedVisualRequest,
  type ImageLimitState,
} from "../utils/imageLimit";
import type { ActiveLimitPill } from "../utils/allowances";
import type { StreamAllowanceSnapshot } from "../utils/chatStream";
import { downloadImageDataUrl } from "../utils/imageDownload";
import { requestImageWithAutoRetry } from "../utils/imageRequestClient";
import {
  isRasterImageFile,
  MAX_RAW_PHOTO_READ_BYTES,
  normalizeImageFile,
} from "../utils/imageUpload";
import { GoogleGIcon } from "./OmniLogo";

interface ImagesViewProps {
  user: UserProfile | null;
  idToken: string | null;
  onRequireAuth: (reason: string) => void;
  onRefreshToken?: () => void;
  onSaveToLibrary: (item: LibraryItem) => void;
  onCreditsUpdated: (credits: number) => void;
  onImageLimitHit?: (state: ImageLimitState) => void;
  onAllowanceUpdated?: (snapshot: StreamAllowanceSnapshot) => void;
  imageLimit?: ImageLimitState | null;
  activeLimitPill?: ActiveLimitPill | null;
  onImageLimitExpired?: () => void;
  onLimitPillExpired?: () => void;
  initialPreset?: string | null;
  onClearInitialPreset?: () => void;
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
  onRefreshToken,
  onSaveToLibrary,
  onCreditsUpdated,
  initialPreset = null,
  onClearInitialPreset,
}: ImagesViewProps) {
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [editMode, setEditMode] = useState("background");
  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [preparingUpload, setPreparingUpload] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [notice, setNotice] = useState("");
  const [canRetry, setCanRetry] = useState(false);
  const [result, setResult] = useState<ResultImage | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!initialPreset) return;
    const preset = PRESETS.find((p) => p.id === initialPreset.toLowerCase());
    if (preset) {
      setMode("create");
      setAspectRatio(preset.ratio);
      setPrompt((prev) => (prev.trim() ? prev : preset.hint));
    }
    onClearInitialPreset?.();
  }, [initialPreset, onClearInitialPreset]);

  const handleUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!isRasterImageFile(file.name, file.type)) {
      setNotice("Please choose a photo file (JPEG, PNG, WebP, GIF, BMP, or AVIF).");
      return;
    }
    if (file.size > MAX_RAW_PHOTO_READ_BYTES) {
      setNotice("That photo is over 25 MB. Please pick a smaller image.");
      return;
    }
    setNotice("");
    setCanRetry(false);
    setPreparingUpload(true);
    try {
      const normalized = await normalizeImageFile(file);
      setSourceImage(normalized.dataUrl);
    } catch {
      setNotice("Could not prepare this photo. Please try a JPEG, PNG, or WebP image.");
    } finally {
      setPreparingUpload(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    inFlightRef.current = false;
    setLoading(false);
    setStatusText("");
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || loading || preparingUpload) return;
    if (!user) {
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
    if (mode === "create" && isUnderspecifiedVisualRequest(prompt.trim(), false)) {
      setCanRetry(false);
      setNotice(buildUnderspecifiedVisualReply(prompt.trim()));
      return;
    }

    inFlightRef.current = true;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setNotice("");
    setCanRetry(false);
    setLoading(true);
    setStatusText(mode === "edit" ? "Editing your image..." : "Creating your image...");

    try {
      const response = await requestImageWithAutoRetry({
        prompt: prompt.trim(),
        aspectRatio,
        sourceImageDataUrl: mode === "edit" ? sourceImage : null,
        editMode: mode === "edit" ? editMode : "",
        isSignedIn: Boolean(user),
        idToken,
        signal: controller.signal,
        onStatus: (nextStatus) => {
          if (!controller.signal.aborted) {
            setStatusText(nextStatus);
          }
        },
        refreshSessionFn: () => {
          onRefreshToken?.();
        },
      });

      if (!response.ok) {
        if (response.aborted) {
          return;
        }
        if (response.loginRequired && !user) {
          onRequireAuth(response.error || "Please sign in with Google to create or edit images.");
          return;
        }
        setNotice(response.error);
        setCanRetry(true);
        return;
      }

      setCanRetry(false);
      setNotice("");
      setResult({
        dataUrl: response.dataUrl,
        prompt: response.prompt,
        aspectRatio: response.aspectRatio,
        saved: true,
      });
      onSaveToLibrary({
        id: `img-${response.idempotencyKey}`,
        title: response.prompt.slice(0, 60) || "Omni image",
        type: "image",
        dataUrl: response.dataUrl,
        prompt: response.prompt,
        createdAt: Date.now(),
      });
      if (typeof response.credits === "number") {
        onCreditsUpdated(response.credits);
      }
    } finally {
      inFlightRef.current = false;
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setLoading(false);
      setStatusText("");
    }
  };

  const handleDownload = () => {
    if (!result) return;
    void downloadImageDataUrl(result.dataUrl, `omni-${mode}-${Date.now()}`);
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
    <div className="flex-1 overflow-y-auto px-4 py-8">
      <div className="max-w-3xl mx-auto">
        <div className="mb-8">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Images
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Create clean designs or edit uploaded photos.
          </p>
        </div>

        {!user && (
          <div className="mb-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              Sign in with Google to generate and edit images.
            </p>
            <button
              type="button"
              onClick={() => onRequireAuth("Sign in with Google to create or edit images.")}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors cursor-pointer"
            >
              <GoogleGIcon className="w-3.5 h-3.5 bg-white rounded-full p-0.5 shrink-0" />
              <span>Continue with Google</span>
            </button>
          </div>
        )}

        <div className="inline-flex rounded-xl border border-zinc-200 dark:border-zinc-800 p-1 mb-6">
          <button
            type="button"
            onClick={() => setMode("create")}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              mode === "create"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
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
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            Edit Photo
          </button>
        </div>

        <form onSubmit={handleGenerate} className="space-y-5">
          {mode === "create" ? (
            <div>
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                Presets
              </div>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setAspectRatio(p.ratio);
                      setPrompt((prev) => (prev.trim() ? prev : p.hint));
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
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleUpload(e.target.files)}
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
                    disabled={loading}
                    onClick={() => setSourceImage(null)}
                    aria-label="Remove uploaded image"
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 disabled:opacity-50 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={preparingUpload}
                  onClick={() => {
                    if (!user) {
                      onRequireAuth("Sign in with Google to upload or edit photos.");
                      return;
                    }
                    fileRef.current?.click();
                  }}
                  className="w-full py-10 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <Upload className="w-5 h-5" />
                  <span className="text-sm font-medium">
                    {preparingUpload ? "Preparing photo..." : "Upload photo from gallery or device"}
                  </span>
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

            <div className="flex items-center gap-2">
              {loading && (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={loading || preparingUpload}
                className="px-5 py-2.5 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading
                  ? statusText || (mode === "edit" ? "Editing your image..." : "Creating your image...")
                  : mode === "create"
                  ? "Generate"
                  : "Apply edit"}
              </button>
            </div>
          </div>
        </form>

        {loading && statusText && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 flex items-center gap-2.5 text-sm text-zinc-600 dark:text-zinc-300 border border-zinc-200/70 dark:border-zinc-800 rounded-xl px-4 py-3 bg-zinc-50/70 dark:bg-zinc-900/50"
          >
            <span className="inline-block w-2 h-2 rounded-full bg-blue-500 animate-pulse shrink-0" />
            <span>{statusText}</span>
          </div>
        )}

        {!loading && notice && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 bg-zinc-50 dark:bg-zinc-900">
            <span>{notice}</span>
            {canRetry && (
              <button
                type="button"
                onClick={(e) => void handleGenerate(e as unknown as React.FormEvent)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shrink-0 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Try again</span>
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
              Images are saved automatically to your local Library.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
