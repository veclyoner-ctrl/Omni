import React, { useEffect, useMemo, useState } from "react";
import {
  Globe,
  Search,
  Sparkles,
  Layers,
  Zap,
  ArrowRight,
  ArrowLeft,
  Check,
  ExternalLink,
  Loader2,
  Trash2,
  Download,
  Palette,
  FileText,
  Eye,
  Compass,
  ShieldAlert,
  TrendingUp,
  ListChecks,
  SkipForward,
} from "lucide-react";
import type {
  UserProfile,
  WebsiteBuildMode,
  WebsiteCategoryId,
  WebsiteContentSpec,
  WebsiteIncomeResearch,
  WebsitePhaseId,
  WebsitePlanSpec,
  WebsiteProject,
  WebsiteQuotaSnapshot,
  WebsiteThemeSpec,
  WebsiteWizardAnswers,
} from "../types";
import {
  applyWizardDefaults,
  buildDeterministicWebsiteSpec,
  buildFallbackIncomeResearch,
  COLOR_PALETTE_OPTIONS,
  DISTINCT_SITE_THEMES,
  getWebsiteCategoryDef,
  inferCategoryFromPrompt,
  isIncomeProjectRequest,
  isSafeExternalHttpUrl,
  pickThemeForSite,
  STYLE_PREFERENCE_OPTIONS,
  WEBSITE_CATEGORIES,
  WEBSITE_STARTERS,
  WEBSITE_WIZARD_QUESTIONS,
} from "../utils/websiteBuilder";
import { renderWebsiteHtml } from "../utils/websiteHtmlRenderer";
import {
  consumeWebsiteQuotaSlot,
  DAILY_WEBSITE_LIMIT,
  getWebsiteQuotaSnapshot,
} from "../utils/websiteQuota";
import { WebsitePreviewFrame } from "./WebsitePreviewFrame";

interface WebsiteBuilderViewProps {
  user: UserProfile | null;
  idToken: string | null;
  savedWebsites: WebsiteProject[];
  initialRequest?: {
    prompt: string;
    category: WebsiteCategoryId;
    buildMode: WebsiteBuildMode;
    research?: WebsiteIncomeResearch | null;
  } | null;
  onInitialRequestHandled?: () => void;
  onSaveWebsiteToLibrary: (site: WebsiteProject) => void;
  onDeleteWebsiteFromLibrary: (siteId: string) => void;
  onShowToast: (message: string) => void;
  onClose?: () => void;
}

type BuilderScreen = "explore" | "research" | "wizard" | "phases" | "preview";

const LOCAL_WEBSITES_STORAGE_KEY = "omni_websites_v1";

function loadLocalWebsites(): WebsiteProject[] {
  try {
    const raw = localStorage.getItem(LOCAL_WEBSITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalWebsites(sites: WebsiteProject[]): void {
  try {
    localStorage.setItem(LOCAL_WEBSITES_STORAGE_KEY, JSON.stringify(sites.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
}

export function WebsiteBuilderView({
  user,
  idToken,
  savedWebsites,
  initialRequest,
  onInitialRequestHandled,
  onSaveWebsiteToLibrary,
  onDeleteWebsiteFromLibrary,
  onShowToast,
  onClose,
}: WebsiteBuilderViewProps) {
  const getTimezoneOffsetMinutes = () => new Date().getTimezoneOffset();

  // Core prompt & filter state
  const [screen, setScreen] = useState<BuilderScreen>("explore");
  const [prompt, setPrompt] = useState("");
  const [composerCategory, setComposerCategory] = useState<WebsiteCategoryId>("business");
  const [galleryFilter, setGalleryFilter] = useState<WebsiteCategoryId | "all">("all");
  const [mode, setMode] = useState<WebsiteBuildMode>("one-go");

  // Local + library synced sites
  const [localSites, setLocalSites] = useState<WebsiteProject[]>(() => loadLocalWebsites());

  // Quota state (synced from /api/websites/quota)
  const [quota, setQuota] = useState<WebsiteQuotaSnapshot>(() =>
    getWebsiteQuotaSnapshot(null, Date.now(), getTimezoneOffsetMinutes())
  );
  const [quotaLoading, setQuotaLoading] = useState(false);

  // Research & Wizard state
  const [isResearching, setIsResearching] = useState(false);
  const [research, setResearch] = useState<WebsiteIncomeResearch | null>(null);
  const [wizardStep, setWizardStep] = useState(0);
  const [answers, setAnswers] = useState<Partial<WebsiteWizardAnswers>>({});

  // Phases & Build state
  const [activePhase, setActivePhase] = useState<WebsitePhaseId>("plan");
  const [draftSiteId, setDraftSiteId] = useState<string>("");
  const [draftPlan, setDraftPlan] = useState<WebsitePlanSpec | null>(null);
  const [draftTheme, setDraftTheme] = useState<WebsiteThemeSpec | null>(null);
  const [draftContent, setDraftContent] = useState<WebsiteContentSpec | null>(null);
  const [activeProject, setActiveProject] = useState<WebsiteProject | null>(null);

  // Loading & progress
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildProgressLabel, setBuildProgressLabel] = useState("");
  const [isRefining, setIsRefining] = useState(false);
  const [isGeneratingHeroImage, setIsGeneratingHeroImage] = useState(false);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);

  // Merge saved library websites + local websites (newest first, deduplicated by id)
  const allUserSites = useMemo(() => {
    const map = new Map<string, WebsiteProject>();
    for (const s of savedWebsites) {
      if (s?.id) map.set(s.id, s);
    }
    for (const s of localSites) {
      if (s?.id && !map.has(s.id)) {
        map.set(s.id, s);
      } else if (s?.id && map.has(s.id)) {
        const existing = map.get(s.id)!;
        if ((s.updatedAt || 0) > (existing.updatedAt || 0)) {
          map.set(s.id, s);
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)
    );
  }, [savedWebsites, localSites]);

  const savedIdSet = useMemo(
    () => new Set(savedWebsites.map((s) => s.id)),
    [savedWebsites]
  );

  // Filtered user sites & starter templates
  const filteredUserSites = useMemo(() => {
    if (galleryFilter === "all") return allUserSites;
    return allUserSites.filter((s) => s.category === galleryFilter);
  }, [allUserSites, galleryFilter]);

  const filteredStarters = useMemo(() => {
    if (galleryFilter === "all") return WEBSITE_STARTERS;
    return WEBSITE_STARTERS.filter((s) => s.category === galleryFilter);
  }, [galleryFilter]);

  const buildHeaders = (json = false): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (json) headers["Content-Type"] = "application/json";
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    return headers;
  };

  useEffect(() => {
    if (!initialRequest) return;
    setPrompt(initialRequest.prompt);
    setComposerCategory(initialRequest.category);
    setMode(initialRequest.buildMode);
    setResearch(initialRequest.research || null);
    if (initialRequest.research) {
      setAnswers(applyWizardDefaults({}, initialRequest.prompt, initialRequest.category));
      setScreen("wizard");
    } else {
      setScreen("explore");
    }
    onInitialRequestHandled?.();
  }, [initialRequest, onInitialRequestHandled]);

  // Fetch server quota on mount / auth change
  useEffect(() => {
    let active = true;
    const fetchQuota = async () => {
      setQuotaLoading(true);
      try {
        const resp = await fetch(`/api/websites/quota?tzOffset=${getTimezoneOffsetMinutes()}`, {
          headers: buildHeaders(false),
        });
        if (!resp.ok) return;
        const data = await resp.json();
        if (active && data?.quota) {
          setQuota(data.quota as WebsiteQuotaSnapshot);
        }
      } catch {
        // Keep optimistic quota
      } finally {
        if (active) setQuotaLoading(false);
      }
    };
    void fetchQuota();
    return () => {
      active = false;
    };
  }, [idToken]);

  const persistLocalProject = (site: WebsiteProject) => {
    setLocalSites((prev) => {
      const next = [site, ...prev.filter((s) => s.id !== site.id)];
      saveLocalWebsites(next);
      return next;
    });
  };

  const handleDeleteProject = (siteId: string) => {
    setLocalSites((prev) => {
      const next = prev.filter((s) => s.id !== siteId);
      saveLocalWebsites(next);
      return next;
    });
    if (savedIdSet.has(siteId)) {
      onDeleteWebsiteFromLibrary(siteId);
    }
    if (activeProject?.id === siteId) {
      setActiveProject(null);
      setScreen("explore");
    }
    onShowToast("Website removed");
  };

  const wizardQuestions = useMemo(() => {
    return WEBSITE_WIZARD_QUESTIONS.filter((q) => {
      if (q.incomeOnly && composerCategory !== "income") {
        return false;
      }
      return true;
    });
  }, [composerCategory]);

  const effectiveIncomeIntent = useMemo(
    () => isIncomeProjectRequest(prompt, composerCategory),
    [prompt, composerCategory]
  );

  const handleSelectFilterChip = (cat: WebsiteCategoryId | "all") => {
    setGalleryFilter(cat);
    if (cat !== "all") {
      setComposerCategory(cat);
    }
  };

  const handleUseStarter = (starterId: string) => {
    const starter = WEBSITE_STARTERS.find((s) => s.id === starterId);
    if (!starter) return;
    setPrompt(starter.prompt);
    setComposerCategory(starter.category);
    setGalleryFilter(starter.category);
    setAnswers((prev) => ({
      ...prev,
      siteName: starter.defaultSiteName,
      pages: getWebsiteCategoryDef(starter.category).defaultPages,
    }));
    setScreen("explore");
    window.scrollTo({ top: 0, behavior: "smooth" });
    onShowToast(`Loaded starter: ${starter.title}`);
  };

  const handleStartResearch = async (overridePrompt?: string) => {
    const targetPrompt = (overridePrompt ?? prompt).trim();
    if (!targetPrompt) {
      onShowToast("Describe your website or project idea first.");
      return;
    }
    setLimitNotice(null);
    setIsResearching(true);
    setScreen("research");
    try {
      const resp = await fetch("/api/websites/research", {
        method: "POST",
        headers: buildHeaders(true),
        body: JSON.stringify({ prompt: targetPrompt }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.research) {
          setResearch(data.research as WebsiteIncomeResearch);
          return;
        }
      }
      setResearch(buildFallbackIncomeResearch(targetPrompt));
    } catch {
      setResearch(buildFallbackIncomeResearch(targetPrompt));
    } finally {
      setIsResearching(false);
    }
  };

  const openWizardFlow = (selectedMode?: WebsiteBuildMode) => {
    const trimmed = prompt.trim();
    if (!trimmed) {
      onShowToast("Describe the website you want to build first.");
      return;
    }
    if (selectedMode) setMode(selectedMode);
    setWizardStep(0);
    setLimitNotice(null);
    setScreen("wizard");
  };

  const handlePrimaryPromptSubmit = () => {
    const trimmed = prompt.trim();
    if (!trimmed) {
      onShowToast("Please describe the website you want to build.");
      return;
    }
    const inferredCat =
      composerCategory !== "business" ? composerCategory : inferCategoryFromPrompt(trimmed);
    if (inferredCat !== composerCategory) {
      setComposerCategory(inferredCat);
    }
    if (isIncomeProjectRequest(trimmed, inferredCat)) {
      void handleStartResearch(trimmed);
      return;
    }
    openWizardFlow(mode);
  };

  const handleStageBuild = async ({
    stage,
    siteId,
    answersOverride,
    planOverride,
    themeOverride,
    contentOverride,
    heroImageOverride,
    isRefinement = false,
    refineInstruction,
  }: {
    stage: WebsitePhaseId | "full" | "refine";
    siteId: string;
    answersOverride?: Partial<WebsiteWizardAnswers>;
    planOverride?: WebsitePlanSpec | null;
    themeOverride?: WebsiteThemeSpec | null;
    contentOverride?: WebsiteContentSpec | null;
    heroImageOverride?: string;
    isRefinement?: boolean;
    refineInstruction?: string;
  }) => {
    const resolvedAnswers = applyWizardDefaults(
      answersOverride ?? answers,
      prompt.trim() || "Professional modern website",
      composerCategory
    );

    const isConsumptiveBuild =
      !isRefinement && (stage === "full" || stage === "build");

    if (isConsumptiveBuild && quota.exhausted) {
      const msg = quota.exhaustedMessage || quota.label;
      setLimitNotice(msg);
      onShowToast(msg);
      return null;
    }

    setIsBuilding(true);
    setLimitNotice(null);

    const stagesText =
      stage === "full"
        ? [
            "Planning architecture & sections...",
            "Selecting custom typography & color theme...",
            "Writing tailored copy & layout...",
            "Rendering responsive HTML...",
          ]
        : stage === "plan"
        ? ["Drafting website structure & navigation..."]
        : stage === "design"
        ? ["Preparing distinct color palette & fonts..."]
        : stage === "content"
        ? ["Writing authentic section copy & icons..."]
        : ["Building responsive multi-section HTML..."];

    let stageIdx = 0;
    setBuildProgressLabel(stagesText[0]);
    const progressTimer = window.setInterval(() => {
      stageIdx = Math.min(stageIdx + 1, stagesText.length - 1);
      setBuildProgressLabel(stagesText[stageIdx]);
    }, 1100);

    const existingProjectPayload: Partial<WebsiteProject> | undefined =
      planOverride || themeOverride || contentOverride || heroImageOverride || activeProject
        ? {
            id: siteId,
            category: composerCategory,
            prompt: prompt.trim() || resolvedAnswers.purpose,
            answers: resolvedAnswers,
            plan: planOverride || activeProject?.plan,
            theme: themeOverride || activeProject?.theme,
            content: contentOverride || activeProject?.content,
            heroImageDataUrl: heroImageOverride || activeProject?.heroImageDataUrl,
            research: research || activeProject?.research || null,
          }
        : undefined;

    try {
      const resp = await fetch("/api/websites/generate", {
        method: "POST",
        headers: buildHeaders(true),
        body: JSON.stringify({
          siteId,
          stage,
          prompt: prompt.trim() || resolvedAnswers.purpose,
          category: composerCategory,
          answers: resolvedAnswers,
          research: research || undefined,
          existingProject: existingProjectPayload,
          isRefinement,
          refineInstruction,
          tzOffsetMinutes: getTimezoneOffsetMinutes(),
        }),
      });

      const data = await resp.json().catch(() => ({}));

      if (data?.quota) {
        setQuota(data.quota as WebsiteQuotaSnapshot);
      }

      if (resp.status === 429) {
        const msg =
          typeof data?.error === "string"
            ? data.error
            : `Daily limit of ${DAILY_WEBSITE_LIMIT} websites reached. Refills tomorrow.`;
        setLimitNotice(msg);
        onShowToast(msg);
        return null;
      }

      if (resp.ok && data?.project) {
        const built = data.project as WebsiteProject;
        setDraftPlan(built.plan);
        setDraftTheme(built.theme);
        setDraftContent(built.content);

        if (stage === "full" || stage === "build" || stage === "preview" || stage === "refine") {
          setActiveProject(built);
          persistLocalProject(built);
          if (user) {
            onSaveWebsiteToLibrary(built);
          }
          setScreen("preview");
        }
        return built;
      }

      // Deterministic offline fallback if API returns non-429 error
      const fallbackBase = buildDeterministicWebsiteSpec({
        id: siteId,
        category: composerCategory,
        prompt: prompt.trim() || resolvedAnswers.purpose,
        answers: resolvedAnswers,
        research: research || undefined,
      });

      if (isConsumptiveBuild) {
        const localConsume = consumeWebsiteQuotaSlot(
          { dayKey: quota.dayKey, used: quota.used, updatedAt: Date.now() },
          { siteId, isRefinement: false, tzOffsetMinutes: getTimezoneOffsetMinutes() }
        );
        if (!localConsume.allowed) {
          setQuota(localConsume.snapshot);
          const msg = localConsume.snapshot.exhaustedMessage || localConsume.snapshot.label;
          setLimitNotice(msg);
          onShowToast(msg);
          return null;
        }
        setQuota(localConsume.snapshot);
      }

      const finalPlan = planOverride || fallbackBase.plan;
      const finalTheme = themeOverride || fallbackBase.theme;
      const finalContent = contentOverride || fallbackBase.content;
      const heroImg = heroImageOverride || activeProject?.heroImageDataUrl;
      const html = renderWebsiteHtml({
        category: composerCategory,
        plan: finalPlan,
        theme: finalTheme,
        content: finalContent,
        heroImageDataUrl: heroImg,
      });

      const now = Date.now();
      const builtProject: WebsiteProject = {
        ...fallbackBase,
        plan: finalPlan,
        theme: finalTheme,
        content: finalContent,
        heroImageDataUrl: heroImg,
        html,
        createdAt: activeProject?.id === siteId ? activeProject.createdAt : now,
        updatedAt: now,
      };

      setDraftPlan(builtProject.plan);
      setDraftTheme(builtProject.theme);
      setDraftContent(builtProject.content);

      if (stage === "full" || stage === "build" || stage === "preview" || stage === "refine") {
        setActiveProject(builtProject);
        persistLocalProject(builtProject);
        if (user) {
          onSaveWebsiteToLibrary(builtProject);
        }
        setScreen("preview");
      }
      return builtProject;
    } catch {
      const fallbackBase = buildDeterministicWebsiteSpec({
        id: siteId,
        category: composerCategory,
        prompt: prompt.trim() || resolvedAnswers.purpose,
        answers: resolvedAnswers,
        research: research || undefined,
      });
      const finalPlan = planOverride || fallbackBase.plan;
      const finalTheme = themeOverride || fallbackBase.theme;
      const finalContent = contentOverride || fallbackBase.content;
      const heroImg = heroImageOverride || activeProject?.heroImageDataUrl;
      const html = renderWebsiteHtml({
        category: composerCategory,
        plan: finalPlan,
        theme: finalTheme,
        content: finalContent,
        heroImageDataUrl: heroImg,
      });
      const now = Date.now();
      const builtProject: WebsiteProject = {
        ...fallbackBase,
        plan: finalPlan,
        theme: finalTheme,
        content: finalContent,
        heroImageDataUrl: heroImg,
        html,
        createdAt: now,
        updatedAt: now,
      };
      setDraftPlan(builtProject.plan);
      setDraftTheme(builtProject.theme);
      setDraftContent(builtProject.content);
      if (stage === "full" || stage === "build" || stage === "preview" || stage === "refine") {
        setActiveProject(builtProject);
        persistLocalProject(builtProject);
        setScreen("preview");
      }
      return builtProject;
    } finally {
      window.clearInterval(progressTimer);
      setIsBuilding(false);
      setBuildProgressLabel("");
    }
  };

  const handleFinishWizardAndStart = async (skipAllRemaining = false) => {
    const finalAnswers = applyWizardDefaults(
      skipAllRemaining ? {} : answers,
      prompt.trim() || "Professional website",
      composerCategory
    );
    setAnswers(finalAnswers);
    const newSiteId = `site-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setDraftSiteId(newSiteId);

    if (mode === "one-go") {
      await handleStageBuild({
        stage: "full",
        siteId: newSiteId,
        answersOverride: finalAnswers,
      });
    } else {
      setActivePhase("plan");
      setScreen("phases");
      await handleStageBuild({
        stage: "plan",
        siteId: newSiteId,
        answersOverride: finalAnswers,
      });
    }
  };

  const handleAdvancePhase = async (nextPhase: WebsitePhaseId) => {
    setActivePhase(nextPhase);
    const sid = draftSiteId || `site-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (!draftSiteId) setDraftSiteId(sid);
    await handleStageBuild({
      stage: nextPhase,
      siteId: sid,
      planOverride: draftPlan,
      themeOverride: draftTheme,
      contentOverride: draftContent,
    });
  };

  const handleRefineCurrentProject = async (instruction: string) => {
    if (!activeProject) return;
    setIsRefining(true);
    try {
      await handleStageBuild({
        stage: "refine",
        siteId: activeProject.id,
        answersOverride: activeProject.answers,
        planOverride: activeProject.plan,
        themeOverride: activeProject.theme,
        contentOverride: activeProject.content,
        heroImageOverride: activeProject.heroImageDataUrl,
        isRefinement: true,
        refineInstruction: instruction,
      });
      onShowToast("Website updated");
    } finally {
      setIsRefining(false);
    }
  };

  const handleGenerateHeroImage = async () => {
    if (!activeProject || !user) return;
    setIsGeneratingHeroImage(true);
    try {
      const resp = await fetch("/api/image", {
        method: "POST",
        headers: buildHeaders(true),
        body: JSON.stringify({
          prompt: `Clean architectural editorial photography banner for ${activeProject.plan.siteName}, ${activeProject.content.heroHeadline}, ${activeProject.category}, natural lighting, no text overlay`,
          aspectRatio: "16:9",
        }),
      });
      const data = await resp.json().catch(() => ({}));
      const url = typeof data?.imageUrl === "string" ? data.imageUrl : "";
      if (!url) {
        onShowToast("Using crafted visual — hero photo unavailable right now.");
        return;
      }
      const updatedHtml = renderWebsiteHtml({
        category: activeProject.category,
        plan: activeProject.plan,
        theme: activeProject.theme,
        content: activeProject.content,
        heroImageDataUrl: url,
      });
      const updatedSite: WebsiteProject = {
        ...activeProject,
        heroImageDataUrl: url,
        html: updatedHtml,
        updatedAt: Date.now(),
      };
      setActiveProject(updatedSite);
      persistLocalProject(updatedSite);
      onSaveWebsiteToLibrary(updatedSite);
      onShowToast("Hero photo added to website");
    } catch {
      onShowToast("Could not load hero photo right now.");
    } finally {
      setIsGeneratingHeroImage(false);
    }
  };

  const handleExportCardHtml = (site: WebsiteProject) => {
    const blob = new Blob([site.html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const slug = site.plan.siteName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "website";
    a.download = `${slug}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const openSavedProject = (site: WebsiteProject) => {
    setActiveProject(site);
    setPrompt(site.prompt);
    setComposerCategory(site.category);
    setDraftSiteId(site.id);
    setDraftPlan(site.plan);
    setDraftTheme(site.theme);
    setDraftContent(site.content);
    setResearch(site.research || null);
    setScreen("preview");
  };

  const themeOptionsForCategory = useMemo(() => {
    const pool = DISTINCT_SITE_THEMES[composerCategory] || DISTINCT_SITE_THEMES.business;
    const extras = [
      pickThemeForSite({ category: composerCategory, prompt, stylePreference: "Bold Dark Studio" }),
      pickThemeForSite({ category: composerCategory, prompt, stylePreference: "Warm Craft" }),
      pickThemeForSite({ category: composerCategory, prompt, stylePreference: "Minimalist Tech" }),
    ];
    const map = new Map<string, WebsiteThemeSpec>();
    for (const t of [...pool, ...extras]) {
      map.set(t.id, t);
    }
    return Array.from(map.values());
  }, [composerCategory, prompt]);

  const currentQuestion = wizardQuestions[wizardStep] || wizardQuestions[0];
  const categoryDefaultPages = useMemo(
    () => getWebsiteCategoryDef(composerCategory).defaultPages,
    [composerCategory]
  );

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Top Builder Composer */}
        {screen !== "preview" && (
          <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                    Website Builder
                  </h1>
                  <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                    Build complete, responsive HTML websites in phases or one go
                  </p>
                </div>
              </div>

              <div className="text-xs sm:text-sm font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                {quotaLoading ? "Checking daily quota..." : quota.label}
              </div>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to chat</span>
                </button>
              )}
            </div>

            {limitNotice && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium">{limitNotice}</p>
                  <p className="text-xs opacity-85 mt-0.5">
                    You can still open, preview, refine, and export any of your existing websites today.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <label htmlFor="website-prompt-box" className="sr-only">
                Describe the website you want to build
              </label>
              <textarea
                id="website-prompt-box"
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe your website or online project (e.g., 'A specialty coffee roaster in Portland with subscriptions' or 'An online digital print shop earning passive income')..."
                className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-4 py-3 text-sm sm:text-[15px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-y min-h-[96px]"
              />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
                  <label
                    htmlFor="website-category-select"
                    className="text-xs font-medium text-zinc-500 dark:text-zinc-400 shrink-0"
                  >
                    Category
                  </label>
                  <select
                    id="website-category-select"
                    value={composerCategory}
                    onChange={(e) => setComposerCategory(e.target.value as WebsiteCategoryId)}
                    className="w-full sm:w-64 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 min-h-[44px]"
                  >
                    {WEBSITE_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>

                  <div
                    className="inline-flex items-center rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-1 self-start sm:self-auto"
                    role="group"
                    aria-label="Build mode"
                  >
                    <button
                      type="button"
                      onClick={() => setMode("one-go")}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        mode === "one-go"
                          ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                          : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>One go</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode("phases")}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        mode === "phases"
                          ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs"
                          : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Build in phases</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {effectiveIncomeIntent ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleStartResearch()}
                        disabled={isResearching || isBuilding}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
                      >
                        {isResearching ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Search className="w-4 h-4" />
                        )}
                        <span>Research Project &amp; Plan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openWizardFlow()}
                        disabled={isBuilding}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
                      >
                        <span>Skip Research</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openWizardFlow()}
                        disabled={isBuilding}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
                      >
                        <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Customize &amp; Build</span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePrimaryPromptSubmit}
                        disabled={isBuilding || quota.exhausted}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
                      >
                        <span>{mode === "phases" ? "Start Phases" : "Build Now"}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {isBuilding && (
              <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 flex items-center gap-3 text-sm text-blue-900 dark:text-blue-200">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{buildProgressLabel || "Building your website..."}</span>
              </div>
            )}
          </section>
        )}

        {/* SCREEN: INCOME RESEARCH */}
        {screen === "research" && (
          <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Compass className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <span>Online Project Research</span>
                </h2>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                  {research?.groundingLabel || "Researching market reality, revenue model, and real sources..."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScreen("explore")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer self-start"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            </div>

            {isResearching ? (
              <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Searching live web sources &amp; analyzing business model...
                </p>
              </div>
            ) : research ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-1.5">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      What This Project Is
                    </h3>
                    <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                      {research.summary}
                    </p>
                  </div>

                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-emerald-600" />
                      <span>How It Earns</span>
                    </h3>
                    <ul className="space-y-1.5 text-sm text-zinc-600 dark:text-zinc-300 list-disc pl-5">
                      {research.howItEarns.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      <ListChecks className="w-4 h-4 text-blue-600" />
                      <span>Realistic Steps to Launch</span>
                    </h3>
                    <ol className="space-y-1.5 text-sm text-zinc-600 dark:text-zinc-300 list-decimal pl-5">
                      {research.realisticSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-amber-600" />
                      <span>Costs &amp; Risks</span>
                    </h3>
                    <ul className="space-y-1.5 text-sm text-zinc-600 dark:text-zinc-300 list-disc pl-5">
                      {research.costsAndRisks.map((risk, i) => (
                        <li key={i}>{risk}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {research.sources.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Websites Found ({research.sources.length})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {research.sources
                        .filter((src) => isSafeExternalHttpUrl(src.url))
                        .map((src, idx) => (
                          <a
                            key={`${src.url}-${idx}`}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {src.title}
                              </p>
                              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                {src.url}
                              </p>
                            </div>
                            <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" />
                          </a>
                        ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => openWizardFlow("phases")}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer min-h-[44px]"
                  >
                    <Layers className="w-4 h-4" />
                    <span>Customize in Phases</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openWizardFlow("one-go")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-sm font-semibold transition-colors cursor-pointer min-h-[44px]"
                  >
                    <span>Build Website from This Research</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : null}
          </section>
        )}

        {/* SCREEN: CLARIFYING WIZARD */}
        {screen === "wizard" && currentQuestion && (
          <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  Question {wizardStep + 1} of {wizardQuestions.length} · Optional
                </span>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                  {currentQuestion.label}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {currentQuestion.prompt}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleFinishWizardAndStart(true)}
                disabled={isBuilding}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer self-start sm:self-auto"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Use Smart Defaults for All</span>
              </button>
            </div>

            {currentQuestion.id === "pages" ? (
              <div className="flex flex-wrap gap-2">
                {categoryDefaultPages.map((opt) => {
                  const selectedPages = answers.pages || categoryDefaultPages;
                  const active = selectedPages.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? selectedPages.filter((p) => p !== opt)
                          : [...selectedPages, opt];
                        setAnswers((prev) => ({
                          ...prev,
                          pages: next.length > 0 ? next : [opt],
                        }));
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-sm font-medium transition-colors cursor-pointer min-h-[44px] ${
                        active
                          ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                          : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            ) : currentQuestion.id === "stylePreference" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {STYLE_PREFERENCE_OPTIONS.map((opt) => {
                  const active = (answers.stylePreference || STYLE_PREFERENCE_OPTIONS[0]) === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({
                          ...prev,
                          stylePreference: opt,
                        }))
                      }
                      className={`px-4 py-3 rounded-xl border text-left text-sm font-medium transition-colors cursor-pointer min-h-[44px] ${
                        active
                          ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                          : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            ) : currentQuestion.id === "colorPreference" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {COLOR_PALETTE_OPTIONS.map((opt) => {
                  const active = (answers.colorPreference || "auto") === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({
                          ...prev,
                          colorPreference: opt.id,
                        }))
                      }
                      className={`px-4 py-3 rounded-xl border text-left text-sm font-medium transition-colors cursor-pointer min-h-[44px] flex items-center gap-2.5 ${
                        active
                          ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                          : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {opt.accent && (
                        <span
                          className="w-4 h-4 rounded-full shrink-0 border border-zinc-300/60"
                          style={{ backgroundColor: opt.accent }}
                        />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : currentQuestion.id === "contact" ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">Email</label>
                  <input
                    type="email"
                    value={answers.contactEmail || ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, contactEmail: e.target.value }))
                    }
                    placeholder="hello@yourbrand.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">Phone</label>
                  <input
                    type="text"
                    value={answers.contactPhone || ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, contactPhone: e.target.value }))
                    }
                    placeholder="+1 (555) 234-8910"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">Location</label>
                  <input
                    type="text"
                    value={answers.location || ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, location: e.target.value }))
                    }
                    placeholder="Austin, TX or Remote"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 min-h-[44px]"
                  />
                </div>
              </div>
            ) : (
              <input
                type="text"
                value={String((answers as Record<string, unknown>)[currentQuestion.id] || "")}
                onChange={(e) =>
                  setAnswers((prev) => ({
                    ...prev,
                    [currentQuestion.id]: e.target.value,
                  }))
                }
                placeholder={currentQuestion.placeholder}
                className="w-full px-4 py-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 min-h-[44px]"
              />
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (wizardStep === 0) setScreen("explore");
                  else setWizardStep((s) => Math.max(0, s - 1));
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer min-h-[44px]"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              <div className="flex items-center gap-2">
                {wizardStep < wizardQuestions.length - 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setWizardStep((s) => s + 1)}
                      className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer min-h-[44px]"
                    >
                      Skip
                    </button>
                    <button
                      type="button"
                      onClick={() => setWizardStep((s) => s + 1)}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-sm font-semibold cursor-pointer min-h-[44px]"
                    >
                      <span>Next</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isBuilding}
                    onClick={() => void handleFinishWizardAndStart(false)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 text-sm font-semibold cursor-pointer min-h-[44px]"
                  >
                    <span>
                      {mode === "phases" ? "Start Phase 1: Plan" : "Generate Website"}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* SCREEN: 5-PHASE INTERACTIVE STEPPER */}
        {screen === "phases" && (
          <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 space-y-5">
            <div className="space-y-3">
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Website build phases
                </h2>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                  Work through the plan in order. Review each result, then continue to the next phase.
                </p>
              </div>
              <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {(
                [
                  { id: "plan", label: "1. Plan", icon: <Compass className="w-3.5 h-3.5" />, description: "Name the site, clarify its value, and choose the main action." },
                  { id: "design", label: "2. Design", icon: <Palette className="w-3.5 h-3.5" />, description: "Choose the visual theme, colors, typography, and layout." },
                  { id: "content", label: "3. Content", icon: <FileText className="w-3.5 h-3.5" />, description: "Review the headline, supporting copy, and page content." },
                  { id: "build", label: "4. Build & Preview", icon: <Eye className="w-3.5 h-3.5" />, description: "Generate responsive HTML, then inspect, refine, save, and export it." },
                ] as const
              ).map((step) => {
                const active = activePhase === step.id;
                const phaseOrder: WebsitePhaseId[] = ["plan", "design", "content", "build"];
                const currentIndex = phaseOrder.indexOf(activePhase);
                const stepIndex = phaseOrder.indexOf(step.id);
                const ready =
                  step.id === "plan" ||
                  (step.id === "design" && Boolean(draftPlan)) ||
                  (step.id === "content" && Boolean(draftTheme)) ||
                  (step.id === "build" && Boolean(draftContent));
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      onClick={() => setActivePhase(step.id)}
                      disabled={!ready}
                      aria-current={active ? "step" : undefined}
                      className={`w-full h-full min-h-28 p-3 rounded-xl border text-left transition-colors ${
                        active
                          ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40"
                          : ready
                          ? "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer"
                          : "border-zinc-200 dark:border-zinc-800 opacity-60 cursor-not-allowed"
                      }`}
                    >
                      <span className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {step.icon}
                        {step.label}
                      </span>
                      <span className="block mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                        {step.description}
                      </span>
                      <span className="block mt-2 text-[10px] font-medium uppercase tracking-wide text-blue-700 dark:text-blue-300">
                        {active ? "Current phase" : stepIndex < currentIndex ? "Complete" : ready ? "Ready" : "Up next"}
                      </span>
                    </button>
                  </li>
                );
              })}
              </ol>
              <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3">
                <p className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                  Current phase: {activePhase === "plan" ? "Plan" : activePhase === "design" ? "Design" : activePhase === "content" ? "Content" : "Build & Preview"}
                </p>
                <p className="text-xs text-blue-800 dark:text-blue-300 mt-1">
                  Next action: {activePhase === "plan" ? "Review the plan, then continue to Design." : activePhase === "design" ? "Select a theme, then continue to Content." : activePhase === "content" ? "Review the copy, then build the website." : "Generate responsive HTML; the finished website opens in Preview."}
                </p>
              </div>
              <details className="rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3">
                <summary className="cursor-pointer text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  How phased building works
                </summary>
                <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Each Next action builds on the choices above. You can revisit completed phases without losing your work. Choose <strong>One go</strong> in the builder for a single-step build instead.
                </p>
              </details>
            </div>

            {activePhase === "plan" && draftPlan && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-500 mb-1">
                      Website Name
                    </label>
                    <input
                      type="text"
                      value={draftPlan.siteName}
                      onChange={(e) =>
                        setDraftPlan({ ...draftPlan, siteName: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-500 mb-1">
                      Primary Call-to-Action Button
                    </label>
                    <input
                      type="text"
                      value={draftPlan.primaryCta}
                      onChange={(e) =>
                        setDraftPlan({ ...draftPlan, primaryCta: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">
                    Tagline
                  </label>
                  <input
                    type="text"
                    value={draftPlan.tagline}
                    onChange={(e) =>
                      setDraftPlan({ ...draftPlan, tagline: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">
                    Core Value Proposition
                  </label>
                  <textarea
                    rows={2}
                    value={draftPlan.valueProposition}
                    onChange={(e) =>
                      setDraftPlan({ ...draftPlan, valueProposition: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={isBuilding}
                    onClick={() => void handleAdvancePhase("design")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-sm font-semibold cursor-pointer min-h-[44px]"
                  >
                    <span>Next: Design &amp; Theme</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {activePhase === "design" && draftTheme && (
              <div className="space-y-4">
                <p className="text-sm text-zinc-600 dark:text-zinc-300">
                  Pick a tailored visual direction. Typography, palette, and layout style adapt per theme.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {themeOptionsForCategory.map((t) => {
                    const selected = draftTheme.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDraftTheme(t)}
                        className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? "border-blue-600 bg-blue-50/60 dark:bg-blue-950/30"
                            : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            {t.name}
                          </span>
                          <div className="flex items-center gap-1">
                            {[t.canvas, t.surface, t.accent, t.ink].map((hex, i) => (
                              <span
                                key={i}
                                className="w-4 h-4 rounded-full border border-zinc-300/60"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                          {t.displayFont} + {t.bodyFont} · {t.layoutStyle}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="flex justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActivePhase("plan")}
                    className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium cursor-pointer"
                  >
                    Back to Plan
                  </button>
                  <button
                    type="button"
                    disabled={isBuilding}
                    onClick={() => void handleAdvancePhase("content")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-sm font-semibold cursor-pointer min-h-[44px]"
                  >
                    <span>Next: Content &amp; Icons</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {activePhase === "content" && draftContent && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">
                    Hero Headline
                  </label>
                  <input
                    type="text"
                    value={draftContent.heroHeadline}
                    onChange={(e) =>
                      setDraftContent({ ...draftContent, heroHeadline: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">
                    Hero Subheadline
                  </label>
                  <textarea
                    rows={2}
                    value={draftContent.heroSubheadline}
                    onChange={(e) =>
                      setDraftContent({ ...draftContent, heroSubheadline: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1">
                    About Story
                  </label>
                  <textarea
                    rows={3}
                    value={draftContent.aboutBody}
                    onChange={(e) =>
                      setDraftContent({ ...draftContent, aboutBody: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div className="flex justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActivePhase("design")}
                    className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium cursor-pointer"
                  >
                    Back to Theme
                  </button>
                  <button
                    type="button"
                    disabled={isBuilding || quota.exhausted}
                    onClick={() => void handleAdvancePhase("build")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 text-sm font-semibold cursor-pointer min-h-[44px]"
                  >
                    <span>Build Final Website</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {activePhase === "build" && (
              <div className="py-10 text-center space-y-3">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
                <p className="text-sm text-zinc-600 dark:text-zinc-300">
                  Assembling responsive HTML website...
                </p>
              </div>
            )}
          </section>
        )}

        {/* SCREEN: LIVE PREVIEW */}
        {screen === "preview" && activeProject && (
          <WebsitePreviewFrame
            project={activeProject}
            onRefine={handleRefineCurrentProject}
            isRefining={isRefining}
            onSaveToLibrary={() => {
              onSaveWebsiteToLibrary(activeProject);
              onShowToast("Saved to Library");
            }}
            isSaved={savedIdSet.has(activeProject.id)}
            onGenerateHeroImage={handleGenerateHeroImage}
            isGeneratingImage={isGeneratingHeroImage}
            canGenerateImage={Boolean(user)}
            onBackToBuilder={() => setScreen("explore")}
          />
        )}

        {/* BELOW COMPOSER: CATEGORY CHIPS & WEBSITE GALLERY */}
        {screen === "explore" && (
          <section className="space-y-5">
            {/* Category Filter Chips */}
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Website categories">
              <button
                type="button"
                role="tab"
                aria-selected={galleryFilter === "all"}
                onClick={() => handleSelectFilterChip("all")}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
                  galleryFilter === "all"
                    ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900"
                    : "border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                All Categories
              </button>
              {WEBSITE_CATEGORIES.map((cat) => {
                const active = galleryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectFilterChip(cat.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
                      active
                        ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900"
                        : "border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* User's Saved / Generated Websites FIRST */}
            {filteredUserSites.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    Your Websites ({filteredUserSites.length})
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredUserSites.map((site) => {
                    const catLabel =
                      WEBSITE_CATEGORIES.find((c) => c.id === site.category)?.label || site.category;
                    return (
                      <div
                        key={site.id}
                        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          <div
                            className="p-4 border-b border-zinc-100 dark:border-zinc-800"
                            style={{
                              backgroundColor: site.theme.canvas,
                              color: site.theme.ink,
                            }}
                          >
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span
                                className="text-[11px] font-semibold uppercase tracking-wider"
                                style={{ color: site.theme.accent }}
                              >
                                {catLabel}
                              </span>
                              <span className="text-[11px] opacity-75">{site.theme.name}</span>
                            </div>
                            <h3 className="text-base font-semibold leading-snug line-clamp-1">
                              {site.plan.siteName}
                            </h3>
                            <p className="text-xs opacity-80 line-clamp-2 mt-1">
                              {site.plan.tagline}
                            </p>
                          </div>

                          <div className="px-4 py-3">
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                              {site.prompt}
                            </p>
                          </div>
                        </div>

                        <div className="px-4 py-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openSavedProject(site)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-xs font-medium cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Open</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportCardHtml(site)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>.html</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteProject(site.id)}
                            aria-label={`Delete ${site.plan.siteName}`}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Starter Examples Gallery */}
            <div className="space-y-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Starter Examples
                </h2>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Click any starter to load its concept into the builder above
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredStarters.map((starter) => {
                  const catLabel =
                    WEBSITE_CATEGORIES.find((c) => c.id === starter.category)?.label ||
                    starter.category;
                  const starterInk = starter.previewIsDark ? "#F8FAFC" : "#111827";
                  return (
                    <button
                      key={starter.id}
                      type="button"
                      onClick={() => handleUseStarter(starter.id)}
                      className="text-left rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-blue-400 dark:hover:border-blue-600 transition-all overflow-hidden flex flex-col justify-between cursor-pointer group"
                    >
                      <div>
                        <div
                          className="p-4 border-b border-zinc-100 dark:border-zinc-800"
                          style={{
                            backgroundColor: starter.previewBg,
                            color: starterInk,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span
                              className="text-[11px] font-semibold uppercase tracking-wider"
                              style={{ color: starter.previewAccent }}
                            >
                              {catLabel}
                            </span>
                            <div className="flex items-center gap-1">
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: starter.previewAccent }}
                              />
                              <span
                                className="w-2.5 h-2.5 rounded-full opacity-60"
                                style={{ backgroundColor: starterInk }}
                              />
                            </div>
                          </div>
                          <h3 className="text-base font-semibold leading-snug">
                            {starter.title}
                          </h3>
                          <p className="text-xs opacity-80 mt-0.5 line-clamp-1">
                            {starter.defaultSiteName}
                          </p>
                        </div>

                        <div className="p-4">
                          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 line-clamp-3 leading-relaxed">
                            {starter.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 py-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-xs font-medium text-blue-600 dark:text-blue-400">
                        <span>Use This Starter</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
