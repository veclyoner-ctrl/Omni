import React, { useEffect, useRef, useState } from "react";
import { Upload, Play, Pause, Download, RotateCcw, Film, Loader2 } from "lucide-react";

type BgMode = "original" | "blur" | "solid" | "gradient" | "image";
type VideoFilter = "none" | "cinematic" | "vivid" | "warm" | "cool" | "bw" | "contrast";
type TextPosition = "top" | "center" | "bottom";

const FILTER_MAP: Record<VideoFilter, string> = {
  none: "none",
  cinematic: "contrast(1.12) saturate(0.88) brightness(0.96)",
  vivid: "saturate(1.38) contrast(1.06)",
  warm: "sepia(0.24) saturate(1.18) brightness(1.03)",
  cool: "hue-rotate(12deg) saturate(1.05) brightness(1.02)",
  bw: "grayscale(1) contrast(1.15)",
  contrast: "contrast(1.32) brightness(1.02)",
};

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [0, 200, 90];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function VideoStudio({ authToken, isSignedIn = false, onAllowanceUpdated, initialPrompt, onAutoGenerateHandled }: { authToken: string | null; isSignedIn?: boolean; onAllowanceUpdated?: (snapshot: { pool: "video"; remaining: number; limit: number; nextRefillAt?: number | null }) => void; initialPrompt?: string | null; onAutoGenerateHandled?: () => void }) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState("");
  const [duration, setDuration] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const [bgMode, setBgMode] = useState<BgMode>("original");
  const [bgColor, setBgColor] = useState("#0f172a");
  const [gradStart, setGradStart] = useState("#1d4ed8");
  const [gradEnd, setGradEnd] = useState("#7c3aed");
  const [bgImageUrl, setBgImageUrl] = useState<string | null>(null);
  const [keyColor, setKeyColor] = useState("#22c55e");
  const [keyTolerance, setKeyTolerance] = useState(95);

  const [filter, setFilter] = useState<VideoFilter>("none");
  const [overlayText, setOverlayText] = useState("");
  const [overlayPos, setOverlayPos] = useState<TextPosition>("bottom");
  const [overlayColor, setOverlayColor] = useState("#ffffff");

  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedUrl, setExportedUrl] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState("");
  const [generationPrompt, setGenerationPrompt] = useState("");
  const [generationDuration, setGenerationDuration] = useState("8s");
  const [generationAspectRatio, setGenerationAspectRatio] = useState("16:9");
  const [generationResolution, setGenerationResolution] = useState("720p");
  const [generationBusy, setGenerationBusy] = useState(false);
  const [videoJobToken, setVideoJobToken] = useState<string | null>(() => {
    try { return localStorage.getItem("omni_video_generation_job_v1"); } catch { return null; }
  });

  useEffect(() => {
    try {
      if (videoJobToken) localStorage.setItem("omni_video_generation_job_v1", videoJobToken);
      else localStorage.removeItem("omni_video_generation_job_v1");
    } catch { /* storage may be unavailable */ }
  }, [videoJobToken]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoGenerateHandledRef = useRef<string | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (bgImageUrl) URL.revokeObjectURL(bgImageUrl);
      if (exportedUrl) URL.revokeObjectURL(exportedUrl);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!bgImageUrl) {
      bgImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      bgImgRef.current = img;
    };
    img.src = bgImageUrl;
  }, [bgImageUrl]);

  const drawFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;

    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // 1. Background layer
    if (bgMode === "solid") {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);
    } else if (bgMode === "gradient") {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, gradStart);
      grad.addColorStop(1, gradEnd);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (bgMode === "image" && bgImgRef.current) {
      ctx.drawImage(bgImgRef.current, 0, 0, w, h);
    } else if (bgMode === "blur") {
      ctx.filter = "blur(18px)";
      ctx.drawImage(video, -20, -20, w + 40, h + 40);
      ctx.filter = "none";
    }

    // 2. Foreground video layer (chroma key when replacing background)
    const cssFilter = FILTER_MAP[filter] || "none";
    if (bgMode === "original") {
      ctx.filter = cssFilter;
      ctx.drawImage(video, 0, 0, w, h);
      ctx.filter = "none";
    } else {
      if (!scratchCanvasRef.current) {
        scratchCanvasRef.current = document.createElement("canvas");
      }
      const scratch = scratchCanvasRef.current;
      if (scratch.width !== w || scratch.height !== h) {
        scratch.width = w;
        scratch.height = h;
      }
      const sctx = scratch.getContext("2d", { willReadFrequently: true });
      if (sctx) {
        sctx.clearRect(0, 0, w, h);
        sctx.filter = cssFilter;
        sctx.drawImage(video, 0, 0, w, h);
        sctx.filter = "none";

        if (bgMode === "blur") {
          // Soft centered focus framing over blurred full backdrop
          const insetX = w * 0.08;
          const insetY = h * 0.08;
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(insetX, insetY, w - insetX * 2, h - insetY * 2, 18);
          ctx.clip();
          ctx.drawImage(scratch, insetX, insetY, w - insetX * 2, h - insetY * 2);
          ctx.restore();
        } else {
          const imgData = sctx.getImageData(0, 0, w, h);
          const d = imgData.data;
          const [kr, kg, kb] = parseHexToRgb(keyColor);
          const tolSq = keyTolerance * keyTolerance * 2.5;
          for (let i = 0; i < d.length; i += 4) {
            const dr = d[i] - kr;
            const dg = d[i + 1] - kg;
            const db = d[i + 2] - kb;
            const distSq = dr * dr + dg * dg + db * db;
            if (distSq < tolSq) {
              const fade = distSq < tolSq * 0.45 ? 0 : (distSq - tolSq * 0.45) / (tolSq * 0.55);
              d[i + 3] = Math.round(d[i + 3] * fade);
            }
          }
          sctx.putImageData(imgData, 0, 0);
          ctx.drawImage(scratch, 0, 0, w, h);
        }
      }
    }

    // 3. Text overlay
    const trimmedText = overlayText.trim();
    if (trimmedText) {
      const fontSize = Math.max(18, Math.round(h * 0.068));
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const y = overlayPos === "top" ? h * 0.14 : overlayPos === "center" ? h * 0.5 : h * 0.86;
      ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.12));
      ctx.strokeStyle = "rgba(0,0,0,0.65)";
      ctx.strokeText(trimmedText, w / 2, y, w * 0.9);
      ctx.fillStyle = overlayColor;
      ctx.fillText(trimmedText, w / 2, y, w * 0.9);
    }

    ctx.restore();
  };

  useEffect(() => {
    const loop = () => {
      const video = videoRef.current;
      if (video && !video.paused && !video.ended) {
        if (trimEnd > trimStart && video.currentTime >= trimEnd) {
          if (exporting) {
            video.pause();
          } else {
            video.currentTime = trimStart;
          }
        }
        drawFrame();
        if (exporting && trimEnd > trimStart) {
          const pct = Math.min(100, Math.round(((video.currentTime - trimStart) / (trimEnd - trimStart)) * 100));
          setExportProgress(Math.max(0, pct));
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgMode, bgColor, gradStart, gradEnd, keyColor, keyTolerance, filter, overlayText, overlayPos, overlayColor, trimStart, trimEnd, exporting]);

  useEffect(() => {
    drawFrame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgMode, bgColor, gradStart, gradEnd, keyColor, keyTolerance, filter, overlayText, overlayPos, overlayColor, videoUrl]);

  const handleVideoFile = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (exportedUrl) {
      URL.revokeObjectURL(exportedUrl);
      setExportedUrl(null);
    }
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    setVideoName(file.name);
    setStatusNote("");
    setIsPlaying(false);
  };

  const handleBgImageFile = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (bgImageUrl) URL.revokeObjectURL(bgImageUrl);
    setBgImageUrl(URL.createObjectURL(file));
    setBgMode("image");
  };

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const maxW = 720;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    canvas.width = Math.max(320, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(180, Math.round(video.videoHeight * scale));
    const dur = Number.isFinite(video.duration) ? video.duration : 0;
    setDuration(dur);
    setTrimStart(0);
    setTrimEnd(Number(dur.toFixed(1)));
    video.currentTime = 0;
    window.setTimeout(() => drawFrame(), 80);
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (video.currentTime < trimStart || video.currentTime >= trimEnd) {
        video.currentTime = trimStart;
      }
      void video.play();
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const installGeneratedVideo = async (dataUrl: string) => {
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    if (!blob.size || !blob.type.startsWith("video/")) throw new Error("Gemini returned an invalid video file.");
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (exportedUrl) {
      URL.revokeObjectURL(exportedUrl);
      setExportedUrl(null);
    }
    setVideoUrl(URL.createObjectURL(blob));
    setVideoName("Omni AI generated video.mp4");
    setStatusNote("AI video generated successfully. You can now preview, edit, or export it.");
    setIsPlaying(false);
  };

  const pollVideoJob = async (jobToken: string) => {
    if (!authToken) {
      setStatusNote("Please sign in with Google again to check this video.");
      return;
    }
    setGenerationBusy(true);
    setStatusNote("Gemini is generating your video. This can take a few minutes...");
    try {
      for (let attempt = 0; attempt < 24; attempt++) {
        if (attempt > 0) await new Promise((resolve) => window.setTimeout(resolve, 10_000));
        const response = await fetch("/api/video/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ action: "poll", jobToken }),
        });
        const data = await response.json().catch(() => ({})) as {
          status?: string;
          dataUrl?: string;
          error?: string;
          failed?: boolean;
          retryable?: boolean;
        };
        if (data.status === "completed" && typeof data.dataUrl === "string") {
          await installGeneratedVideo(data.dataUrl);
          setVideoJobToken(null);
          return;
        }
        if (data.failed || (!response.ok && !data.retryable)) {
          setVideoJobToken(null);
          setStatusNote(data.error || "Gemini could not complete this video.");
          return;
        }
        if (!response.ok && !data.retryable) {
          setStatusNote(data.error || "Could not check video generation status.");
          return;
        }
        setStatusNote("Gemini is still generating your video. Please wait...");
      }
      setStatusNote("Your video is still processing. Tap “Check status” to continue without starting a second generation.");
    } catch {
      setStatusNote("Could not check video generation status. Your job is saved; tap “Check status” to retry.");
    } finally {
      setGenerationBusy(false);
    }
  };

  const handleGenerateVideo = async (promptOverride?: string) => {
    if (!authToken) {
      setStatusNote(isSignedIn ? "Refreshing your secure session — please tap Generate again in a moment." : "Please sign in with Google to generate a video.");
      return;
    }
    const prompt = (promptOverride ?? generationPrompt).trim();
    if (!prompt) {
      setStatusNote("Describe the video you want to create first.");
      return;
    }
    setGenerationBusy(true);
    setStatusNote("Starting video generation...");
    try {
      const response = await fetch("/api/video/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          action: "start",
          prompt,
          duration: generationDuration,
          aspectRatio: generationAspectRatio,
          resolution: generationResolution,
        }),
      });
      const data = await response.json().catch(() => ({})) as {
        status?: string;
        dataUrl?: string;
        jobToken?: string;
        error?: string;
        allowance?: { remaining?: number; limit?: number; nextRefillAt?: number | null };
      };
      if (typeof data.allowance?.remaining === "number" && typeof data.allowance?.limit === "number") {
        onAllowanceUpdated?.({
          pool: "video",
          remaining: data.allowance.remaining,
          limit: data.allowance.limit,
          nextRefillAt: typeof data.allowance.nextRefillAt === "number" ? data.allowance.nextRefillAt : null,
        });
      }
      if (!response.ok) {
        setStatusNote(data.error || "Gemini video generation could not be started.");
        return;
      }
      if (data.status === "completed" && typeof data.dataUrl === "string") {
        await installGeneratedVideo(data.dataUrl);
        setGenerationPrompt("");
        return;
      }
      if (typeof data.jobToken !== "string") {
        setStatusNote(data.error || "Gemini did not return a video generation job.");
        return;
      }
      setVideoJobToken(data.jobToken);
      await pollVideoJob(data.jobToken);
      if (!videoJobToken) setGenerationPrompt("");
    } catch {
      setStatusNote("Video generation hit a temporary network issue. Please retry only if no job was created.");
    } finally {
      setGenerationBusy(false);
    }
  };

  useEffect(() => {
    const prompt = initialPrompt?.trim() || "";
    if (!prompt) {
      autoGenerateHandledRef.current = null;
      return;
    }
    if (autoGenerateHandledRef.current === prompt) return;
    autoGenerateHandledRef.current = prompt;
    setGenerationPrompt(prompt);
    onAutoGenerateHandled?.();
  }, [initialPrompt]);

  const handleExport = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !videoUrl) return;
    if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
      setStatusNote("This browser does not support in-browser video recording export.");
      return;
    }

    if (exportedUrl) {
      URL.revokeObjectURL(exportedUrl);
      setExportedUrl(null);
    }

    setExporting(true);
    setExportProgress(0);
    setStatusNote("Preparing video export...");

    let reservationKey: string | null = null;
    let failureMessage = "Export hit a temporary browser issue. Try a shorter clip and click Export again.";
    try {
      if (!authToken) {
        setStatusNote(isSignedIn ? "Refreshing your secure session — please tap Export again in a moment." : "Please sign in with Google before exporting a video.");
        return;
      }
      const reserveResponse = await fetch("/api/video/reserve", {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const reserveData = await reserveResponse.json().catch(() => ({})) as {
        reservationKey?: string;
        error?: string;
        allowance?: { remaining?: number; limit?: number; nextRefillAt?: number | null };
      };
      if (!reserveResponse.ok || typeof reserveData.reservationKey !== "string") {
        failureMessage = reserveData.error || "Could not start video export right now. Please retry.";
        setStatusNote(failureMessage);
        return;
      }
      reservationKey = reserveData.reservationKey;
      if (typeof reserveData.allowance?.remaining === "number" && typeof reserveData.allowance?.limit === "number") {
        onAllowanceUpdated?.({
          pool: "video",
          remaining: reserveData.allowance.remaining,
          limit: reserveData.allowance.limit,
          nextRefillAt: typeof reserveData.allowance.nextRefillAt === "number" ? reserveData.allowance.nextRefillAt : null,
        });
      }
      setStatusNote("Rendering edited video in your browser...");

      const stream = canvas.captureStream(24);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
        ? "video/webm;codecs=vp8"
        : "video/webm";

      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
      });

      video.pause();
      video.muted = true;
      video.currentTime = trimStart;
      await new Promise((r) => setTimeout(r, 120));
      drawFrame();
      recorder.start();
      await video.play();
      setIsPlaying(true);

      const maxMs = Math.max(800, (trimEnd - trimStart) * 1000 + 350);
      await new Promise<void>((resolve) => {
        const stopCheck = window.setInterval(() => {
          if (video.paused || video.ended || video.currentTime >= trimEnd) {
            window.clearInterval(stopCheck);
            window.clearTimeout(safety);
            resolve();
          }
        }, 120);
        const safety = window.setTimeout(() => {
          window.clearInterval(stopCheck);
          resolve();
        }, maxMs);
      });

      video.pause();
      setIsPlaying(false);
      recorder.stop();
      const blob = await donePromise;
      const outUrl = URL.createObjectURL(blob);
      setExportedUrl(outUrl);
      setExportProgress(100);
      setStatusNote(`Ready to download (${(blob.size / 1024 / 1024).toFixed(2)} MB WebM).`);
      reservationKey = null;
    } catch {
      if (reservationKey) {
        try {
          await fetch("/api/video/refund", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken || ""}` },
            body: JSON.stringify({ reservationKey }),
          });
        } catch {
          // ignore
        }
      }
      setStatusNote(failureMessage);
    } finally {
      setExporting(false);
    }
  };

  const resetControls = () => {
    setBgMode("original");
    setFilter("none");
    setOverlayText("");
    setTrimStart(0);
    setTrimEnd(Number(duration.toFixed(1)));
    setStatusNote("");
  };

  const inputClass =
    "w-full px-3 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30";
  const labelClass = "block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5";

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Film className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Omni Video Studio (AI Generate + Edit)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Generate short MP4 videos with Gemini, or upload a clip to trim, change backgrounds, apply color grades, add titles, and export WebM right inside Omni.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 shrink-0 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span>{videoUrl ? "Replace video" : "Upload video"}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => {
            handleVideoFile(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      <section className="rounded-2xl border border-blue-200/70 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/20 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Generate a video with AI</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">Text prompt → MP4 · Gemini Omni 1.2 Flash</p>
          </div>
          <Film className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
        </div>
        <textarea
          value={generationPrompt}
          onChange={(e) => setGenerationPrompt(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Describe the video you want, e.g. a cinematic aerial shot of a futuristic city at sunset..."
          className={inputClass + " resize-y"}
          disabled={generationBusy}
        />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <label className={labelClass}>
            Duration
            <select value={generationDuration} onChange={(e) => setGenerationDuration(e.target.value)} className={inputClass} disabled={generationBusy}>
              {Array.from({ length: 13 }, (_, index) => index + 3).map((seconds) => (
                <option key={seconds} value={`${seconds}s`}>{seconds} seconds</option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Format
            <select value={generationAspectRatio} onChange={(e) => setGenerationAspectRatio(e.target.value)} className={inputClass} disabled={generationBusy}>
              <option value="16:9">Landscape 16:9</option>
              <option value="9:16">Portrait 9:16</option>
            </select>
          </label>
          <label className={labelClass}>
            Resolution
            <select value={generationResolution} onChange={(e) => setGenerationResolution(e.target.value)} className={inputClass} disabled={generationBusy}>
              <option value="360p">360p · Draft</option>
              <option value="720p">720p · High quality</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleGenerateVideo()}
            disabled={generationBusy || !generationPrompt.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {generationBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
            {generationBusy ? "Generating..." : "Generate video"}
          </button>
          {videoJobToken && !generationBusy && (
            <button
              type="button"
              onClick={() => void pollVideoJob(videoJobToken)}
              className="px-4 py-2 rounded-xl text-sm font-medium border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40"
            >
              Check status
            </button>
          )}
        </div>
        {statusNote && <p className="text-xs font-medium text-amber-600 dark:text-amber-400" role="status">{statusNote}</p>} <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Requires Gemini API Paid Tier 1. Google API billing applies (720p is currently listed at about $0.07/second; check Google pricing for other settings).
        </p>
      </section>

      {!videoUrl ? (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-14 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors cursor-pointer"
        >
          <Upload className="w-6 h-6" />
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Select an MP4, WebM, or MOV clip to edit
          </span>
          <span className="text-xs">Processed locally on your device — no external editing app needed</span>
        </button>
      ) : (
        <div className="space-y-5">
          {/* Hidden source video element driving the live canvas */}
          <video
            ref={videoRef}
            src={videoUrl}
            playsInline
            muted
            onLoadedMetadata={handleLoadedMetadata}
            onEnded={() => setIsPlaying(false)}
            className="hidden"
          />

          <div className="rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 flex flex-col items-center">
            <canvas ref={canvasRef} className="w-full max-h-[380px] object-contain" />
            <div className="w-full px-4 py-2.5 bg-zinc-900/95 text-zinc-200 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={togglePlay}
                  disabled={exporting}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer disabled:opacity-50"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? "Pause" : "Preview"}</span>
                </button>
                <span className="truncate opacity-80">{videoName}</span>
              </div>
              <button
                type="button"
                onClick={resetControls}
                className="inline-flex items-center gap-1 text-zinc-300 hover:text-white cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Trim controls */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Trim ({trimStart.toFixed(1)}s – {trimEnd.toFixed(1)}s)
              </h3>
              <div>
                <label className={labelClass}>Start (seconds)</label>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, duration - 0.5)}
                  step={0.1}
                  value={trimStart}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setTrimStart(v);
                    if (v >= trimEnd) setTrimEnd(Math.min(duration, v + 0.5));
                    if (videoRef.current) videoRef.current.currentTime = v;
                    window.setTimeout(drawFrame, 40);
                  }}
                  className="w-full accent-blue-600"
                />
              </div>
              <div>
                <label className={labelClass}>End (seconds)</label>
                <input
                  type="range"
                  min={Math.min(duration, trimStart + 0.5)}
                  max={Math.max(0.5, duration)}
                  step={0.1}
                  value={trimEnd}
                  onChange={(e) => setTrimEnd(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>
            </div>

            {/* Filter controls */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Color Filter
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(FILTER_MAP) as VideoFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border transition-colors cursor-pointer ${
                      filter === f
                        ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                        : "border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {f === "bw" ? "B&W" : f}
                  </button>
                ))}
              </div>
            </div>

            {/* Background Replace */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Background
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {(["original", "blur", "solid", "gradient", "image"] as BgMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      if (m === "image" && !bgImageUrl) {
                        bgFileInputRef.current?.click();
                      } else {
                        setBgMode(m);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border transition-colors cursor-pointer ${
                      bgMode === m
                        ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                        : "border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <input
                ref={bgFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleBgImageFile(e.target.files);
                  e.target.value = "";
                }}
              />
              {bgMode === "solid" && (
                <div className="flex items-center gap-3 text-xs">
                  <label>Background color</label>
                  <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} />
                </div>
              )}
              {bgMode === "gradient" && (
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex items-center gap-2">
                    Start <input type="color" value={gradStart} onChange={(e) => setGradStart(e.target.value)} />
                  </label>
                  <label className="flex items-center gap-2">
                    End <input type="color" value={gradEnd} onChange={(e) => setGradEnd(e.target.value)} />
                  </label>
                </div>
              )}
              {bgMode === "image" && (
                <button
                  type="button"
                  onClick={() => bgFileInputRef.current?.click()}
                  className="text-xs text-blue-600 dark:text-blue-400 underline cursor-pointer"
                >
                  Choose another background image
                </button>
              )}
              {(bgMode === "solid" || bgMode === "gradient" || bgMode === "image") && (
                <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center justify-between text-xs">
                    <label>Key color to replace (e.g. green/wall)</label>
                    <input type="color" value={keyColor} onChange={(e) => setKeyColor(e.target.value)} />
                  </div>
                  <div>
                    <label className={labelClass}>Replacement sensitivity ({keyTolerance})</label>
                    <input
                      type="range"
                      min={25}
                      max={180}
                      value={keyTolerance}
                      onChange={(e) => setKeyTolerance(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Text Overlay */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Title / Caption Overlay
              </h3>
              <input
                type="text"
                value={overlayText}
                onChange={(e) => setOverlayText(e.target.value)}
                placeholder="Type overlay text..."
                className={inputClass}
              />
              <div className="flex items-center justify-between gap-3">
                <div className="flex gap-1.5">
                  {(["top", "center", "bottom"] as TextPosition[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setOverlayPos(p)}
                      className={`px-2.5 py-1 rounded-lg text-xs capitalize border cursor-pointer ${
                        overlayPos === p
                          ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                          : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-1.5 text-xs text-zinc-500">
                  Color <input type="color" value={overlayColor} onChange={(e) => setOverlayColor(e.target.value)} />
                </label>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={exporting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
            >
              {exporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Exporting {exportProgress}%...</span>
                </>
              ) : (
                <>
                  <Film className="w-4 h-4" />
                  <span>Export Edited Video</span>
                </>
              )}
            </button>
            {videoUrl && (
              <a
                href={videoUrl}
                download={videoName || "omni-original-video.mp4"}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <Download className="w-4 h-4" />
                <span>Download Original</span>
              </a>
            )}
            {exportedUrl && (
              <a
                href={exportedUrl}
                download={`omni-edited-${Date.now()}.webm`}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90"
              >
                <Download className="w-4 h-4" />
                <span>Download WebM</span>
              </a>
            )}
            {statusNote && (
              <span className="text-xs text-zinc-600 dark:text-zinc-400">{statusNote}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
