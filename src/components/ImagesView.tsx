import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Bookmark,
  Check,
  Upload,
  X,
  RotateCw,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import type { LibraryItem, UserProfile } from "../types";
import type { ImageLimitState } from "../utils/imageLimit";
import type { ActiveLimitPill } from "../utils/allowances";
import type { StreamAllowanceSnapshot } from "../utils/chatStream";
import { downloadImageDataUrl } from "../utils/imageDownload";
import { requestImageWithAutoRetry } from "../utils/imageRequestClient";
import {
  buildEnrichedImagePrompt,
  enhanceLocalPrompt,
  hasNoTextDirective,
} from "../utils/imagePromptEnricher";
import {
  buildUniversalDeterministicFallbackDataUrl,
  extractPosterTextPlan,
  renderPosterCanvas,
} from "../utils/posterTextOverlay";
import { translateRomanUrduVisualCommand } from "../utils/romanUrduVisualTranslator";
import {
  buildPosterPromptFromTemplateFields,
  FREE_IMAGE_BADGE_LABEL,
  migrateAndClearLegacyImageState,
  POSTER_SIZE_PRESETS,
  POSTER_TEMPLATES,
  shouldClearTemplateOnCustomInput,
  STYLE_PRESETS,
  type PosterSizePresetId,
  type PosterTemplateCategory,
  type PosterTemplateFields,
  type PosterTemplateItem,
} from "../utils/freePosterCatalog";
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
  { id: "banner", label: "Banner", sizePreset: "landscape" as PosterSizePresetId, ratio: "16:9", hint: "Modern wide promotional banner for..." },
  { id: "poster", label: "Poster", sizePreset: "poster_default" as PosterSizePresetId, ratio: "4:5", hint: "High-impact vertical event poster for..." },
  { id: "dp", label: "DP", sizePreset: "square" as PosterSizePresetId, ratio: "1:1", hint: "Clean studio portrait profile picture of..." },
  { id: "product", label: "Product", sizePreset: "square" as PosterSizePresetId, ratio: "1:1", hint: "Minimalist commercial studio photo of..." },
  { id: "certificate", label: "Certificate", sizePreset: "landscape" as PosterSizePresetId, ratio: "16:9", hint: "Elegant formal award certificate template..." },
  { id: "thumbnail", label: "Thumbnail", sizePreset: "landscape" as PosterSizePresetId, ratio: "16:9", hint: "Bold high-contrast YouTube thumbnail for..." },
];

const EDIT_MODES = [
  { id: "background", label: "Replace background" },
  { id: "outfit", label: "Change outfit" },
  { id: "beautify", label: "Beautify photo" },
  { id: "custom", label: "Custom edit" },
];

const TEMPLATE_TABS: Array<{ id: "all" | PosterTemplateCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "restaurant", label: "Restaurant" },
  { id: "academy", label: "Academy" },
  { id: "scenery", label: "Scenery" },
];

interface ResultImage {
  dataUrl: string;
  prompt: string;
  aspectRatio: string;
  width?: number;
  height?: number;
  seed?: number;
  provider?: string;
  model?: string;
  canRegenerateWithAi?: boolean;
  isInterimPreview?: boolean;
  httpStatus?: number;
  saved: boolean;
}

function makeFreshSeed(excludeSeed?: number): number {
  let next = Math.floor(100_000 + Math.random() * 899_999_999);
  if (typeof excludeSeed === "number" && next === excludeSeed) {
    next = (next + 7919) % 899_999_999 + 100_000;
  }
  return next;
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
  const [sizePresetId, setSizePresetId] = useState<PosterSizePresetId>("poster_default");
  const [aspectRatio, setAspectRatio] = useState("4:5");
  const [selectedStyleId, setSelectedStyleId] = useState<string>(() => {
    return migrateAndClearLegacyImageState().selectedStyleId;
  });
  const [editMode, setEditMode] = useState("background");
  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [preparingUpload, setPreparingUpload] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [successNote, setSuccessNote] = useState("");
  const [notice, setNotice] = useState("");
  const [errorDiagnostic, setErrorDiagnostic] = useState("");
  const [canRetry, setCanRetry] = useState(false);
  const [result, setResult] = useState<ResultImage | null>(null);
  const [seed, setSeed] = useState<number>(() => makeFreshSeed());
  const [enhancedNote, setEnhancedNote] = useState("");

  // Template gallery + editable exact-text fields state
  const [templateCategory, setTemplateCategory] = useState<"all" | PosterTemplateCategory>("all");
  const [activeTemplate, setActiveTemplate] = useState<PosterTemplateItem | null>(null);
  const [templateBasePrompt, setTemplateBasePrompt] = useState("");
  const [exactFields, setExactFields] = useState<PosterTemplateFields | null>(null);
  const [useExactFields, setUseExactFields] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastComposedTemplatePromptRef = useRef<string>("");

  const activeSizePreset = useMemo(
    () => POSTER_SIZE_PRESETS.find((s) => s.id === sizePresetId) || POSTER_SIZE_PRESETS[0],
    [sizePresetId]
  );

  const filteredTemplates = useMemo(() => {
    if (templateCategory === "all") return POSTER_TEMPLATES;
    return POSTER_TEMPLATES.filter((t) => t.category === templateCategory);
  }, [templateCategory]);

  const finalPromptPreview = useMemo(() => {
    const trimmed = prompt.trim();
    if (!trimmed) return null;
    if (mode === "edit") {
      return {
        label: "Follows your edit command literally",
        originalText: trimmed,
        englishPrompt: trimmed,
        overlayLines: [] as string[],
        styleSummary: "",
      };
    }
    const noText = hasNoTextDirective(trimmed);
    const translated = translateRomanUrduVisualCommand(trimmed);
    if (noText) {
      const modelInput =
        translated.hasRomanUrdu && translated.englishVisualPrompt
          ? translated.englishVisualPrompt
          : trimmed;
      return {
        label: "No text overlay",
        originalText: trimmed,
        englishPrompt: buildEnrichedImagePrompt(modelInput, {
          aspectRatio: activeSizePreset.aspectRatio,
          brief: true,
        }),
        overlayLines: [] as string[],
        styleSummary: translated.isLightBackground
          ? "Light/white background · No dark scrim"
          : "",
      };
    }
    const plan = extractPosterTextPlan(trimmed);
    if (plan) {
      const summaryParts: string[] = [];
      if (plan.fields.isLightBackground) {
        summaryParts.push(
          `${plan.fields.backgroundColor === "white" ? "White" : "Light"} background · Dark text (no scrim)`
        );
      }
      if (plan.fields.textPosition) {
        summaryParts.push(`Text position: ${plan.fields.textPosition}`);
      }
      return {
        label: `Exact text overlay: ${plan.lines.length} ${plan.lines.length === 1 ? "line" : "lines"}`,
        originalText: trimmed,
        englishPrompt: plan.backgroundPrompt,
        overlayLines: plan.lines,
        styleSummary: summaryParts.join(" · "),
      };
    }
    const modelInput =
      translated.hasRomanUrdu && translated.englishVisualPrompt
        ? translated.englishVisualPrompt
        : trimmed;
    return {
      label: "Follows your command literally",
      originalText: trimmed,
      englishPrompt: buildEnrichedImagePrompt(modelInput, {
        aspectRatio: activeSizePreset.aspectRatio,
        brief: true,
      }),
      overlayLines: [] as string[],
      styleSummary: "",
    };
  }, [prompt, mode, activeSizePreset.aspectRatio]);

  useEffect(() => {
    migrateAndClearLegacyImageState();
  }, []);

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
      setSizePresetId(preset.sizePreset);
      setAspectRatio(preset.ratio);
      setPrompt((prev) => (prev.trim() ? prev : preset.hint));
    }
    onClearInitialPreset?.();
  }, [initialPreset, onClearInitialPreset]);

  const clearTemplateState = () => {
    setActiveTemplate(null);
    setTemplateBasePrompt("");
    setExactFields(null);
    setUseExactFields(false);
    setSelectedStyleId("");
    lastComposedTemplatePromptRef.current = "";
  };

  const applyTemplate = (tpl: PosterTemplateItem) => {
    const sizeObj =
      POSTER_SIZE_PRESETS.find((s) => s.id === tpl.sizePresetId) || POSTER_SIZE_PRESETS[0];
    setMode("create");
    setActiveTemplate(tpl);
    setTemplateBasePrompt(tpl.prompt);
    setSelectedStyleId(tpl.styleId);
    setSizePresetId(sizeObj.id);
    setAspectRatio(sizeObj.aspectRatio);
    setExactFields({ ...tpl.fields });
    setUseExactFields(tpl.exactTextMode);
    setEnhancedNote("");
    const composed = buildPosterPromptFromTemplateFields(
      tpl.prompt,
      tpl.fields,
      tpl.exactTextMode
    );
    lastComposedTemplatePromptRef.current = composed;
    setPrompt(composed);
    setNotice("");
    setSuccessNote(`Template "${tpl.title}" loaded — edit any field or replace with your own command.`);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const updateExactField = (key: keyof PosterTemplateFields, value: string) => {
    if (!exactFields) return;
    const updated: PosterTemplateFields = { ...exactFields, [key]: value };
    setExactFields(updated);
    if (useExactFields) {
      const nextComposed = buildPosterPromptFromTemplateFields(templateBasePrompt, updated, true);
      lastComposedTemplatePromptRef.current = nextComposed;
      setPrompt(nextComposed);

      // Re-render live deterministic preview immediately when user edits footer/headline fields
      if (result && (result.provider === "poster-template" || result.canRegenerateWithAi) && !loading) {
        const plan = extractPosterTextPlan(nextComposed);
        if (plan) {
          void renderPosterCanvas(plan, null)
            .then((nextUrl) => {
              if (!nextUrl) return;
              setResult((prev) =>
                prev && prev.provider === "poster-template"
                  ? { ...prev, dataUrl: nextUrl, prompt: nextComposed }
                  : prev
              );
            })
            .catch(() => {
              const universal = buildUniversalDeterministicFallbackDataUrl({
                prompt: nextComposed,
                aspectRatio: activeSizePreset.aspectRatio,
              });
              setResult((prev) =>
                prev && prev.provider === "poster-template"
                  ? { ...prev, dataUrl: universal.dataUrl, prompt: nextComposed }
                  : prev
              );
            });
        }
      }
    }
  };

  const handlePromptChange = (nextValue: string) => {
    setPrompt(nextValue);
    if (
      (activeTemplate || useExactFields) &&
      shouldClearTemplateOnCustomInput(
        nextValue,
        lastComposedTemplatePromptRef.current,
        exactFields?.headline || activeTemplate?.fields.headline
      )
    ) {
      clearTemplateState();
      setEnhancedNote("Custom command detected — previous template defaults cleared.");
    }
  };

  const handleApplyStylePreset = (styleId: string) => {
    if (selectedStyleId === styleId) {
      setSelectedStyleId("");
      setEnhancedNote("Style preset cleared — your command will be used as written.");
      return;
    }
    const style = STYLE_PRESETS.find((s) => s.id === styleId);
    if (!style) return;
    setSelectedStyleId(style.id);
    const recommended = POSTER_SIZE_PRESETS.find((s) => s.id === style.recommendedSize);
    if (recommended) {
      setSizePresetId(recommended.id);
      setAspectRatio(recommended.aspectRatio);
    }
    if (!prompt.trim()) {
      if (style.id === "pyara_pahad") {
        setUseExactFields(false);
        setActiveTemplate(null);
        setExactFields(null);
        lastComposedTemplatePromptRef.current = "";
        setPrompt("pyara pahad khoobsurat manzar poster");
        setEnhancedNote("Pyara Pahad Manzar starter added — edit freely before generating.");
      } else {
        setEnhancedNote(`Style "${style.label}" selected — type your command below.`);
      }
      return;
    }
    setEnhancedNote(
      `Style "${style.label}" selected — your typed command is kept verbatim. Click Enhance Prompt to add subtle technical detail.`
    );
  };

  const [createPrompt, setCreatePrompt] = useState(""); const [editPrompt, setEditPrompt] = useState(""); const switchMode = (next: "create" | "edit") => { if (next === mode) return; if (mode === "create") { setCreatePrompt(prompt); setPrompt(editPrompt); } else { setEditPrompt(prompt); setPrompt(createPrompt); } setMode(next); setNotice(""); }; const handleEnhancePrompt = () => {
    const source = prompt.trim(); if (/professional lighting, crisp details|ultra-detailed|majestic rugged|Prompt enhanced/i.test(source)) { setNotice("Prompt already enhanced — generate now or edit the prompt first."); return; }
    if (!source) {
      setNotice("Type your command first (English, Roman Urdu, or Urdu).");
      return;
    }
    const styleObj = selectedStyleId
      ? STYLE_PRESETS.find((s) => s.id === selectedStyleId)
      : undefined;
    const enhanced = enhanceLocalPrompt(source, {
      backgroundOnly: useExactFields,
      styleHint: styleObj?.promptHint,
    });
    if (useExactFields && exactFields) {
      setTemplateBasePrompt(enhanced);
      const nextComposed = buildPosterPromptFromTemplateFields(enhanced, exactFields, true);
      lastComposedTemplatePromptRef.current = nextComposed;
      setPrompt(nextComposed);
    } else {
      setPrompt(enhanced);
    }
    setNotice("");
    if (enhanced === source) {
      setEnhancedNote("Your exact command was kept verbatim without changing meaning.");
    } else {
      setEnhancedNote(
        "Added non-contradictory technical quality detail only — your exact subject, text, and exclusions are preserved."
      );
    }
  };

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
    setResult((prev) =>
      prev?.isInterimPreview
        ? { ...prev, isInterimPreview: false, canRegenerateWithAi: true }
        : prev
    );
  };

  const runGeneration = async (overrideSeed?: number) => {
    if (inFlightRef.current || loading || preparingUpload) return;
    if (!user) {
      onRequireAuth("Sign in with Google to create or edit images.");
      return;
    }
    const finalPrompt = prompt.trim();
    if (!finalPrompt) {
      setNotice("Please describe what you want to create or change.");
      return;
    }
    if (mode === "edit" && !sourceImage) {
      setNotice("Please upload an image to edit first.");
      return;
    }

    const activeSeed = overrideSeed ?? seed;
    inFlightRef.current = true;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setNotice("");
    setErrorDiagnostic("");
    setSuccessNote("");
    setCanRetry(false);
    setLoading(true);
    setStatusText(
      mode === "edit"
        ? "Editing your image..."
        : `Creating ${activeSizePreset.dimensionsLabel} image...`
    );

    try {
      const response = await requestImageWithAutoRetry({
        prompt: finalPrompt,
        aspectRatio: mode === "edit" ? aspectRatio : activeSizePreset.aspectRatio,
        sizePreset: mode === "create" ? activeSizePreset.id : undefined,
        width: mode === "create" ? activeSizePreset.width : undefined,
        height: mode === "create" ? activeSizePreset.height : undefined,
        seed: activeSeed,
        sourceImageDataUrl: mode === "edit" ? sourceImage : null,
        editMode: mode === "edit" ? editMode : "",
        maxAttempts: mode === "edit" ? 3 : 4,
        totalBudgetMs: mode === "edit" ? 100_000 : 135_000,
        isSignedIn: Boolean(user),
        idToken,
        signal: controller.signal,
        onStatus: (nextStatus) => {
          if (!controller.signal.aborted) {
            setStatusText(nextStatus);
          }
        },
        onInterimImage: (interim) => {
          if (controller.signal.aborted) return;
          setResult({
            dataUrl: interim.dataUrl,
            prompt: interim.prompt,
            aspectRatio: interim.aspectRatio,
            width: interim.width ?? activeSizePreset.width,
            height: interim.height ?? activeSizePreset.height,
            seed: interim.seed ?? activeSeed,
            provider: interim.provider,
            model: interim.model,
            canRegenerateWithAi: false,
            isInterimPreview: true,
            httpStatus: interim.httpStatus,
            saved: true,
          });
          onSaveToLibrary({
            id: `img-${interim.idempotencyKey}`,
            title: interim.prompt.slice(0, 60) || "Omni image",
            type: "image",
            dataUrl: interim.dataUrl,
            prompt: interim.prompt,
            createdAt: Date.now(),
          });
        },
        refreshSessionFn: () => {
          onRefreshToken?.();
        },
      });

      if (!response.ok) {
        if (response.aborted) {
          setResult((prev) =>
            prev?.isInterimPreview
              ? { ...prev, isInterimPreview: false, canRegenerateWithAi: true }
              : prev
          );
          return;
        }
        if (response.loginRequired && !user) {
          onRequireAuth(response.error || "Please sign in with Google to create or edit images.");
          return;
        }
        const diagParts = [
          response.provider ? `provider: ${response.provider}` : "",
          response.model ? `model: ${response.model}` : "",
          response.httpStatus ? `status: ${response.httpStatus}` : "",
          response.errorCode ? `code: ${response.errorCode}` : "",
          typeof response.seed === "number" ? `seed: ${response.seed}` : "",
        ].filter(Boolean);
        setNotice(response.error);
        setErrorDiagnostic(diagParts.join(" · "));
        setCanRetry(true);
        return;
      }

      setCanRetry(false);
      setNotice("");
      setErrorDiagnostic("");
      const resolvedSeed = response.seed ?? activeSeed;
      setSeed(resolvedSeed);
      setResult({
        dataUrl: response.dataUrl,
        prompt: response.prompt,
        aspectRatio: response.aspectRatio,
        width: response.width ?? activeSizePreset.width,
        height: response.height ?? activeSizePreset.height,
        seed: resolvedSeed,
        provider: response.provider,
        model: response.model,
        canRegenerateWithAi: Boolean(
          response.canRegenerateWithAi || response.provider === "poster-template"
        ),
        isInterimPreview: Boolean(response.isInterimPreview),
        httpStatus: response.httpStatus,
        saved: true,
      });
      setSuccessNote(
        `Ready — ${response.width ?? activeSizePreset.width}×${response.height ?? activeSizePreset.height} watermark-free image generated.`
      );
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

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const freshSeed = makeFreshSeed(seed);
    setSeed(freshSeed);
    await runGeneration(freshSeed);
  };

  const handleNewVariation = () => {
    const nextSeed = makeFreshSeed(result?.seed ?? seed);
    setSeed(nextSeed);
    void runGeneration(nextSeed);
  };

  const handleDownload = () => {
    if (!result) return;
    void downloadImageDataUrl(
      result.dataUrl,
      `omni-${mode}-${result.width || activeSizePreset.width}x${result.height || activeSizePreset.height}-${Date.now()}`
    );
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
      <div className="max-w-4xl mx-auto">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Images
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              Create crisp posters, scenic art, or edit uploaded photos with exact text safety.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{FREE_IMAGE_BADGE_LABEL}</span>
          </div>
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
            onClick={() => switchMode("create")}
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
            onClick={() => switchMode("edit")}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              mode === "edit"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            Edit Photo
          </button>
        </div>

        <form ref={formRef} onSubmit={handleGenerate} className="space-y-5">
          {mode === "create" ? (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                  Quick formats
                </div>
                <div className="flex flex-wrap gap-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSizePresetId(p.sizePreset);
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

              <div>
                <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                  Style presets
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStyleId("");
                      setEnhancedNote("Style cleared — your exact command controls everything.");
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      selectedStyleId === ""
                        ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                        : "border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    None
                  </button>
                  {STYLE_PRESETS.map((style) => (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => handleApplyStylePreset(style.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        selectedStyleId === style.id
                          ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                          : "border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {style.label}
                    </button>
                  ))}
                </div>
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

          {mode === "create" && useExactFields && exactFields && (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  Exact Poster Text {activeTemplate ? `— ${activeTemplate.title}` : ""}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearTemplateState();
                    setEnhancedNote("Template cleared — type any custom command below.");
                  }}
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Clear template
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={exactFields.headline}
                  onChange={(e) => updateExactField("headline", e.target.value)}
                  placeholder="Headline"
                  aria-label="Poster headline"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.ribbon || ""}
                  onChange={(e) => updateExactField("ribbon", e.target.value)}
                  placeholder="Ribbon / Offer line"
                  aria-label="Poster ribbon"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.brand || ""}
                  onChange={(e) => updateExactField("brand", e.target.value)}
                  placeholder="Brand / Academy name (optional)"
                  aria-label="Brand name"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.tagline || ""}
                  onChange={(e) => updateExactField("tagline", e.target.value)}
                  placeholder="Tagline (optional)"
                  aria-label="Tagline"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.subtitle || ""}
                  onChange={(e) => updateExactField("subtitle", e.target.value)}
                  placeholder="Sub-line (optional)"
                  aria-label="Sub-line"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.cta || ""}
                  onChange={(e) => updateExactField("cta", e.target.value)}
                  placeholder="Button text (e.g. ORDER NOW / Join Now)"
                  aria-label="Call to action"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.tools || ""}
                  onChange={(e) => updateExactField("tools", e.target.value)}
                  placeholder="Tools (optional, comma-separated)"
                  aria-label="Tools"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.duration || ""}
                  onChange={(e) => updateExactField("duration", e.target.value)}
                  placeholder="Duration (e.g. 02 MONTHS)"
                  aria-label="Duration"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.contact || ""}
                  onChange={(e) => updateExactField("contact", e.target.value)}
                  placeholder="Contact number (optional)"
                  aria-label="Contact number"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.address || ""}
                  onChange={(e) => updateExactField("address", e.target.value)}
                  placeholder="Location / Address (optional)"
                  aria-label="Location or address"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.whatsapp || ""}
                  onChange={(e) => updateExactField("whatsapp", e.target.value)}
                  placeholder="WhatsApp number (optional)"
                  aria-label="WhatsApp number"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={exactFields.checklist || ""}
                  onChange={(e) => updateExactField("checklist", e.target.value)}
                  placeholder="Checklist items separated by / (optional)"
                  aria-label="Checklist items"
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                />
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                AI generates a text-free background only; Omni renders your exact words cleanly on top.
              </p>
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label
                htmlFor="omni-image-prompt"
                className="block text-xs font-medium text-zinc-500 dark:text-zinc-400"
              >
                {mode === "create"
                  ? "Describe your image (English or Roman Urdu)"
                  : "Describe your edit"}
              </label>
              {mode === "create" && (
                <button
                  type="button"
                  onClick={handleEnhancePrompt}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Enhance Prompt</span>
                </button>
              )}
            </div>
            <textarea
              id="omni-image-prompt"
              rows={useExactFields ? 6 : 3}
              value={prompt}
              onChange={(e) => handlePromptChange(e.target.value)}
              placeholder={
                mode === "create"
                  ? "Describe exactly what you want (English, Roman Urdu, or Urdu) — include quotes for exact text, or 'no text' / 'bina logo'..."
                  : editMode === "background"
                  ? "Modern sunlit office interior with soft bokeh..."
                  : editMode === "outfit"
                  ? "Tailored navy blue blazer and crisp white shirt..."
                  : "Clean natural lighting, balanced skin tones, sharp details..."
              }
              className="w-full rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-y"
            />
            {enhancedNote && (
              <p className="mt-1.5 text-xs text-blue-600 dark:text-blue-400">{enhancedNote}</p>
            )}
            {mode === "create" && finalPromptPreview && (
              <details
                open
                className="mt-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 px-3.5 py-2.5 space-y-2"
              >
                <summary className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer select-none">
                  <span>Final prompt preview</span>
                  <span className="text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                    {finalPromptPreview.label}
                  </span>
                </summary>
                <div className="pt-1 space-y-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wide font-semibold text-zinc-500 dark:text-zinc-400">
                      Your original command
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-zinc-700 dark:text-zinc-200 whitespace-pre-wrap break-words">
                      {finalPromptPreview.originalText}
                    </p>
                  </div>
                  <div className="pt-1.5 border-t border-zinc-200/70 dark:border-zinc-800">
                    <div className="text-[10px] uppercase tracking-wide font-semibold text-zinc-500 dark:text-zinc-400">
                      English prompt sent to image model
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300 whitespace-pre-wrap break-words font-mono">
                      {finalPromptPreview.englishPrompt}
                    </p>
                  </div>
                  {finalPromptPreview.overlayLines.length > 0 && (
                    <p className="pt-1.5 border-t border-zinc-200/70 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-400">
                      <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                        Overlay text (verbatim):{" "}
                      </span>
                      {finalPromptPreview.overlayLines.join(" · ")}
                    </p>
                  )}
                  {finalPromptPreview.styleSummary && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {finalPromptPreview.styleSummary}
                    </p>
                  )}
                </div>
              </details>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 mr-1">Size</span>
              {POSTER_SIZE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSizePresetId(preset.id);
                    setAspectRatio(preset.aspectRatio);
                  }}
                  title={preset.dimensionsLabel}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    sizePresetId === preset.id
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-800"
                  }`}
                >
                  {preset.label}
                  <span className="hidden sm:inline opacity-70 ml-1 font-mono text-[10px]">
                    {preset.dimensionsLabel}
                  </span>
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
                disabled={loading || preparingUpload || (mode === "edit" && !sourceImage)}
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

        {!loading && successNote && !notice && (
          <div className="mt-4 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900/60 rounded-xl px-4 py-2.5 bg-emerald-50/60 dark:bg-emerald-950/30">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{successNote}</span>
          </div>
        )}

        {!loading && notice && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 bg-zinc-50 dark:bg-zinc-900">
            <div className="space-y-1">
              <div>{notice}</div>
              {errorDiagnostic && (
                <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  {errorDiagnostic}
                </div>
              )}
            </div>
            {canRetry && mode === "edit" && (
              <button
                type="button"
                onClick={(e) => void handleGenerate(e as unknown as React.FormEvent)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shrink-0 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Try edit again</span>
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
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleNewVariation}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>New Variation</span>
              </button>
              {result.isInterimPreview ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                  <span>Generating professional 3D image…</span>
                </span>
              ) : (
                (result.canRegenerateWithAi || result.provider === "poster-template") && (
                  <>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleNewVariation}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <RotateCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                      <span>Regenerate with AI</span>
                    </button>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60">
                      Generated in-app
                    </span>
                  </>
                )
              )}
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
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
              {result.provider ? `provider: ${result.provider}` : "provider: unknown"}
              {result.model ? ` · model: ${result.model}` : ""}
              {typeof result.seed === "number" ? ` · seed: ${result.seed}` : ""}
              {typeof result.httpStatus === "number" ? ` · status: ${result.httpStatus}` : ""}
              {` · ${result.width}×${result.height}`}
            </p>
          </div>
        )}

        {mode === "create" && (
          <section className="mt-10 pt-8 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Poster &amp; Scenery Templates
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Click any template to load its prompt, style, size, and editable exact-text fields.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-zinc-200 dark:border-zinc-800 p-1">
                {TEMPLATE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTemplateCategory(tab.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      templateCategory === tab.id
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className={`group text-left rounded-2xl overflow-hidden border transition-colors cursor-pointer bg-white dark:bg-zinc-900 ${
                    activeTemplate?.id === tpl.id
                      ? "border-blue-600 ring-2 ring-blue-500/20"
                      : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600"
                  }`}
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-800">
                    <img
                      src={tpl.previewUrl}
                      alt={tpl.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {tpl.title}
                      </span>
                      <span className="text-[10px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400 shrink-0">
                        {tpl.category}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                      {tpl.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
