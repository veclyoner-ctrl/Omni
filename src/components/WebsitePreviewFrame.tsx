import React, { useState } from "react";
import {
  Monitor,
  Tablet,
  Smartphone,
  Download,
  Copy,
  Check,
  Bookmark,
  Sparkles,
  ImagePlus,
  Loader2,
  ArrowLeft,
  ExternalLink,
} from "lucide-react";
import type { WebsiteProject } from "../types";
import { WEBSITE_CATEGORIES } from "../utils/websiteBuilder";

type ViewportMode = "desktop" | "tablet" | "mobile";

interface WebsitePreviewFrameProps {
  project: WebsiteProject;
  onRefine: (instruction: string) => Promise<void>;
  isRefining: boolean;
  onSaveToLibrary: () => void;
  isSaved: boolean;
  onGenerateHeroImage?: () => Promise<void>;
  isGeneratingImage?: boolean;
  canGenerateImage?: boolean;
  onBackToBuilder?: () => void;
}

const VIEWPORT_WIDTH: Record<ViewportMode, string> = {
  desktop: "w-full",
  tablet: "w-full max-w-[768px]",
  mobile: "w-full max-w-[375px]",
};

function slugifySiteName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "website";
}

export function WebsitePreviewFrame({
  project,
  onRefine,
  isRefining,
  onSaveToLibrary,
  isSaved,
  onGenerateHeroImage,
  isGeneratingImage = false,
  canGenerateImage = true,
  onBackToBuilder,
}: WebsitePreviewFrameProps) {
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [refineInput, setRefineInput] = useState("");
  const [copiedHtml, setCopiedHtml] = useState(false);

  const categoryMeta = WEBSITE_CATEGORIES.find((c) => c.id === project.category);

  const handleDownloadHtml = () => {
    const blob = new Blob([project.html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugifySiteName(project.plan.siteName)}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleOpenPreviewTab = () => {
    const blob = new Blob([project.html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleCopyHtml = async () => {
    try {
      await navigator.clipboard.writeText(project.html);
      setCopiedHtml(true);
      window.setTimeout(() => setCopiedHtml(false), 1800);
    } catch {
      // Clipboard may be blocked
    }
  };

  const handleRefineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = refineInput.trim();
    if (!trimmed || isRefining) return;
    setRefineInput("");
    await onRefine(trimmed);
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 sm:p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            {onBackToBuilder && (
              <button
                type="button"
                onClick={onBackToBuilder}
                className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                aria-label="Back to Websites"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {project.plan.siteName}
                </h2>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  · {categoryMeta?.label || project.category} · {project.theme.name}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                {project.plan.tagline}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Device Switcher */}
            <div
              className="inline-flex items-center rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-1"
              role="group"
              aria-label="Preview viewport size"
            >
              <button
                type="button"
                onClick={() => setViewport("desktop")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  viewport === "desktop"
                    ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setViewport("tablet")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  viewport === "tablet"
                    ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                <Tablet className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tablet</span>
              </button>
              <button
                type="button"
                onClick={() => setViewport("mobile")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  viewport === "mobile"
                    ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mobile</span>
              </button>
            </div>

            {onGenerateHeroImage && canGenerateImage && (
              <button
                type="button"
                onClick={() => void onGenerateHeroImage()}
                disabled={isGeneratingImage}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isGeneratingImage ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5" />
                )}
                <span>{project.heroImageDataUrl ? "New Hero Photo" : "Add Hero Photo"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSaveToLibrary}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isSaved
                  ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                  : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              {isSaved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
              <span>{isSaved ? "Saved" : "Save"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyHtml()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedHtml ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedHtml ? "Copied" : "Copy HTML"}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenPreviewTab}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
              title="Open standalone preview in a new tab"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Preview Tab</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .html</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sandboxed Live Preview Viewport */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 p-2 sm:p-4 flex justify-center overflow-hidden">
        <div
          className={`${VIEWPORT_WIDTH[viewport]} transition-all duration-200 rounded-xl overflow-hidden border border-zinc-300/80 dark:border-zinc-800 bg-white shadow-lg`}
        >
          {/* Browser Chrome */}
          <div className="h-8 px-3 bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
              <span className="w-2.5 h-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
              <span className="w-2.5 h-2.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            </div>
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
              {slugifySiteName(project.plan.siteName)}.html
            </span>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 capitalize">
              {viewport}
            </span>
          </div>

          <iframe
            title={`Website preview: ${project.plan.siteName}`}
            srcDoc={project.html}
            sandbox="allow-scripts allow-forms"
            className="w-full h-[540px] sm:h-[640px] border-0 bg-white block"
          />
        </div>
      </div>

      {/* Free Refine-by-Prompt Bar */}
      <form
        onSubmit={handleRefineSubmit}
        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 sm:p-4 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label
            htmlFor="website-refine-input"
            className="text-sm font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Refine or Edit This Website</span>
          </label>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Unlimited edits — refining does not use a daily build slot
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id="website-refine-input"
            type="text"
            value={refineInput}
            onChange={(e) => setRefineInput(e.target.value)}
            placeholder="e.g., Switch to a dark theme, make the CTA stronger, or update pricing..."
            disabled={isRefining}
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <button
            type="submit"
            disabled={isRefining || !refineInput.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
          >
            {isRefining ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Updating...</span>
              </>
            ) : (
              <span>Apply Changes</span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {[
            "Switch to dark theme",
            "Warm editorial look",
            "Sharpen hero headline & CTA",
            "Use emerald green accent",
          ].map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={isRefining}
              onClick={() => void onRefine(suggestion)}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </form>
    </div>
  );
}
