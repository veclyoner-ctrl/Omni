import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  PanelLeftOpen,
  SquarePen,
  MoreVertical,
  Share2,
  Check,
  Bell,
  X,
  Download,
} from "lucide-react";
import type {
  AppSettings,
  AppView,
  Attachment,
  ChatMessage,
  ChatThread,
  CustomApiTool,
  DataChartSpec,
  LibraryItem,
  MemoryItem,
  OmniModelId,
  ProjectItem,
  ReminderItem,
  ShareSnapshot,
  UserProfile,
  WebsiteProject,
  WorkflowTemplate,
  WebsiteIncomeResearch,
  WebsiteCategoryId,
  WebsiteBuildMode,
  InChatWebsiteFlow,
  WebsiteWizardAnswers,
} from "./types";
import { COLOR_THEMES, DEFAULT_SETTINGS, INITIAL_CREDITS, OMNI_MODELS, resolveOmniModel } from "./types";
import { Sidebar } from "./components/Sidebar";
import { ComposerBar } from "./components/ComposerBar";
import { MessageList } from "./components/MessageList";
import { ImagesView } from "./components/ImagesView";
import { WebsiteBuilderView } from "./components/WebsiteBuilderView";
import { LibraryView } from "./components/LibraryView";
import { PluginsView } from "./components/PluginsView";
import { SmartToolsView } from "./components/SmartToolsView";
import { SettingsView } from "./components/SettingsView";
import { AuthModal } from "./components/AuthModal";
import { InstallModal } from "./components/InstallModal";
import { VoiceCallModal } from "./components/VoiceCallModal";
import { GoogleGIcon, OmniLogo } from "./components/OmniLogo";
import { speakOmniText } from "./utils/tts";
import {
  dismissInstallBanner,
  isInstallBannerDismissed,
  pwaInstallStore,
  shouldShowInstallBanner,
  shouldShowInstallOption,
  shouldShowTopInstallButton,
  type InstallPromptResult,
} from "./utils/pwaInstall";
import {
  clearPendingProfileSync,
  clearPersistedSession,
  hasPendingProfileSync,
  isTokenUsable,
  loadPersistedSession,
  markPendingProfileSync,
  needsTokenRefresh,
  OMNI_SESSION_STORAGE_KEY,
  OMNI_USER_STORAGE_KEY,
  savePersistedSession,
  shouldRenderAuthModal,
  type StoredAuthSession,
} from "./utils/authSession";
import {
  advanceReminderDueAt,
  buildReminderConfirmation,
  formatReminderTime,
  isListRemindersRequest,
  loadReminders,
  parseReminderRequest,
  playReminderTone,
  saveReminders,
  unlockReminderAudio,
} from "./utils/reminders";
import {
  formatMemoriesForPrompt,
  formatMemoriesReply,
  isClearAllMemoryRequest,
  isRecallMemoryRequest,
  loadMemories,
  parseForgetRequest,
  parseRememberRequest,
  removeMatchingMemories,
  saveMemories,
} from "./utils/memory";
import {
  buildWorkflowFromPrompt,
  isWorkflowPlanRequest,
  loadWorkflows,
  saveWorkflows,
} from "./utils/workflows";
import { loadCustomTools, saveCustomTools } from "./utils/connectors";
import {
  buildDefaultPluginRecords,
  buildSelectedPluginsPromptAddon,
  clearLocalPluginState,
  createEmptyPluginState,
  disconnectPluginState,
  getPluginById,
  getVerifiedConnectedPluginIds, isBuiltInPlugin, isAccountPlugin,
  loadBuiltInPluginIds,
  saveBuiltInPluginIds,
  savePluginConnectionState,
  togglePluginSelectedForChat,
  type PluginConnectionState,
  type PluginDefinition,
  type PluginRuntimeRecord,
} from "./utils/plugins";
import { evaluateSafeMath } from "./utils/dataAnalysis";
import {
  clearImageLimit,
  detectVisualArtifactKind,
  inferImageAspectRatio,
  isClientImageIntent,
  isClientVideoIntent,
  isVideoGenerationIntent,
  isMediaNegationOrExplainOnly,
  loadImageLimit,
  resolveVisualFollowUpPrompt, resolvePreviousWorkReply, isPreviousWorkRequest,
  saveImageLimit,
  type ImageLimitState,
} from "./utils/imageLimit";
import { isUnknownViewHash, parseViewHash, viewHash, viewTitle } from "./utils/viewRouting";
import {
  applyRefillIfDue,
  consumeAllowance,
  loadAllowances,
  refundAllowance,
  saveAllowances,
  type ActiveLimitPill,
  type AllowancePool,
  type UserAllowances,
} from "./utils/allowances";
import {
  getLocalizedChatFallback,
  streamChatWithRetry,
  stripClientContinuationOverlap,
  type StreamAllowanceSnapshot,
} from "./utils/chatStream";
import {
  createInitialReplyStatus,
  transitionReplyStatus,
  type ReplyStatusState,
} from "./utils/replyStatus";
import {
  buildToolPromptAddon,
  matchToolByIntent,
  type OmniBrainTool,
} from "./utils/omniBrain";
import { guardEpistemicOutput } from "./utils/epistemicPolicy";
import { detectOmniIntent } from "./utils/omniBrainIntent";
import { buildFallbackIncomeResearch } from "./utils/websiteBuilder";
import { detectAnswerTruncation } from "./utils/answerCompleteness";
import {
  deduplicateChats,
  deleteLibraryFromIndexedDb,
  hasUnsyncedItems,
  loadLibraryFromIndexedDb,
  mergeChats,
  mergeLibraryItems,
  renameLibraryItem,
  saveLibraryToIndexedDb,
  upsertLibraryItem,
} from "./utils/libraryStore";
import { resolveViewAliasFromQuery } from "./utils/navigation";
import {
  buildClientImageFailureMessage,
  requestImageWithAutoRetry,
} from "./utils/imageRequestClient";
import {
  applyPosterTextOverlay,
  buildDeterministicPosterDataUrl,
  buildUniversalDeterministicFallbackDataUrl,
  extractPosterTextPlan,
  renderPosterCanvas,
} from "./utils/posterTextOverlay";
import { isCvPosterRequest } from "./utils/cvPoster";
import { ensureWatermarkFreeImageDataUrl } from "./utils/watermarkCrop";

let cachedGeoLocation: { coords: { latitude: number; longitude: number }; fetchedAt: number } | null = null;

interface PendingRequest {
  text?: string;
  attachments?: Attachment[];
  view?: AppView;
  pluginId?: string;
}

const STORAGE_KEYS = {
  user: OMNI_USER_STORAGE_KEY,
  session: OMNI_SESSION_STORAGE_KEY,
  chats: "omni_chats_v1",
  projects: "omni_projects_v1",
  library: "omni_library_v1",
  settings: "omni_settings_v1",
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v));
  } catch {
    // ignore quota errors
  }
}

function TwoLineMenuIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="4" y1="9" x2="20" y2="9" />
      <line x1="4" y1="15" x2="15" y2="15" />
    </svg>
  );
}

export default function App() {
  const sendLockRef = useRef(false);
  const lastSendRef = useRef("");
  const silentRefreshInFlightRef = useRef(false);
  const pwaState = useSyncExternalStore(
    pwaInstallStore.subscribe,
    pwaInstallStore.getSnapshot,
    pwaInstallStore.getServerSnapshot
  );
  const isInstalled = pwaState.isInstalled;
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(() =>
    isInstallBannerDismissed()
  );

  const openInstallSheet = () => {
    pwaInstallStore.prepareSheet();
    setInstallModalOpen(true);
  };

  const handleConfirmInstallDialog = (): Promise<InstallPromptResult> => {
    return pwaInstallStore.confirmInstall();
  };

  const handleInstall = () => {
    if (isInstalled) return;
    openInstallSheet();
  };

  const handleDismissInstallBanner = () => {
    dismissInstallBanner();
    setInstallBannerDismissed(true);
  };

  // Restore persisted session BEFORE rendering any login UI (never clears storage on expiry)
  const [authReady, setAuthReady] = useState(false);
  const [initialRestored] = useState(() => loadPersistedSession());
  const initialSession: StoredAuthSession | null = initialRestored.session;
  const [user, setUser] = useState<UserProfile | null>(
    () => initialSession?.profile ?? null
  );
  const [idToken, setIdToken] = useState<string | null>(
    () => (initialSession?.idToken ? initialSession.idToken : null)
  );
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number>(
    () => initialSession?.expiresAt ?? 0
  );
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = loadJson<Partial<AppSettings>>(STORAGE_KEYS.settings, {});
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...saved };
    if (!OMNI_MODELS.some((m) => m.id === merged.model)) {
      merged.model = DEFAULT_SETTINGS.model;
    }
    if (!saved.voiceRateCustomized && (saved.voiceRate === 1.0 || saved.voiceRate === 0.85)) {
      merged.voiceRate = DEFAULT_SETTINGS.voiceRate;
    }
    return merged;
  });
  const [chats, setChats] = useState<ChatThread[]>(() =>
    deduplicateChats(loadJson<ChatThread[]>(STORAGE_KEYS.chats, []), true)
  );
  useEffect(() => { const onStorage = (e: StorageEvent) => { if (e.key !== STORAGE_KEYS.chats || !e.newValue) return; try { const incoming = JSON.parse(e.newValue) as ChatThread[]; if (Array.isArray(incoming)) setChats((prev) => mergeChats(prev, incoming)); } catch {} }; window.addEventListener("storage", onStorage); return () => window.removeEventListener("storage", onStorage); }, []); const [projects, setProjects] = useState<ProjectItem[]>(() =>
    loadJson<ProjectItem[]>(STORAGE_KEYS.projects, [])
  );
  const [library, setLibrary] = useState<LibraryItem[]>(() =>
    mergeLibraryItems(loadJson<LibraryItem[]>(STORAGE_KEYS.library, []), [])
  );

  const [activeView, setActiveView] = useState<AppView>(() => { const fromHash = typeof window !== "undefined" ? parseViewHash(window.location.hash) : null; if (fromHash) return fromHash; try { const v = localStorage.getItem("omni-active-view"); return v && ["chat","images","websiteBuilder","library","plugins","tools","settings"].includes(v) ? (v as AppView) : "chat"; } catch { return "chat"; } });
  const [notFoundHash, setNotFoundHash] = useState<string | null>(() => (typeof window !== "undefined" && isUnknownViewHash(window.location.hash) ? window.location.hash : null)); const [imagesInitialPreset, setImagesInitialPreset] = useState<string | null>(null);
  const [websiteBuilderRequest, setWebsiteBuilderRequest] = useState<{
    prompt: string;
    category: WebsiteCategoryId;
    buildMode: WebsiteBuildMode;
    research?: WebsiteIncomeResearch | null;
  } | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(() => { try { const id = localStorage.getItem("omni-current-chat"); return id && chats.some((c) => c.id === id) ? id : null; } catch { return null; } });
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const retryingImageIdsRef = useRef<Set<string>>(new Set());

  const [dotsOpen, setDotsOpen] = useState(false);
  const dotsRef = useRef<HTMLDivElement>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [authOpen, setAuthOpen] = useState(false);
  const [authAutoPrompt, setAuthAutoPrompt] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [voiceCallOpen, setVoiceCallOpen] = useState(false);
  const pendingRequestRef = useRef<PendingRequest | null>(null);
  const serverStateAvailableRef = useRef<boolean | null>(null);
  const latestUserRef = useRef<UserProfile | null>(initialSession?.profile ?? null);
  const profileSyncTimerRef = useRef<number | null>(null);

  const [sharedSnapshot, setSharedSnapshot] = useState<ShareSnapshot | null>(null);
  const [reminders, setReminders] = useState<ReminderItem[]>(() => loadReminders());
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [workflows, setWorkflows] = useState<WorkflowTemplate[]>(() => loadWorkflows());
  const [customTools, setCustomTools] = useState<CustomApiTool[]>(() => loadCustomTools());
  const [pluginState, setPluginState] = useState<PluginConnectionState>(() => {
    const initialBuiltIns = loadBuiltInPluginIds();
    return {
      connectedIds: initialBuiltIns,
      pendingIds: [],
      selectedForChatIds: initialBuiltIns,
      updatedAt: Date.now(),
    };
  });
  const [enabledBuiltInIds, setEnabledBuiltInIds] = useState<string[]>(() =>
    loadBuiltInPluginIds()
  );
  const [pluginRecords, setPluginRecords] = useState<Record<string, PluginRuntimeRecord>>(() =>
    buildDefaultPluginRecords()
  );
  const [pluginStatusLoading, setPluginStatusLoading] = useState(false);
  const [pluginStatusError, setPluginStatusError] = useState<string | null>(null);
  const [connectingPluginId, setConnectingPluginId] = useState<string | null>(null);
  const [disconnectingPluginId, setDisconnectingPluginId] = useState<string | null>(null);
  const [pluginErrors, setPluginErrors] = useState<Record<string, string>>({});
  const [pendingConnectPluginId, setPendingConnectPluginId] = useState<string | null>(null);   const [accountCredentials, setAccountCredentials] = useState<Record<string, Record<string, string>>>(() => loadJson("omni_account_plugins_v1", {}));

  const updatePluginState = (updater: (prev: PluginConnectionState) => PluginConnectionState) => {
    setPluginState((prev) => {
      const next = updater(prev);
      savePluginConnectionState(next);
      return next;
    });
  };

  const syncCombinedPluginState = useCallback(
    (
      nextOAuthRecords: Readonly<Record<string, PluginRuntimeRecord>>,
      nextBuiltIns: readonly string[],
      isSignedInNow: boolean
    ) => {
      const builtInSet = new Set(nextBuiltIns);
      const oauthConnected = isSignedInNow
        ? getVerifiedConnectedPluginIds(nextOAuthRecords, true).filter(
            (id) => !isBuiltInPlugin(id)
          )
        : [];
      const accountConnected = isSignedInNow ? Object.keys(accountCredentials).filter((id) => isAccountPlugin(id)) : [];       const combinedConnected = Array.from(new Set([...nextBuiltIns, ...oauthConnected, ...accountConnected]));
      const combinedSet = new Set(combinedConnected);
      setPluginState((prev) => {
        const preservedSelected = prev.selectedForChatIds.filter((id) => combinedSet.has(id));
        const next: PluginConnectionState = {
          connectedIds: combinedConnected,
          pendingIds: [],
          selectedForChatIds: preservedSelected.length > 0 || prev.selectedForChatIds.length === 0
            ? preservedSelected
            : Array.from(builtInSet),
          updatedAt: Date.now(),
        };
        if (isSignedInNow) {
          savePluginConnectionState(next);
        } else {
          clearLocalPluginState();
        }
        return next;
      });
    },
    []
  );

  const applyPluginStatusPayload = useCallback(
    (
      list: PluginRuntimeRecord[] | undefined,
      isSignedInNow: boolean
    ) => {
      const nextRecords = buildDefaultPluginRecords();
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item && typeof item.id === "string" && !isBuiltInPlugin(item.id)) {
            nextRecords[item.id] = item;
          }
        }
      }
      setPluginRecords(nextRecords);
      syncCombinedPluginState(nextRecords, enabledBuiltInIds, isSignedInNow);
    },
    [enabledBuiltInIds, syncCombinedPluginState]
  );

  const fetchPluginStatus = useCallback(
    async (overrideToken?: string, overrideSignedIn?: boolean) => {
      setPluginStatusLoading(true);
      setPluginStatusError(null);
      try {
        const token = overrideToken ?? idToken;
        const res = await fetch("/api/plugins/status", {
          method: "GET",
          credentials: "same-origin",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) {
          throw new Error("Could not load plugin connection status. Please try again.");
        }
        const data = (await res.json()) as {
          authenticated?: boolean;
          plugins?: PluginRuntimeRecord[];
        };
        const signedIn =
          typeof overrideSignedIn === "boolean"
            ? overrideSignedIn
            : Boolean(data.authenticated && (overrideToken || latestUserRef.current));
        applyPluginStatusPayload(data.plugins, signedIn);
      } catch (err) {
        setPluginStatusError(
          err instanceof Error
            ? err.message
            : "Could not load plugin connection status. Please try again."
        );
      } finally {
        setPluginStatusLoading(false);
      }
    },
    [idToken, applyPluginStatusPayload]
  );

  useEffect(() => {
    void fetchPluginStatus(idToken || undefined, Boolean(user));
  }, [user?.id, fetchPluginStatus]);

  // Combined records passed to PluginsView & SettingsView so all surfaces match 100%
  const effectivePluginRecords = useMemo(() => {
    const merged: Record<string, PluginRuntimeRecord> = { ...pluginRecords };
    const builtInSet = new Set(enabledBuiltInIds);
    for (const id of Object.keys(merged)) {
      if (isAccountPlugin(id) && accountCredentials[id]) { merged[id] = { id, kind: "oauth", available: true, status: user ? "connected" : "disconnected", accountLabel: accountCredentials[id].accountLabel }; } else if (isBuiltInPlugin(id)) { merged[id] = {
          id,
          kind: "builtin",
          available: true,
          status: builtInSet.has(id) ? "connected" : "disconnected",
        };
      }
    }
    return merged;
  }, [pluginRecords, enabledBuiltInIds, accountCredentials, user]);

  const builtInEnabledObjects = useMemo(
    () =>
      enabledBuiltInIds
        .map((id) => getPluginById(id))
        .filter((p): p is PluginDefinition => Boolean(p)),
    [enabledBuiltInIds]
  );

  const verifiedOAuthConnectedIds = useMemo(
    () =>
      user
        ? getVerifiedConnectedPluginIds(pluginRecords, true).filter(
            (id) => !isBuiltInPlugin(id)
          )
        : [],
    [pluginRecords, user]
  );

  const connectedPluginObjects = useMemo(
    () =>
      user
        ? verifiedOAuthConnectedIds
            .map((id) => getPluginById(id))
            .filter((p): p is PluginDefinition => Boolean(p))
        : [],
    [user, verifiedOAuthConnectedIds]
  );
  const [pendingCharts, setPendingCharts] = useState<DataChartSpec[]>([]);
  const [activeReminderAlert, setActiveReminderAlert] = useState<{
    item: ReminderItem;
    soundBlocked: boolean;
  } | null>(null);
  const [imageLimit, setImageLimit] = useState<ImageLimitState | null>(() =>
    loadImageLimit(initialSession?.profile?.email)
  );
  const [allowances, setAllowances] = useState<UserAllowances>(() =>
    initialSession?.profile?.allowances
      ? applyRefillIfDue(initialSession.profile.allowances).state
      : loadAllowances(initialSession?.profile?.email)
  );
  const [activeLimitPill, setActiveLimitPill] = useState<ActiveLimitPill | null>(null);
  const [explicitMediaLimitJustHit, setExplicitMediaLimitJustHit] = useState(false);
  const [activeTool, setActiveTool] = useState<OmniBrainTool | null>(null);
  const [smartToolsTab, setSmartToolsTab] = useState<"brain" | "video" | "bmi" | "zakat" | "percentage" | "discount" | "units" | "whatsapp" | "cv" | "ai">("brain");
  const [pendingVideoPrompt, setPendingVideoPrompt] = useState<string | null>(null); useEffect(() => { try { if (activeView !== "share") localStorage.setItem("omni-active-view", activeView); if (activeChatId) localStorage.setItem("omni-current-chat", activeChatId); else localStorage.removeItem("omni-current-chat"); if (smartToolsTab !== "brain") localStorage.setItem("omni-smart-tab", smartToolsTab); } catch {} }, [activeView, activeChatId, smartToolsTab]);

  // Sync per-user image limit and allowance pools on login/logout
  useEffect(() => {
    const syncedAllowances = user?.allowances
      ? applyRefillIfDue(user.allowances).state
      : loadAllowances(user?.email);
    setAllowances(syncedAllowances);
    saveAllowances(syncedAllowances, user?.email);
    if (syncedAllowances.imagesRemaining > 0 && (syncedAllowances.imagesUsed ?? 0) === 0) {
      // Never block a new/unused user with a leftover 24h or stale image limit entry
      clearImageLimit(user?.email);
      setImageLimit(null);
    } else {
      setImageLimit(loadImageLimit(user?.email));
    }
    setActiveLimitPill(null);
    setExplicitMediaLimitJustHit(false);
  }, [user?.email, user?.allowances]);

  const persistAllowances = (next: UserAllowances) => {
    setAllowances(next);
    saveAllowances(next, user?.email);
  };

  const syncAllowanceFromServer = (snapshot?: StreamAllowanceSnapshot) => {
    if (!snapshot) return;
    const next: UserAllowances = {
      ...allowances,
      source: "supabase",
      nextRefillAt:
        typeof snapshot.nextRefillAt === "number"
          ? snapshot.nextRefillAt
          : allowances.nextRefillAt,
    };
    if (snapshot.pool === "images") {
      next.imagesRemaining = Math.max(0, Math.min(snapshot.limit, snapshot.remaining));
      next.imagesLimit = snapshot.limit;
      next.imagesUsed = Math.max(next.imagesUsed ?? 0, snapshot.limit - next.imagesRemaining);
    } else if (snapshot.pool === "chat") {
      next.chatRemaining = Math.max(0, Math.min(snapshot.limit, snapshot.remaining));
      next.chatLimit = snapshot.limit;
    } else {
      next.videoRemaining = Math.max(0, Math.min(snapshot.limit, snapshot.remaining));
      next.videoLimit = snapshot.limit;
    }
    persistAllowances(next);
    if (user && idToken && sessionExpiresAt > Date.now()) {
      persistSession({ ...user, allowances: next }, idToken, sessionExpiresAt);
    }
  };

  const tryConsumePool = (_pool: AllowancePool): { ok: boolean; limitedUntil: number | null } => {
    // App-level allowance limits disabled — signed-in and guest use is unlimited.
    return { ok: true, limitedUntil: null };
  };

  const handleLimitPillExpired = () => {
    const { state } = applyRefillIfDue(allowances, Date.now());
    persistAllowances(state);
    setActiveLimitPill(null);
    setExplicitMediaLimitJustHit(false);
  };

  const handleComposerChange = (nextVal: string) => {
    setInput(nextVal);
    if (explicitMediaLimitJustHit) {
      setExplicitMediaLimitJustHit(false);
    }
    if (activeLimitPill && activeLimitPill.pool !== "chat") {
      setActiveLimitPill(null);
    }
  };

  const removeAssistantPlaceholder = (chatId: string, assistantId: string) => {
    setChats((prev) => {
      const next = prev.map((c) =>
        c.id === chatId
          ? { ...c, messages: c.messages.filter((m) => m.id !== assistantId) }
          : c
      );
      saveJson(STORAGE_KEYS.chats, next);
      return next;
    });
  };

  const persistImageLimit = (_next: ImageLimitState, _fromExplicitChatAttempt = false) => {
    // App-level image limit/countdown disabled — never lock the UI or show timer pills.
    clearImageLimit(user?.email);
    setImageLimit(null);
    setActiveLimitPill(null);
    setExplicitMediaLimitJustHit(false);
  };

  const handleImageLimitExpired = () => {
    clearImageLimit(user?.email);
    setImageLimit(null);
    handleLimitPillExpired();
  };

  // Sync color theme CSS variables and dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    const themeMeta = COLOR_THEMES.find((t) => t.id === settings.theme) ?? COLOR_THEMES[0];
    root.setAttribute("data-theme", themeMeta.id);
    if (themeMeta.isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [settings.theme]);

  // Unlock WebAudio on first user interaction for reminder chimes
  useEffect(() => {
    const onFirstTap = () => {
      unlockReminderAudio();
      window.removeEventListener("pointerdown", onFirstTap);
    };
    window.addEventListener("pointerdown", onFirstTap, { once: true });
    return () => window.removeEventListener("pointerdown", onFirstTap);
  }, []);

  // Poll due reminders every 15s while browser/app is open
  useEffect(() => {
    const checkReminders = () => {
      const now = Date.now();
      setReminders((prev) => {
        let changed = false;
        let triggered: ReminderItem | null = null;
        const next = prev.map((r) => {
          if (!r.enabled || r.dueAt > now) return r;
          // Prevent double-firing within 60s
          if (r.lastTriggeredAt && now - r.lastTriggeredAt < 60_000) return r;
          changed = true;
          triggered = r;
          return advanceReminderDueAt(r, now);
        });
        if (changed) {
          saveReminders(next);
          if (triggered) {
            const alertItem: ReminderItem = triggered;
            if (settings.reminderSound ?? true) {
              void playReminderTone().then((played) => {
                setActiveReminderAlert({ item: alertItem, soundBlocked: !played });
              });
            } else {
              setActiveReminderAlert({ item: alertItem, soundBlocked: false });
            }
            if (
              typeof window !== "undefined" &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              try {
                new Notification("Omni Reminder", {
                  body: alertItem.title,
                  tag: alertItem.id,
                });
              } catch {
                // ignore notification constructor errors on restricted browsers
              }
            }
          }
          return next;
        }
        return prev;
      });
    };
    checkReminders();
    const timer = window.setInterval(checkReminders, 15_000);
    return () => window.clearInterval(timer);
  }, [settings.reminderSound]);

  // Check URL for ?share=<id> and ?view=<view> (including ?view=poster -> Images Poster preset)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (window.location.hash.startsWith("#share=")) { try { const raw = window.location.hash.slice(7).replace(/-/g, "+").replace(/_/g, "/"); const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)); const parsed = JSON.parse(new TextDecoder().decode(bytes)); if (Array.isArray(parsed?.messages) && parsed.messages.length) { setSharedSnapshot({ id: "encoded", createdAt: Date.now(), title: String(parsed.title || "Shared chat"), messages: parsed.messages }); setActiveView("share"); } } catch {} } const shareId = params.get("share");
    if (shareId) {
      fetch(`/api/share/${encodeURIComponent(shareId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((snap) => {
          if (snap) {
            setSharedSnapshot(snap);
            setActiveView("share");
          }
        })
        .catch(() => {});
      return;
    }
    const resolved = resolveViewAliasFromQuery(params.get("view"));
    if (resolved) {
      if (resolved.imagesPreset) {
        setImagesInitialPreset(resolved.imagesPreset);
      }
      setActiveView(resolved.view);
    }
  }, []);

  const clearSession = () => {
    latestUserRef.current = null;
    if (profileSyncTimerRef.current !== null) {
      window.clearTimeout(profileSyncTimerRef.current);
      profileSyncTimerRef.current = null;
    }
    clearPendingProfileSync();
    setUser(null);
    setIdToken(null);
    setSessionExpiresAt(0);
    clearPersistedSession();
  };

  // Pure check: never wipes storage or pops up a login modal on expiry
  const getValidIdToken = (): string | null => {
    return isTokenUsable(idToken, sessionExpiresAt) ? idToken : null;
  };

  const buildAuthHeaders = (includeJson = false): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (includeJson) headers["Content-Type"] = "application/json";
    const token = getValidIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  };

  const persistSession = (profile: UserProfile, token: string, expiresAt: number) => {
    latestUserRef.current = profile;
    setUser(profile);
    setIdToken(token);
    setSessionExpiresAt(expiresAt);
    savePersistedSession(profile, token, expiresAt);
  };

  const scheduleBackgroundProfileSync = (credential: string, userId: string, attempt = 0) => {
    if (profileSyncTimerRef.current !== null) {
      window.clearTimeout(profileSyncTimerRef.current);
      profileSyncTimerRef.current = null;
    }
    const delays = [4_000, 15_000, 45_000, 120_000];
    if (attempt >= delays.length) return;
    profileSyncTimerRef.current = window.setTimeout(async () => {
      profileSyncTimerRef.current = null;
      if (!latestUserRef.current || latestUserRef.current.id !== userId) return;
      try {
        const resp = await fetch("/api/auth/google", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential }),
        });
        if (resp.ok) {
          const data = await resp.json().catch(() => ({}));
          if (data?.profile && !data?.profileSyncPending) {
            clearPendingProfileSync();
            const currentUser = latestUserRef.current;
            if (currentUser && currentUser.id === userId) {
              const updatedProfile: UserProfile = {
                ...currentUser,
                ...data.profile,
                credits:
                  typeof data.profile.credits === "number"
                    ? data.profile.credits
                    : currentUser.credits,
              };
              const nextExp =
                typeof data.expiresAt === "number" && data.expiresAt > Date.now()
                  ? data.expiresAt
                  : sessionExpiresAt;
              persistSession(updatedProfile, credential, nextExp);
            }
            return;
          }
        }
      } catch {
        // Silent background failure — keep signed-in session untouched
      }
      scheduleBackgroundProfileSync(credential, userId, attempt + 1);
    }, delays[attempt]);
  };

  // Silent background Google token refresh (waits for GSI script, never wipes session, never opens login modal)
  const trySilentGoogleRefresh = () => {
    if (silentRefreshInFlightRef.current || !latestUserRef.current) return;
    const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
    if (!googleClientId) return;

    silentRefreshInFlightRef.current = true;
    let attempts = 0;

    const runRefresh = () => {
      const gsi = window.google?.accounts?.id;
      if (!gsi) {
        attempts += 1;
        if (attempts < 40) {
          window.setTimeout(runRefresh, 250);
          return;
        }
        silentRefreshInFlightRef.current = false;
        return;
      }

      try {
        gsi.initialize({
          client_id: googleClientId,
          auto_select: true,
          cancel_on_tap_outside: true,
          context: "use",
          callback: async (response: { credential?: string }) => {
            try {
              if (response?.credential) {
                await handleGoogleLogin(response.credential, true);
              }
            } catch {
              // Transient refresh error — keep existing persisted session intact
            } finally {
              silentRefreshInFlightRef.current = false;
            }
          },
        });
        gsi.prompt?.();
        window.setTimeout(() => {
          silentRefreshInFlightRef.current = false;
        }, 6000);
      } catch {
        silentRefreshInFlightRef.current = false;
      }
    };

    runRefresh();
  };

  // Complete boot session restoration before rendering any login UI
  useEffect(() => {
    const restored = loadPersistedSession();
    if (restored.isSignedIn && restored.session) {
      latestUserRef.current = restored.session.profile;
      setUser(restored.session.profile);
      setIdToken(restored.session.idToken || null);
      setSessionExpiresAt(restored.session.expiresAt);
      if (
        restored.hasUsableToken &&
        restored.session.idToken &&
        hasPendingProfileSync(restored.session.profile.id)
      ) {
        scheduleBackgroundProfileSync(restored.session.idToken, restored.session.profile.id, 0);
      }
    }

    // Also hydrate/verify persistent 30-day HttpOnly session cookie (auto-keeps user logged in across refreshes)
    fetch("/api/auth/session", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.authenticated || !data?.profile?.email) return;
        const serverUser = data.profile as UserProfile;
        const current = latestUserRef.current;
        const mergedProfile: UserProfile = current
          ? { ...current, ...serverUser, credits: current.credits ?? serverUser.credits ?? INITIAL_CREDITS }
          : { ...serverUser, credits: serverUser.credits ?? INITIAL_CREDITS };
        const serverExp =
          typeof data.expiresAt === "number" && data.expiresAt > Date.now()
            ? data.expiresAt
            : Date.now() + 24 * 60 * 60 * 1000;
        latestUserRef.current = mergedProfile;
        setUser(mergedProfile);
        if (!restored.session?.idToken) {
          savePersistedSession(mergedProfile, "", serverExp);
        }
      })
      .catch(() => {
        // Keep persisted local session untouched on offline/network errors
      })
      .finally(() => {
        setAuthReady(true);
      });
  }, []);

  // Silently refresh Google ID token before/after expiry or when returning to tab
  useEffect(() => {
    if (!user) return;
    if (needsTokenRefresh(sessionExpiresAt) || !isTokenUsable(idToken, sessionExpiresAt)) {
      const retryId = window.setTimeout(() => trySilentGoogleRefresh(), 1200);
      return () => window.clearTimeout(retryId);
    }
    const msUntilRefresh = Math.max(5_000, sessionExpiresAt - Date.now() - 4 * 60 * 1000);
    const timer = window.setTimeout(
      () => trySilentGoogleRefresh(),
      Math.min(msUntilRefresh, 2147483647)
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, sessionExpiresAt, idToken]);

  useEffect(() => {
    if (!user) return;
    const onVisibility = () => {
      if (document.visibilityState === "visible" && (needsTokenRefresh(sessionExpiresAt) || !isTokenUsable(idToken, sessionExpiresAt))) {
        trySilentGoogleRefresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, sessionExpiresAt, idToken]);

  // Hydrate any locally saved IndexedDB library items (images/websites) on mount
  useEffect(() => {
    let active = true;
    void loadLibraryFromIndexedDb().then((idbItems) => { if (active && idbItems.length > 0) { const byId = new Map(idbItems.filter((i) => i.dataUrl).map((i) => [i.id, i])); setChats((prev) => prev.map((c) => ({ ...c, messages: c.messages.map((m) => { const lib = byId.get(`img-${m.id}`); if (!lib?.dataUrl || m.image?.dataUrl) return m; return { ...m, statusText: undefined, isRetryingImage: false, content: /ruk gaya|stopped|Creating/i.test(m.content || "") || !m.content ? getShortGeneratedImageCaption(lib.prompt || "poster", false) : m.content, image: { dataUrl: lib.dataUrl, mimeType: lib.dataUrl.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png", prompt: lib.prompt || lib.title || "Omni poster", aspectRatio: "4:5", savedToLibrary: true } }; }) }))); }
      if (!active || idbItems.length === 0) return;
      setLibrary((prev) => {
        const merged = mergeLibraryItems(prev, idbItems);
        saveJson(STORAGE_KEYS.library, merged);
        return merged;
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // Hydrate server-persisted workspace state on mount / verified user switch (merging local + remote)
  useEffect(() => {
    if (!authReady) return;
    const token = getValidIdToken();
    const headers: Record<string, string> = token
      ? { Authorization: `Bearer ${token}` }
      : {};
    fetch("/api/state", { headers, credentials: "same-origin" })
      .then((r) => {
        const isJson =
          r.ok &&
          (r.headers.get("content-type") || "").toLowerCase().includes("application/json");
        serverStateAvailableRef.current = isJson;
        return isJson ? r.json() : null;
      })
      .then((data) => {
        if (!data) return;
        if (data.profile && token && sessionExpiresAt > Date.now()) {
          persistSession(data.profile, token, sessionExpiresAt);
        }
        if (Array.isArray(data.chats)) {
          const remoteChats = deduplicateChats(data.chats as ChatThread[], true);
          setChats((prev) => {
            const merged = mergeChats(prev, remoteChats);
            saveJson(STORAGE_KEYS.chats, merged);
            if (user && serverStateAvailableRef.current && hasUnsyncedItems(merged, remoteChats)) {
              fetch("/api/state/chats", {
                method: "PUT",
                headers: buildAuthHeaders(true),
                body: JSON.stringify({ chats: merged }, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v),
              }).catch(() => {});
            }
            return merged;
          });
        }
        if (Array.isArray(data.projects) && data.projects.length > 0) {
          setProjects(data.projects);
          saveJson(STORAGE_KEYS.projects, data.projects);
        }
        if (Array.isArray(data.library)) {
          const remoteLibrary = data.library as LibraryItem[];
          setLibrary((prev) => {
            const merged = mergeLibraryItems(prev, remoteLibrary);
            saveJson(STORAGE_KEYS.library, merged);
            void saveLibraryToIndexedDb(merged);
            if (user && serverStateAvailableRef.current && hasUnsyncedItems(merged, remoteLibrary)) {
              fetch("/api/state/library", {
                method: "PUT",
                headers: buildAuthHeaders(true),
                body: JSON.stringify({ library: merged }, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v),
              }).catch(() => {});
            }
            return merged;
          });
        }
        if (data.settings) {
          const merged: AppSettings = { ...DEFAULT_SETTINGS, ...data.settings }; if (settings.languagePreference && settings.languagePreference !== "auto") merged.languagePreference = settings.languagePreference;
          if (!OMNI_MODELS.some((m) => m.id === merged.model)) {
            merged.model = DEFAULT_SETTINGS.model;
          }
          if (
            !data.settings.voiceRateCustomized &&
            (data.settings.voiceRate === 1.0 || data.settings.voiceRate === 0.85)
          ) {
            merged.voiceRate = DEFAULT_SETTINGS.voiceRate;
          }
          setSettings(merged);
          saveJson(STORAGE_KEYS.settings, merged);
        }
      })
      .catch(() => {
        serverStateAvailableRef.current = false;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.id, idToken]);

  // Close three-dot menu on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dotsRef.current && !dotsRef.current.contains(e.target as Node)) {
        setDotsOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const persistChats = (next: ChatThread[]) => {
    const deduped = deduplicateChats(next);
    setChats(deduped);
    saveJson(STORAGE_KEYS.chats, deduped.map((c: any) => ({ ...c, messages: (c.messages || []).map((m: any) => m.image ? { ...m, image: { ...m.image, dataUrl: undefined } } : m) })));
    if (serverStateAvailableRef.current) {
      fetch("/api/state/chats", {
        method: "PUT",
        headers: buildAuthHeaders(true),
        body: JSON.stringify({ chats: deduped }, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v),
      }).catch(() => {});
    }
  };

  const persistProjects = (next: ProjectItem[]) => {
    setProjects(next);
    saveJson(STORAGE_KEYS.projects, next);
    if (serverStateAvailableRef.current) {
      fetch("/api/state/projects", {
        method: "PUT",
        headers: buildAuthHeaders(true),
        body: JSON.stringify({ projects: next }),
      }).catch(() => {});
    }
  };

  const persistLibrary = (next: LibraryItem[]) => {
    const deduped = mergeLibraryItems(next, []);
    setLibrary(deduped);
    saveJson(STORAGE_KEYS.library, deduped);
    void saveLibraryToIndexedDb(deduped);
    if (serverStateAvailableRef.current) {
      fetch("/api/state/library", {
        method: "PUT",
        headers: buildAuthHeaders(true),
        body: JSON.stringify({ library: deduped }, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v),
      }).catch(() => {});
    }
  };

  const addLibraryItem = (item: LibraryItem) => {
    setLibrary((prev) => {
      const next = upsertLibraryItem(prev, item);
      saveJson(STORAGE_KEYS.library, next);
      void saveLibraryToIndexedDb(next);
      if (serverStateAvailableRef.current) {
        fetch("/api/state/library", {
          method: "PUT",
          headers: buildAuthHeaders(true),
          body: JSON.stringify({ library: next }, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v),
        }).catch(() => {});
      }
      return next;
    });
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveJson(STORAGE_KEYS.settings, next);
      if (serverStateAvailableRef.current) {
        fetch("/api/state/settings", {
          method: "PUT",
          headers: buildAuthHeaders(true),
          body: JSON.stringify({ settings: next }),
        }).catch(() => {});
      }
      return next;
    });
  };

  const handleGoogleLogin = async (credential: string, isSilent = false) => {
    let resp: Response | null = null;
    let data: Record<string, unknown> = {};
    let lastNetworkError = false;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        resp = await fetch("/api/auth/google", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential }),
        });
        data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        if (resp.ok || (resp.status >= 400 && resp.status < 500)) {
          break;
        }
      } catch {
        lastNetworkError = true;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    if (!resp || !resp.ok || !data?.profile || typeof data.profile !== "object") {
      // Never disturb an already signed-in user during silent refresh
      if (isSilent || latestUserRef.current) return;
      const msg = lastNetworkError
        ? "Could not reach Omni right now. Please check your connection and try again."
        : typeof data?.error === "string" && !/synchronized/i.test(data.error)
        ? data.error
        : "Could not verify your Google account right now. Please try again.";
      throw new Error(msg);
    }

    const rawProfile = data.profile as UserProfile & { allowances?: UserAllowances };
    const expiresAt =
      typeof data.expiresAt === "number" && data.expiresAt > Date.now()
        ? data.expiresAt
        : Date.now() + 55 * 60 * 1000;
    const incomingAllowances: UserAllowances =
      data.allowances || rawProfile.allowances
        ? applyRefillIfDue((data.allowances || rawProfile.allowances) as UserAllowances).state
        : loadAllowances(rawProfile.email);
    saveAllowances(incomingAllowances, rawProfile.email);
    setAllowances(incomingAllowances);
    const profile: UserProfile = {
      ...rawProfile,
      allowances: incomingAllowances,
      credits:
        typeof rawProfile.credits === "number"
          ? rawProfile.credits
          : INITIAL_CREDITS,
    };
    if (latestUserRef.current && latestUserRef.current.id !== profile.id) clearAccountLocalState(); persistSession(profile, credential, expiresAt);
    setAuthOpen(false);
    setAuthAutoPrompt(false);

    if (data.profileSyncPending) {
      markPendingProfileSync(profile.id);
      scheduleBackgroundProfileSync(credential, profile.id, 0);
    } else {
      clearPendingProfileSync();
    }

    if (Array.isArray(data.chats)) {
      const remoteChats = deduplicateChats(data.chats as ChatThread[], true);
      setChats((prev) => {
        const merged = mergeChats(prev, remoteChats);
        saveJson(STORAGE_KEYS.chats, merged);
        if (hasUnsyncedItems(merged, remoteChats)) {
          fetch("/api/state/chats", {
            method: "PUT",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${credential}` },
            body: JSON.stringify({ chats: merged }, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v),
          }).catch(() => {});
        }
        return merged;
      });
    }
    if (Array.isArray(data.projects) && data.projects.length > 0) {
      setProjects(data.projects as ProjectItem[]);
      saveJson(STORAGE_KEYS.projects, data.projects);
    }
    if (Array.isArray(data.library)) {
      const remoteLibrary = data.library as LibraryItem[];
      setLibrary((prev) => {
        const merged = mergeLibraryItems(prev, remoteLibrary);
        saveJson(STORAGE_KEYS.library, merged);
        void saveLibraryToIndexedDb(merged);
        if (hasUnsyncedItems(merged, remoteLibrary)) {
          fetch("/api/state/library", {
            method: "PUT",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${credential}` },
            body: JSON.stringify({ library: merged }, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v),
          }).catch(() => {});
        }
        return merged;
      });
    }
    if (!isSilent) {
      showToast(`Welcome, ${profile.name}`);
    }
    void fetchPluginStatus(credential, true);

    // Auto-resume any pending gated request or navigation right after sign-in
    // Pass overrideToken AND overrideUser so stale React closures never re-open login.
    const pending = pendingRequestRef.current;
    pendingRequestRef.current = null;
    if (pending) {
      if (pending.pluginId) {
        setPendingConnectPluginId(pending.pluginId);
      }
      if (pending.view) {
        setActiveView(pending.view);
      } else if (pending.text || (pending.attachments && pending.attachments.length > 0)) {
        lastSendRef.current = "";
        sendLockRef.current = false;
        window.setTimeout(() => {
          void handleSend(
            pending.text || "",
            pending.attachments || [],
            credential,
            undefined,
            profile
          );
        }, 30);
      }
    }
  };

  const clearAccountLocalState = () => { try { const keep = loadJson<Partial<AppSettings>>(STORAGE_KEYS.settings, {}); Object.keys(localStorage).filter((k) => k.startsWith("omni_") || k.startsWith("omni-")).forEach((k) => localStorage.removeItem(k)); saveJson(STORAGE_KEYS.settings, { ...DEFAULT_SETTINGS, languagePreference: keep.languagePreference, theme: keep.theme }); } catch {} setChats([]); setProjects([]); setLibrary([]); setMemories([]); setReminders([]); setWorkflows([]); setCustomTools([]); setAccountCredentials({}); setActiveChatId(null); setActiveProjectId(null); };   const handleLogout = () => { clearAccountLocalState();
    fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    clearSession();
    clearLocalPluginState();
    setPluginRecords(buildDefaultPluginRecords());
    // Keep guest-local built-in plugins active, clear all account OAuth connections
    setPluginState({
      connectedIds: enabledBuiltInIds,
      pendingIds: [],
      selectedForChatIds: pluginState.selectedForChatIds.filter((id) =>
        isBuiltInPlugin(id) && enabledBuiltInIds.includes(id)
      ),
      updatedAt: Date.now(),
    });
    setPluginErrors({});
    setPluginStatusError(null);
    setConnectingPluginId(null);
    setDisconnectingPluginId(null);
    setPendingConnectPluginId(null);
    if (settings.enabledPlugins.length > 0) {
      updateSettings({ enabledPlugins: [] });
    }
    pendingRequestRef.current = null;
    try {
      window.google?.accounts?.id?.disableAutoSelect?.();
    } catch {
      // ignore
    }
    setActiveChatId(null);
    setActiveView("chat");
    showToast("Logged out");
  };

  const handleRequireAuth = (reason: string, pendingView?: AppView, pendingPluginId?: string) => {
    // Once signed in, NEVER show a login modal or prompt
    if (latestUserRef.current || user) {
      trySilentGoogleRefresh();
      return;
    }
    if (pendingView || pendingPluginId) {
      pendingRequestRef.current = {
        ...(pendingView ? { view: pendingView } : {}),
        ...(pendingPluginId ? { pluginId: pendingPluginId } : {}),
      };
    }
    setAuthReason(reason);
    setAuthOpen(true);
  };

  useEffect(() => { const onHash = () => { const v = parseViewHash(window.location.hash); if (v) { setNotFoundHash(null); setActiveView(v); } else if (isUnknownViewHash(window.location.hash)) { setNotFoundHash(window.location.hash); } else { setNotFoundHash(null); } }; window.addEventListener("hashchange", onHash); return () => window.removeEventListener("hashchange", onHash); }, []);
  const handleNavigate = (view: AppView) => {
    const gated: AppView[] = [];
    if (gated.includes(view) && !user && !window.location.hostname.includes("ais-dev")) {
      const labelMap: Record<string, string> = {
        images: "create or edit images",
        tools: "use Smart Tools",
      };
      handleRequireAuth(`Sign in with Google to ${labelMap[view] || "continue"}.`, view);
      return;
    }
    setNotFoundHash(null); setActiveView(view); try { const h = viewHash(view); if (window.location.hash !== h) window.history.pushState(null, "", h); } catch {}
  };

  const handleChangeModel = (nextModel: OmniModelId) => {
    const modelMeta = resolveOmniModel(nextModel);
    if (!modelMeta.supportsThinking && settings.thinking) {
      updateSettings({ model: nextModel, thinking: false });
      showToast(`Think mode isn't available on ${modelMeta.name} — turned off.`);
      return;
    }
    updateSettings({ model: nextModel });
  };

  const activeModelMeta = resolveOmniModel(settings.model);
  const effectiveThinking = Boolean(activeModelMeta.supportsThinking && settings.thinking);

  const handleNewChat = () => { try { if (window.location.hash !== viewHash("chat")) window.history.pushState({}, "", viewHash("chat")); } catch {}
    abortRef.current?.abort();
    setIsStreaming(false); sendLockRef.current = false;
    setActiveChatId(null);
    setActiveView("chat");
    setInput("");
    setAttachments([]);
    setExplicitMediaLimitJustHit(false);
    if (window.location.search.includes("share=")) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  };

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null; useEffect(() => { document.title = notFoundHash ? "404 · Omni" : viewTitle(activeView, activeView === "share" ? sharedSnapshot?.title : activeChat?.title); }, [activeView, activeChat?.title, sharedSnapshot?.title, notFoundHash]);

  const updateAssistantMessage = (
    chatId: string,
    msgId: string,
    updater: (m: ChatMessage) => ChatMessage,
    skipPersist = false
  ) => {
    setChats((prev) => {
      const next = prev.map((c) => {
        if (c.id !== chatId) return c;
        return {
          ...c,
          updatedAt: Date.now(),
          messages: c.messages.map((m) => (m.id === msgId ? updater(m) : m)),
        };
      });
      if (!skipPersist) {
        saveJson(STORAGE_KEYS.chats, next);
      }
      return next;
    });
  };

  const persistReminders = (next: ReminderItem[]) => {
    setReminders(next);
    saveReminders(next);
  };

  const persistMemories = (next: MemoryItem[]) => {
    setMemories(next);
    saveMemories(next);
  };

  const persistWorkflows = (next: WorkflowTemplate[]) => {
    setWorkflows(next);
    saveWorkflows(next);
  };

  const persistCustomTools = (next: CustomApiTool[]) => {
    setCustomTools(next);
    saveCustomTools(next);
  };

  const handleToggleChatWorkflowStep = (msgId: string, _wfId: string, stepId: string) => {
    if (!activeChatId) return;
    setChats((prev) => {
      const next = prev.map((c) => {
        if (c.id !== activeChatId) return c;
        return {
          ...c,
          messages: c.messages.map((m) => {
            if (m.id !== msgId || !m.workflow) return m;
            return {
              ...m,
              workflow: {
                ...m.workflow,
                steps: m.workflow.steps.map((s) =>
                  s.id === stepId ? { ...s, done: !s.done } : s
                ),
                updatedAt: Date.now(),
              },
            };
          }),
        };
      });
      saveJson(STORAGE_KEYS.chats, next);
      return next;
    });
  };

  const handleOpenWorkflowInChat = (wf: WorkflowTemplate) => {
    const now = Date.now();
    const freshWf: WorkflowTemplate = {
      ...wf,
      steps: wf.steps.map((s) => ({ ...s, done: false })),
      updatedAt: now,
    };
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      chatId: activeChatId || "",
      role: "assistant",
      content: `Loaded workflow template **${freshWf.name}**. Check off steps as you complete them. Any step marked with a confirmation warning requires your approval before an external action.`,
      timestamp: now,
      workflow: freshWf,
      showNextStepLine: false,
    };
    setActiveView("chat");
    if (!activeChatId || !chats.some((c) => c.id === activeChatId)) {
      const cid = crypto.randomUUID();
      msg.chatId = cid;
      const newThread: ChatThread = {
        id: cid,
        title: freshWf.name.slice(0, 48),
        projectId: activeProjectId,
        createdAt: now,
        updatedAt: now,
        messages: [msg],
      };
      const next = [newThread, ...chats];
      setActiveChatId(cid);
      persistChats(next);
    } else {
      msg.chatId = activeChatId;
      persistChats(
        chats.map((c) =>
          c.id === activeChatId
            ? { ...c, updatedAt: now, messages: [...c.messages, msg] }
            : c
        )
      );
    }
  };

  const speakIfEnabled = (text: string) => {
    if (!settings.voiceReplies || !text.trim()) return;
    speakOmniText(text, {
      voiceLang: settings.voiceLang,
      voiceType: settings.voiceType || "default",
      voiceRate: settings.voiceRate ?? DEFAULT_SETTINGS.voiceRate,
      voiceRateCustomized: settings.voiceRateCustomized,
      instant: true,
    });
  };

  const handleUpdateWebsiteFlow = (msgId: string, nextFlow: InChatWebsiteFlow) => {
    setChats((prev) => {
      if (!activeChatId) return prev;
      const next = prev.map((c) => {
        if (c.id !== activeChatId) return c;
        return {
          ...c,
          updatedAt: Date.now(),
          messages: c.messages.map((m) =>
            m.id === msgId ? { ...m, websiteFlow: nextFlow } : m
          ),
        };
      });
      saveJson(STORAGE_KEYS.chats, next);
      return next;
    });
  };

  const handleSaveWebsiteToLibrary = (site: WebsiteProject) => {
    const newItem: LibraryItem = {
      id: site.id,
      type: "website",
      title: site.plan.siteName,
      prompt: site.prompt,
      content: site.html,
      website: site,
      createdAt: site.createdAt,
      updatedAt: site.updatedAt || Date.now(),
    };
    addLibraryItem(newItem);
    try {
      const raw = localStorage.getItem("omni_websites_v1");
      const prev = raw ? (JSON.parse(raw) as WebsiteProject[]) : [];
      const next = [site, ...(Array.isArray(prev) ? prev.filter((s) => s?.id !== site.id) : [])].slice(0, 40);
      localStorage.setItem("omni_websites_v1", JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    showToast("Website saved to Library");
  };

  const clearWebsiteBuilderRequest = useCallback(() => {
    setWebsiteBuilderRequest(null);
  }, []);

  const handleSelectClarificationOption = (
    msgId: string,
    optionId: "poster" | "image" | "banner" | "website" | "chat"
  ) => {
    if (!activeChatId) return;
    const targetChat = chats.find((c) => c.id === activeChatId);
    if (!targetChat) return;
    const msg = targetChat.messages.find((m) => m.id === msgId);
    const originalPrompt = msg?.intentClarification?.originalPrompt || "Something";

    const updatedMessages = targetChat.messages.map((m) =>
      m.id === msgId
        ? {
            ...m,
            intentClarification: undefined,
            content: `You selected: **${optionId.toUpperCase()}**. Creating right away...`,
          }
        : m
    );
    const updatedChats = chats.map((c) =>
      c.id === activeChatId ? { ...c, messages: updatedMessages, updatedAt: Date.now() } : c
    );
    setChats(updatedChats);
    saveJson(STORAGE_KEYS.chats, updatedChats);

    if (optionId === "chat") {
      void handleSend(originalPrompt);
    } else if (optionId === "website") {
      const websiteIntent = detectOmniIntent(`Build a website for ${originalPrompt}`);
      if (websiteIntent.kind === "website") {
        setWebsiteBuilderRequest({
          prompt: originalPrompt,
          category: websiteIntent.category || "business",
          buildMode: websiteIntent.buildMode || "one-go",
        });
        setActiveView("websiteBuilder");
      }
    } else if (optionId === "poster") {
      void handleSend(`poster of ${originalPrompt}`);
    } else if (optionId === "banner") {
      void handleSend(`banner for ${originalPrompt}`);
    } else {
      void handleSend(`image of ${originalPrompt}`);
    }
  };

  const handleStartWebsiteFromResearch = (
    _msgId: string,
    buildMode: WebsiteBuildMode,
    research: WebsiteIncomeResearch
  ) => {
    setWebsiteBuilderRequest({
      prompt: research.topic || "Online income project",
      category: "income",
      buildMode,
      research,
    });
    setActiveView("websiteBuilder");
  };

  const getShortGeneratedImageCaption = (promptText: string, isEdit: boolean): string => {
    const trimmed = (promptText || "").trim();
    const kind = detectVisualArtifactKind(trimmed) || "image";
    if (isCvPosterRequest(trimmed)) {
      if (/[\u0600-\u06FF]/.test(trimmed)) return "آپ کا CV پوسٹر تیار ہے 👇";
      if (/\b(banao|bnao|banado|chahiye|mujhe|meri|mera)\b/i.test(trimmed)) {
        return "Aap ka CV poster tayyar hai 👇";
      }
      return "Your CV poster is ready 👇";
    }
    if (/[\u0600-\u06FF]/.test(trimmed)) {
      if (isEdit) return "آپ کی تصویر ایڈٹ کر دی گئی ہے 👇";
      if (kind === "logo") return "آپ کا لوگو تیار ہے 👇";
      if (kind === "banner" || kind === "thumbnail") return "آپ کا بینر تیار ہے 👇";
      if (kind === "poster" || kind === "flyer") return "آپ کا پوسٹر تیار ہے 👇";
      return "آپ کی تصویر تیار ہے 👇";
    }
    if (/\b(banao|bnao|bana|chahiye|tasveer|tasweer|lagao|hatao|badlo|mujhe|mujha|krni|hy|aik|ek)\b/i.test(trimmed)) {
      if (isEdit) return "Ye rahi aap ki edited tasveer 👇";
      if (kind === "logo") return "Ye raha aap ka logo 👇";
      if (kind === "banner" || kind === "thumbnail") return kind === "thumbnail" ? "Ye raha aap ka thumbnail 👇" : "Ye raha aap ka banner 👇";
      if (kind === "poster" || kind === "flyer") return "Ye raha aap ka poster (1080x1350) 👇";
      return "Ye rahi aap ki tasveer 👇";
    }
    if (isEdit) return "Here is your edited image 👇";
    if (kind === "logo") return "Here is your logo 👇";
    if (kind === "banner" || kind === "thumbnail") return kind === "thumbnail" ? "Here is your thumbnail 👇" : "Here is your banner 👇";
    if (kind === "poster" || kind === "flyer") return "Here is your poster (1080x1350) 👇";
    return "Here is your image 👇";
  };

  const triggerInlineImage = async (
    chatId: string,
    assistantId: string,
    imgPrompt: string,
    overrideToken?: string | null,
    sourceAtts?: Attachment[],
    overrideUser?: UserProfile | null,
    aspectRatio?: string,
    seedOverride?: number
  ) => {
    if (retryingImageIdsRef.current.has(assistantId)) return;
    const token = overrideToken ?? getValidIdToken();
    const effectiveUser = overrideUser ?? latestUserRef.current ?? user;
    const requestedAspectRatio = aspectRatio || inferImageAspectRatio(imgPrompt);
    const sourceImageAtt = sourceAtts?.find(
      (a) => a.type === "image" && typeof a.dataUrl === "string" && a.dataUrl.startsWith("data:image/")
    );
    const isEdit = Boolean(sourceImageAtt); const effectivePrompt = isEdit && /background/i.test(imgPrompt) && /(remove|hatao|hatana|transparent|delete)/i.test(imgPrompt) ? "Edit this same image: remove the background completely, keep the main subject exactly unchanged, transparent or clean white background, no text. User request: " + imgPrompt : isEdit && /background/i.test(imgPrompt) ? "Edit this same image: change only the background as requested, keep the main subject, face, clothes and pose exactly unchanged, photorealistic, no text. User request: " + imgPrompt : imgPrompt;

    if (false) {
      pendingRequestRef.current = { text: imgPrompt, attachments: sourceAtts || [] };
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        content: (/[\u0600-\u06FF]/.test(imgPrompt) ? "پہلے Google سے سائن ان کریں، پھر میں فوراً بنا دوں گا۔" : /\b(banao|bnao|chahiye|mujhe|meri|mera|tasveer|neelay|chaand|iss|is|ker|kar|kardo|background|remove|hatao|change|badlo)\b/i.test(imgPrompt) ? "Pehle Google se sign in karein, phir main foran bana doon ga." : "Please sign in with Google first, and I will create that right away."),
        loginRequired: true,
        loginAction: isEdit ? "edit" : "image",
        showNextStepLine: false,
      }));
      handleRequireAuth((/[\u0600-\u06FF]/.test(imgPrompt) ? "پہلے Google سے سائن ان کریں، پھر میں فوراً بنا دوں گا۔" : /\b(banao|bnao|chahiye|mujhe|meri|mera|tasveer|neelay|chaand|iss|is|ker|kar|kardo|background|remove|hatao|change|badlo)\b/i.test(imgPrompt) ? "Pehle Google se sign in karein, phir main foran bana doon ga." : "Please sign in with Google first, and I will create that right away."));
      return;
    }

    retryingImageIdsRef.current.add(assistantId); setIsStreaming(true);
    const inlineCtrl = new AbortController(); abortRef.current = inlineCtrl;
    const parentCtrl = abortRef.current;
    const onParentAbort = () => inlineCtrl.abort();
    parentCtrl?.signal.addEventListener("abort", onParentAbort, { once: true });

    updateAssistantMessage(chatId, assistantId, (m) => ({
      ...m,
      content: m.image ? m.content : "",
      isRetryingImage: true,
      retryImagePrompt: undefined,
      retryKind: undefined,
      statusText: isEdit ? "Editing your image..." : "Creating your image...",
    }));

    const deliverDeterministicCreation = (seedVal?: number) => {
      const universal = buildUniversalDeterministicFallbackDataUrl({
        prompt: imgPrompt,
        aspectRatio: requestedAspectRatio,
        seed: seedVal,
      });
      addLibraryItem({
        id: `img-${assistantId}`,
        title: (imgPrompt.match(/Heading:\s*([^,]+)/i)?.[1]?.trim() || imgPrompt.split(/Master prompt|IMPORTANT base/i)[0].slice(0, 60)) || "Omni image",
        type: "image",
        dataUrl: universal.dataUrl,
        prompt: imgPrompt,
        createdAt: Date.now(),
      });
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        isRetryingImage: false,
        content: getShortGeneratedImageCaption(imgPrompt, false),
        retryImagePrompt: undefined,
        retryKind: undefined,
        image: {
          dataUrl: universal.dataUrl,
          mimeType: universal.mimeType,
          prompt: imgPrompt,
          aspectRatio: universal.aspectRatio,
          width: universal.width,
          height: universal.height,
          seed: seedVal,
          edited: false,
          provider: "poster-template",
          model: "deterministic-poster-template",
          canRegenerateWithAi: true,
          savedToLibrary: true,
        },
        showNextStepLine: false,
      }));
    };

    try {
      const response = await requestImageWithAutoRetry({
        prompt: imgPrompt,
        aspectRatio: requestedAspectRatio,
        seed: seedOverride,
        sourceImageDataUrl: sourceImageAtt?.dataUrl || null,
        idempotencyKey: seedOverride ? `${assistantId}:${seedOverride}` : assistantId,
        maxAttempts: 3, attemptTimeoutMs: isEdit ? 55_000 : 22_000,
        totalBudgetMs: isEdit ? 70_000 : /POSTER_BACKGROUND_ONLY_NO_TEXT|poster|banner|thumbnail|logo/i.test(imgPrompt) ? 70_000 : 75_000,
        isSignedIn: Boolean(effectiveUser),
        idToken: token,
        signal: inlineCtrl.signal,
        onStatus: (nextStatus) => {
          if (!inlineCtrl.signal.aborted) {
            updateAssistantMessage(
              chatId,
              assistantId,
              (m) => ({
                ...m,
                content: m.image ? m.content : "",
                isRetryingImage: true,
                statusText: m.image ? undefined : nextStatus,
              }),
              true
            );
          }
        },
        onInterimImage: (interim) => {
          if (inlineCtrl.signal.aborted) return;
          addLibraryItem({
            id: `img-${assistantId}`,
            title: (imgPrompt.match(/Heading:\s*([^,]+)/i)?.[1]?.trim() || imgPrompt.split(/Master prompt|IMPORTANT base/i)[0].slice(0, 60)) || "Omni image",
            type: "image",
            dataUrl: interim.dataUrl,
            prompt: imgPrompt,
            createdAt: Date.now(),
          });
          updateAssistantMessage(chatId, assistantId, (m) => ({
            ...m,
            statusText: undefined,
            isRetryingImage: true,
            content: getShortGeneratedImageCaption(imgPrompt, false),
            retryImagePrompt: undefined,
            retryKind: undefined,
            image: {
              dataUrl: interim.dataUrl,
              mimeType: interim.mimeType || "image/png",
              prompt: imgPrompt,
              aspectRatio: interim.aspectRatio || requestedAspectRatio,
              width: interim.width,
              height: interim.height,
              seed: interim.seed,
              edited: false,
              provider: interim.provider,
              model: interim.model,
              canRegenerateWithAi: false,
              isInterimPreview: true,
              savedToLibrary: true,
            },
            showNextStepLine: false,
          }));
        },
        refreshSessionFn: () => {
          trySilentGoogleRefresh();
        },
      });

      if (!response.ok) {
        if (response.aborted) {
          updateAssistantMessage(chatId, assistantId, (m) => ({
            ...m,
            statusText: undefined,
            isRetryingImage: false,
            image: m.image?.isInterimPreview
              ? { ...m.image, isInterimPreview: false, canRegenerateWithAi: true }
              : m.image,
            retryImagePrompt: m.image ? undefined : imgPrompt,
            retryKind: m.image ? undefined : "image",
          }));
          return;
        }
        if (response.loginRequired && !effectiveUser) {
          pendingRequestRef.current = { text: imgPrompt, attachments: sourceAtts || [] };
          updateAssistantMessage(chatId, assistantId, (m) => ({
            ...m,
            statusText: undefined,
            isRetryingImage: false,
            content:
              response.error ||
              "Sign in with Google first, and I will create that right away.",
            loginRequired: true,
            loginAction: isEdit ? "edit" : "image",
            showNextStepLine: false,
          }));
          handleRequireAuth("Sign in with Google first, and I will create that right away.");
          return;
        }
        if (!isEdit) {
          deliverDeterministicCreation(seedOverride);
          return;
        }
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          isRetryingImage: false,
          content: response.error || buildClientImageFailureMessage(imgPrompt, true),
          retryImagePrompt: imgPrompt,
          retryKind: "image",
          showNextStepLine: false,
        }));
        return;
      }

      if (typeof response.credits === "number" && effectiveUser && token && sessionExpiresAt > Date.now()) {
        const updatedUser = { ...effectiveUser, credits: response.credits };
        persistSession(updatedUser, token, sessionExpiresAt);
      }

      addLibraryItem({
        id: `img-${assistantId}`,
        title: (imgPrompt.match(/Heading:\s*([^,]+)/i)?.[1]?.trim() || imgPrompt.split(/Master prompt|IMPORTANT base/i)[0].slice(0, 60)) || "Omni image",
        type: "image",
        dataUrl: response.dataUrl,
        prompt: imgPrompt,
        createdAt: Date.now(),
      });

      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        isRetryingImage: false,
        content: getShortGeneratedImageCaption(imgPrompt, Boolean(response.edited ?? isEdit)),
        retryImagePrompt: undefined,
        retryKind: undefined,
        image: {
          dataUrl: response.dataUrl,
          mimeType: response.mimeType || "image/png",
          prompt: imgPrompt,
          aspectRatio: response.aspectRatio || requestedAspectRatio,
          width: response.width,
          height: response.height,
          seed: response.seed,
          edited: Boolean(response.edited ?? isEdit),
          provider: response.provider,
          model: response.model,
          canRegenerateWithAi: Boolean(
            response.canRegenerateWithAi || response.provider === "poster-template"
          ),
          isInterimPreview: Boolean(response.isInterimPreview),
          savedToLibrary: true,
        },
        showNextStepLine: false,
      }));
    } catch {
      if (!isEdit) {
        deliverDeterministicCreation(seedOverride);
        return;
      }
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        isRetryingImage: false,
        content: buildClientImageFailureMessage(imgPrompt, true),
        retryImagePrompt: imgPrompt,
        retryKind: "image",
        showNextStepLine: false,
      }));
    } finally {
      parentCtrl?.signal.removeEventListener("abort", onParentAbort);
      retryingImageIdsRef.current.delete(assistantId); setIsStreaming(false); if (abortRef.current === inlineCtrl) abortRef.current = null;
    }
  };

  const handleSend = async (
    overrideText?: string,
    overrideAtts?: Attachment[],
    overrideToken?: string | null,
    baseMessagesOverride?: ChatMessage[],
    overrideUser?: UserProfile | null
  ) => {
    const effectiveUser = overrideUser ?? latestUserRef.current ?? user;
    const text = (overrideText ?? input).trim();
    const sentAtts = overrideAtts ?? attachments;
    const sentCharts = overrideAtts ? [] : pendingCharts;
    setInput("");
    setAttachments([]);
    setPendingCharts([]);
    if ((!text && sentAtts.length === 0) || isStreaming || sendLockRef.current) { if (text && !overrideText) setInput(text); return; } const sendKey = text + "|" + sentAtts.length; if (!overrideToken && lastSendRef.current === sendKey && Date.now() - ((window as any).__omniLastSendAt || 0) < 1500) return; lastSendRef.current = sendKey; (window as any).__omniLastSendAt = Date.now(); sendLockRef.current = true;

    setActiveView("chat");

    const now = Date.now();
    let chatId = activeChatId;
    let existingHistory: Array<{ role: string; content: string }> = [];

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      chatId: chatId || "",
      role: "user",
      content: text,
      timestamp: now,
      attachments: sentAtts.length > 0 ? sentAtts : undefined,
    };

    let replyStatusState: ReplyStatusState = createInitialReplyStatus(
      text,
      sentAtts.length > 0
    );

    const hasVideoAtt = sentAtts.some(
      (att) =>
        (typeof att.mimeType === "string" && att.mimeType.startsWith("video/")) ||
        att.dataUrl.startsWith("data:video/")
    );
    const hasImgAttForBrain = sentAtts.some(
      (att) =>
        att.type === "image" ||
        att.mimeType.startsWith("image/") ||
        att.dataUrl.startsWith("data:image/")
    );
    const resolvedTool =
      activeTool ?? matchToolByIntent(text, hasImgAttForBrain, hasVideoAtt);
    const sentActiveTool = activeTool;
    if (sentActiveTool) setActiveTool(null);

    const assistantId = crypto.randomUUID();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      chatId: chatId || "",
      role: "assistant",
      content: "",
      timestamp: now + 1,
      model: settings.model,
      statusText: replyStatusState.text,
      toolId: resolvedTool?.id,
      toolName: resolvedTool?.name,
    };

    let updatedChats: ChatThread[];
    if (!chatId || !chats.some((c) => c.id === chatId)) {
      chatId = crypto.randomUUID();
      userMsg.chatId = chatId;
      assistantMsg.chatId = chatId;
      const newThread: ChatThread = {
        id: chatId,
        title: (() => { const t = text || sentAtts[0]?.name || "New chat"; return t.length > 48 ? t.slice(0, 47).replace(/\s+\S*$/, "") + "…" : t; })(),
        projectId: activeProjectId,
        createdAt: now,
        updatedAt: now,
        messages: [userMsg, assistantMsg],
      };
      updatedChats = [newThread, ...chats];
      setActiveChatId(chatId);
    } else {
      const target = chats.find((c) => c.id === chatId)!;
      const baseMessages = baseMessagesOverride ?? target.messages;
      existingHistory = baseMessages
        .filter((m) => m.content)
        .slice(-24)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));
      userMsg.chatId = chatId;
      assistantMsg.chatId = chatId;
      updatedChats = chats.map((c) =>
        c.id === chatId
          ? {
              ...c,
              updatedAt: now,
              messages: [...baseMessages, userMsg, assistantMsg],
            }
          : c
      );
    }

    setChats(updatedChats);
    saveJson(STORAGE_KEYS.chats, updatedChats);

    // Sync child-friendly mode toggle when explicitly requested in chat
    const lowerText = text.toLowerCase();
    let effectiveChildMode = Boolean(settings.childMode);
    if (
      /\b(stop\s+(child|kid|kids)\s*mode|exit\s+(child|kid|kids)\s*mode|normal\s*mode|bachon\s*wala\s*mode\s*band)\b/i.test(
        lowerText
      )
    ) {
      effectiveChildMode = false;
      if (settings.childMode) updateSettings({ childMode: false });
    } else if (
      /\b(child\s*mode|kid\s*mode|kids\s*mode|talk\s+like\s+a\s+child|bachon\s+ki\s+tarah)\b/i.test(
        lowerText
      ) ||
      /(بچوں کی طرح|چائلڈ موڈ)/.test(text)
    ) {
      effectiveChildMode = true;
      if (!settings.childMode) updateSettings({ childMode: true });
    }

    if (sentAtts.length === 0 && isPreviousWorkRequest(text)) { const editMatch = text.match(/(\S+)\s+(?:ki|ke)\s+jagah\s+(\S+)/i); const prevAssistant = [...existingHistory].reverse().find((m) => m.role === "assistant")?.content || ""; const prevReply = editMatch && prevAssistant.includes(editMatch[1]) ? prevAssistant.split(editMatch[1]).join(editMatch[2].replace(/[.,!?]+$/, "")) : resolvePreviousWorkReply(text, existingHistory); if (prevReply) { updateAssistantMessage(chatId, assistantId, (m) => ({ ...m, statusText: undefined, content: prevReply, showNextStepLine: false })); sendLockRef.current = false; return; } }     // Local reminder creation / list (NO login required, instant response)
    if (sentAtts.length === 0 && isListRemindersRequest(text)) {
      const listMsg =
        reminders.length === 0
          ? "You don't have any reminders yet. Say something like: \"roz raat 9 baje study ka reminder lagao\" or \"remind me daily at 8pm to study\"."
          : `Your reminders:\n\n${reminders
              .map(
                (r) =>
                  `- **${r.title}** — ${formatReminderTime(r)} (${r.recurrence}, ${r.enabled ? "active" : "paused"})`
              )
              .join("\n")}\n\nNote: Manage them anytime in Settings → Reminders.`;
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        content: listMsg,
        showNextStepLine: false,
      }));
      speakIfEnabled(listMsg); sendLockRef.current = false;
      return;
    }

    if (sentAtts.length === 0) {
      const parsedReminder = parseReminderRequest(text);
      if (parsedReminder) {
        unlockReminderAudio();
        persistReminders([parsedReminder, ...reminders]);
        const confirmText = buildReminderConfirmation(parsedReminder, text);
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: confirmText,
          showNextStepLine: false,
        }));
        speakIfEnabled(confirmText);
        showToast("Reminder saved"); sendLockRef.current = false;
        return;
      }
    }

    // Local user-controllable memory (NO cloud memory claims)
    if (sentAtts.length === 0) {
      if (isClearAllMemoryRequest(text)) {
        persistMemories([]);
        const msg = /[\u0600-\u06FF]/.test(text)
          ? "اس براؤزر کی تمام لوکل میموری صاف کر دی گئی ہے۔"
          : /\b(sab|saari|bhool|saaf)\b/i.test(text)
          ? "Is browser ki saari local memory clear kar di gayi hai."
          : "All local browser memories have been cleared.";
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: msg,
          showNextStepLine: false,
        }));
        showToast("Local memory cleared"); sendLockRef.current = false;
        return;
      }
      if (isRecallMemoryRequest(text)) {
        const reply = formatMemoriesReply(memories, text); sendLockRef.current = false;
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: reply,
          showNextStepLine: false,
        }));
        return;
      }
      const forgetTarget = parseForgetRequest(text);
      if (forgetTarget) {
        const { remaining, removed } = removeMatchingMemories(memories, forgetTarget); sendLockRef.current = false;
        persistMemories(remaining);
        const reply =
          removed.length > 0
            ? `Removed ${removed.length} item(s) matching "${forgetTarget}" from local browser memory.`
            : `No saved local memory matched "${forgetTarget}". You can view or edit all items in Settings → Memory.`;
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: reply,
          showNextStepLine: false,
        }));
        return;
      }
      const newMemory = parseRememberRequest(text);
      if (newMemory) {
        persistMemories([newMemory, ...memories]);
        const isUrdu = /[\u0600-\u06FF]/.test(text);
        const isRu = /\b(yaad|yad|rakh|rakhna)\b/i.test(text);
        const reply = isUrdu
          ? `میں نے یہ بات اس براؤزر کی لوکل میموری میں محفوظ کر لی ہے: **${newMemory.text}**\n\nنوٹ: یہ صرف اس ڈیوائس پر محفوظ ہے (کلاؤڈ پر نہیں)۔ Settings → Memory میں اسے کسی بھی وقت حذف کیا جا سکتا ہے۔`
          : isRu
          ? `Maine yeh baat is browser ki local memory mein save kar li hai: **${newMemory.text}**\n\nNote: Yeh sirf is device par save hai (cloud memory nahi hai). Settings → Memory mein edit ya delete kar sakte hain.`
          : `Saved to local browser memory (this device only, not cloud): **${newMemory.text}**\n\nYou can view, edit, or forget it anytime in Settings → Memory.`;
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: reply,
          showNextStepLine: false,
        }));
        showToast("Saved to local memory"); sendLockRef.current = false;
        return;
      }

      // Direct safe math calculation (no eval)
      const calcCandidate = text
        .replace(/^(?:calculate|compute|eval|what\s+is|solve)\s+/i, "")
        .replace(/\?$/, "")
        .trim();
      if (/[0-9]/.test(calcCandidate) && /[+\-*/%^×÷]/.test(calcCandidate)) {
        const calcVal = evaluateSafeMath(calcCandidate);
        if (calcVal !== null) { sendLockRef.current = false;
          const formatted = Number.isInteger(calcVal)
            ? calcVal.toLocaleString()
            : calcVal.toLocaleString(undefined, { maximumFractionDigits: 6 });
          updateAssistantMessage(chatId, assistantId, (m) => ({
            ...m,
            statusText: undefined,
            content: `\`${calcCandidate}\` = **${formatted}**`,
            showNextStepLine: false,
          }));
          return;
        }
      }

      const _langReq = /roman urdu (mein|main|ma) (baat|jawab|likh)/i.test(text) ? "roman-urdu" : /\burdu (mein|main|ma) (baat|jawab|likh)/i.test(text) || /اردو میں بات/.test(text) ? "ur" : /english (mein|main|ma|in) (baat|jawab|likh|speak|talk|reply)/i.test(text) || /(speak|talk|reply) in english/i.test(text) ? "en" : /hindi (mein|main|ma|in) (baat|jawab|likh)/i.test(text) ? "hi" : null; if (_langReq && settings.languagePreference !== _langReq) updateSettings({ languagePreference: _langReq as any }); const _prevReply = sentAtts.length === 0 ? resolvePreviousWorkReply(text, existingHistory) : null; if (_prevReply) { updateAssistantMessage(chatId, assistantId, (m) => ({ ...m, statusText: undefined, content: _prevReply, showNextStepLine: false })); sendLockRef.current = false; return; } // Multi-step workflow builder card
      if (isWorkflowPlanRequest(text)) { sendLockRef.current = false;
        const wf = buildWorkflowFromPrompt(text);
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: `Here is your multi-step workflow plan for **${wf.name}**. Track steps right here, or save it as a reusable template in Settings → Workflows.`,
          workflow: wf,
          showNextStepLine: false,
        }));
        return;
      }
    }

    // Route TTS tool directly to Omni's warm cloud voice
    if (sentActiveTool?.executionMode === "tts" && text) {
      speakOmniText(text, {
        voiceLang: settings.voiceLang,
        voiceType: settings.voiceType || "default",
        voiceRate: settings.voiceRate ?? DEFAULT_SETTINGS.voiceRate,
        voiceRateCustomized: settings.voiceRateCustomized,
      });
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        content: `Speaking your text aloud with Omni Cloud Voice:\n\n> ${text}`,
        showNextStepLine: false,
      }));
      sendLockRef.current = false;
      return;
    }

    // Omni Brain Intent Router (All creation happens inline in chat)
    const explainOnly = isMediaNegationOrExplainOnly(text);
    const activeAuthToken = overrideToken ?? getValidIdToken();
    const isAuthenticated = Boolean(effectiveUser);
    const followUpVisualPrompt =
      !hasImgAttForBrain && !hasVideoAtt && !explainOnly
        ? (isPreviousWorkRequest(text) && !/poster|image|tasveer/i.test(text) ? null : resolveVisualFollowUpPrompt(text, existingHistory))
        : null;
    const effectiveIntentInput = followUpVisualPrompt || text;

    const omniIntent = detectOmniIntent(effectiveIntentInput, hasImgAttForBrain);
    if (!explainOnly) {

      if (omniIntent.kind === "unclear") {
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: "I'd love to help you build or create something! What would you like to make right here in chat?",
          intentClarification: {
            originalPrompt: text,
            options: [
              { id: "poster", label: "🎨 Poster" },
              { id: "image", label: "🖼️ Image" },
              { id: "banner", label: "📢 Banner" },
              { id: "website", label: "🌐 Website" },
              { id: "chat", label: "💬 Just Chat" },
            ],
          },
          showNextStepLine: false,
        }));
        sendLockRef.current = false;
        return;
      }

      if (omniIntent.kind === "income") {
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: "Researching online income project & searching Google live...",
          content: `Researching **"${text}"** with live web search grounding...`,
          showNextStepLine: true,
        }));

        try {
          const res = await fetch("/api/websites/research", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(activeAuthToken ? { Authorization: `Bearer ${activeAuthToken}` } : {}),
            },
            body: JSON.stringify({ topic: text }),
          });
          const data = (await res.json().catch(() => ({}))) as { ok?: boolean; research?: WebsiteIncomeResearch };
          const research = data.research || buildFallbackIncomeResearch(text);

          updateAssistantMessage(chatId, assistantId, (m) => ({
            ...m,
            statusText: undefined,
            content: `Here is the comprehensive research and market breakdown for your online income project: **${text}**`,
            incomeResearch: research,
            showNextStepLine: false,
          }));
        } catch {
          const fallbackResearch = buildFallbackIncomeResearch(text);
          updateAssistantMessage(chatId, assistantId, (m) => ({
            ...m,
            statusText: undefined,
            content: `Here is the research breakdown for your online income project: **${text}**`,
            incomeResearch: fallbackResearch,
            showNextStepLine: false,
          }));
        }
        sendLockRef.current = false;
        return;
      }

      if (omniIntent.kind === "website") {
        const category = omniIntent.category || "business";
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: `Opening the Website Builder with your prompt ready. Choose **One go** or **Build in phases** to continue.`,
          showNextStepLine: false,
        }));
        setWebsiteBuilderRequest({
          prompt: text,
          category,
          buildMode: omniIntent.buildMode || "one-go",
        });
        setActiveView("websiteBuilder");
        sendLockRef.current = false;
        return;
      }

      if (omniIntent.kind === "image") {
        const imgPrompt = omniIntent.cleanPrompt;
        const ratio = omniIntent.aspectRatio || inferImageAspectRatio(imgPrompt);
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: sentAtts.length > 0 ? "Editing image..." : "Creating image...",
          content: "",
          showNextStepLine: false,
        }));
        sendLockRef.current = false;
        void triggerInlineImage(chatId, assistantId, imgPrompt, activeAuthToken, sentAtts, effectiveUser, ratio);
        return;
      }
    }
    const isVideoGenerationQuery = !explainOnly && isVideoGenerationIntent(text);
    if (isVideoGenerationQuery) {
      if (!isAuthenticated) {
        if (effectiveUser) {
          trySilentGoogleRefresh();
          updateAssistantMessage(chatId, assistantId, (m) => ({
            ...m,
            statusText: undefined,
            content: "Refreshing your secure session — tap Retry to continue generating your video.",
            retryChatPrompt: text,
            showNextStepLine: false,
          }));
          sendLockRef.current = false;
          return;
        }
        removeAssistantPlaceholder(chatId, assistantId);
        sendLockRef.current = false;
        handleRequireAuth("Sign in with Google to generate a video with Gemini Omni.", "tools");
        return;
      }
      setPendingVideoPrompt(text);
      setSmartToolsTab("video");
      setActiveView("tools");
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        content: "I opened Video Studio and filled in your prompt. Review the Google API cost note and tap **Generate video** when you are ready.",
        videoTool: true,
        showNextStepLine: false,
      }));
      sendLockRef.current = false;
      return;
    }

    const isVideoEditQuery =
      !explainOnly &&
      (sentActiveTool?.executionMode === "video_studio" ||
        isClientVideoIntent(text, hasVideoAtt));
    if (isVideoEditQuery) {
      if (!isAuthenticated) {
        if (effectiveUser) {
          trySilentGoogleRefresh();
          updateAssistantMessage(chatId, assistantId, (m) => ({
            ...m,
            statusText: undefined,
            content: "Refreshing your secure session — tap Retry to open Video Studio.",
            retryChatPrompt: text,
            showNextStepLine: false,
          }));
          sendLockRef.current = false;
          return;
        }
        removeAssistantPlaceholder(chatId, assistantId);
        sendLockRef.current = false;
        handleRequireAuth("Sign in with Google to create or edit videos. Plain text chat is free without signing in.", "tools");
        return;
      }
      // Opening Video Studio does not consume a video allowance. The server
      // reserves one authoritative credit only when an export actually starts.
      setSmartToolsTab("video");
      setActiveView("tools");
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        content: hasVideoAtt
          ? "Open Video Studio to upload and edit your clip: trim it, change or blur the background, apply filters, add titles, and export the result."
          : "Video Studio is ready. Upload your clip to trim it, change or blur the background, apply filters, add titles, and export the result.",
        videoTool: true,
        showNextStepLine: false,
      }));
      sendLockRef.current = false;
      return;
    }

    // Attach parsed spreadsheet chart immediately to the assistant message if present
    if (sentCharts.length > 0) {
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        chart: sentCharts[0],
      }));
    }

    // App-level allowance limits disabled — chat, image, and video use are unlimited.
    const hasImgAtt = hasImgAttForBrain;
    const isImgIntentNow = !explainOnly && isClientImageIntent(effectiveIntentInput, hasImgAtt);
    if (!isImgIntentNow) {
      setExplicitMediaLimitJustHit(false);
      if (activeLimitPill) setActiveLimitPill(null);
    }

    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    // Optional geolocation for nearby Maps queries (cached 5m, max 600ms so we never stall reply start)
    let location: { latitude: number; longitude: number } | null = null;
    if (/near me|nearby|directions|how far/i.test(text) && navigator.geolocation) {
      if (cachedGeoLocation && Date.now() - cachedGeoLocation.fetchedAt < 5 * 60 * 1000) {
        location = cachedGeoLocation.coords;
      } else {
        location = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const coords = {
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              };
              cachedGeoLocation = { coords, fetchedAt: Date.now() };
              resolve(coords);
            },
            () => resolve(null),
            { timeout: 600, maximumAge: 300_000 }
          );
        });
      }
    }

    const activeToken = overrideToken ?? getValidIdToken();
    let sawLoginRequired = false;
    let sawReceivedImage = false;
    let shouldAutoRetryInlineImage = false;
    let autoRetryImagePrompt = text;
    let streamedAccumulated = "";
    let hasPaintedFirstDelta = false;
    let deltaRafId: number | null = null;
    const cancelScheduledDelta = () => {
      if (deltaRafId !== null) {
        cancelAnimationFrame(deltaRafId);
        deltaRafId = null;
      }
    };

    try {
      const result = await streamChatWithRetry({
        url: "/api/chat",
        headers: {
          ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
        },
        signal: controller.signal,
        maxAttempts: isImgIntentNow ? 1 : 3,
        attemptTimeoutMs: isImgIntentNow ? 36_000 : 75_000,
        body: {
          prompt: text,
          history: existingHistory,
          attachments: sentAtts,
          model: settings.model,
          thinking: effectiveThinking,
          thinkingLevel: effectiveThinking
            ? settings.model === "omni-1.2"
              ? "high"
              : "medium"
            : undefined,
          userName: effectiveUser?.name || "",
          languagePreference: settings.languagePreference || "auto",
          childMode: effectiveChildMode,
          responseLength: settings.responseLength || "balanced",
          memoryContext: formatMemoriesForPrompt(memories),
          enabledTools: customTools.filter((t) => t.enabled).map((t) => t.name),
          activeToolId: resolvedTool?.id,
          toolContext: buildToolPromptAddon(resolvedTool),
          toolCreditCost: resolvedTool?.creditCost,
          selectedPlugins: pluginState.selectedForChatIds,           pluginCredentials: user ? accountCredentials : undefined,
          pluginContext: buildSelectedPluginsPromptAddon(
            user
              ? pluginState.selectedForChatIds
              : pluginState.selectedForChatIds.filter((id) => isBuiltInPlugin(id))
          ),
          location,
        },
        callbacks: {
          onStatus: (statusStr) => {
            if (hasPaintedFirstDelta || streamedAccumulated) return;
            const nextStatus = transitionReplyStatus(replyStatusState, {
              type: "server_status",
              text: statusStr,
            });
            if (nextStatus.text && nextStatus.text !== replyStatusState.text) {
              replyStatusState = nextStatus;
              updateAssistantMessage(
                chatId,
                assistantId,
                (m) => ({
                  ...m,
                  statusText: m.content ? undefined : nextStatus.text,
                }),
                true
              );
            }
          },
          onDelta: (_delta, fullText) => {
            if (isImgIntentNow && !sawReceivedImage && !controller.signal.aborted) {
              // Suppress intermediate image failure text from chat stream while auto-retry handles recovery cleanly.
              if (/retry|could not create|mukammal nahi|دوبارہ کوشش/i.test(fullText)) {
                return;
              }
            }
            streamedAccumulated = fullText;
            if (!hasPaintedFirstDelta) {
              hasPaintedFirstDelta = true;
              replyStatusState = transitionReplyStatus(replyStatusState, {
                type: "first_chunk",
              });
              updateAssistantMessage(
                chatId,
                assistantId,
                (m) => ({
                  ...m,
                  statusText: undefined,
                  content: fullText,
                }),
                true
              );
              return;
            }
            if (deltaRafId === null) {
              deltaRafId = requestAnimationFrame(() => {
                deltaRafId = null;
                updateAssistantMessage(
                  chatId,
                  assistantId,
                  (m) => ({
                    ...m,
                    statusText: undefined,
                    content: streamedAccumulated,
                  }),
                  true
                );
              });
            }
          },
          onImage: (ev) => {
            cancelScheduledDelta();
            sawReceivedImage = true;
            replyStatusState = transitionReplyStatus(replyStatusState, { type: "complete" });
            const rawPrompt = (followUpVisualPrompt && /poster/i.test(followUpVisualPrompt) ? followUpVisualPrompt : ev.alt) || text || "Omni image";
            const posterPlan =
              !ev.edited && !isCvPosterRequest(rawPrompt)
                ? extractPosterTextPlan(rawPrompt)
                : null;
            const isServerTemplate =
              ev.provider === "poster-template" ||
              String(ev.mimeType || "").toLowerCase() === "image/svg+xml";
            const applyPoster = (
              finalDataUrl: string,
              finalRatio?: string,
              finalMime?: string,
              resolvedProvider?: string,
              resolvedModel?: string,
              resolvedW?: number,
              resolvedH?: number
            ) => {
              const effProvider = resolvedProvider ?? ev.provider; addLibraryItem({ id: `img-${assistantId}`, title: (rawPrompt.match(/Heading:\s*([^,]+)/i)?.[1]?.trim() || rawPrompt.split(/Master prompt|IMPORTANT base/i)[0].slice(0, 60)) || "Omni poster", type: "image", dataUrl: finalDataUrl, prompt: rawPrompt, createdAt: Date.now() });
              updateAssistantMessage(chatId, assistantId, (m) => ({
                ...m,
                statusText: undefined,
                isRetryingImage: false,
                retryImagePrompt: undefined,
                retryKind: undefined,
                content: getShortGeneratedImageCaption(rawPrompt, Boolean(ev.edited)),
                image: {
                  dataUrl: finalDataUrl,
                  mimeType:
                    finalMime ||
                    (finalDataUrl.startsWith("data:image/svg+xml")
                      ? "image/svg+xml"
                      : ev.mimeType || "image/png"),
                  prompt: rawPrompt,
                  aspectRatio:
                    finalRatio ||
                    ev.aspectRatio ||
                    (isImgIntentNow ? inferImageAspectRatio(text) : undefined),
                  width: resolvedW ?? ev.width,
                  height: resolvedH ?? ev.height,
                  seed: ev.seed,
                  edited: Boolean(ev.edited),
                  provider: effProvider,
                  model: resolvedModel ?? ev.model,
                  canRegenerateWithAi: Boolean(
                    ev.canRegenerateWithAi || effProvider === "poster-template"
                  ),
                  savedToLibrary: true,
                },
              }));
            };
            const handleProcessedImage = async () => {
              let cleanUrl = ev.dataUrl;
              let cleanMime = ev.mimeType || "image/png";
              let cleanProvider = ev.provider;
              let cleanModel = ev.model;
              let cleanW = ev.width;
              let cleanH = ev.height;
              if (!isServerTemplate) {
                const cleanRes = await ensureWatermarkFreeImageDataUrl({
                  dataUrl: ev.dataUrl,
                  mimeType: ev.mimeType,
                  provider: ev.provider,
                  model: ev.model,
                  aspectRatio:
                    ev.aspectRatio || (isImgIntentNow ? inferImageAspectRatio(text) : undefined),
                  width: ev.width,
                  height: ev.height,
                  prompt: rawPrompt,
                  isEdit: Boolean(ev.edited),
                  posterPlan,
                });
                if (!cleanRes.ok) {
                  if (!ev.edited) {
                    const universal = buildUniversalDeterministicFallbackDataUrl({
                      prompt: rawPrompt,
                      aspectRatio: ev.aspectRatio,
                    });
                    applyPoster(
                      universal.dataUrl,
                      universal.aspectRatio,
                      universal.mimeType,
                      "poster-template",
                      "deterministic-poster-template",
                      universal.width,
                      universal.height
                    );
                    return;
                  }
                  updateAssistantMessage(chatId, assistantId, (m) => ({
                    ...m,
                    statusText: undefined,
                    isRetryingImage: false,
                    content: buildClientImageFailureMessage(rawPrompt, true),
                    retryImagePrompt: rawPrompt,
                    retryKind: "image",
                    showNextStepLine: false,
                  }));
                  return;
                }
                cleanUrl = cleanRes.dataUrl;
                cleanMime = cleanRes.mimeType;
                cleanProvider = cleanRes.provider ?? cleanProvider;
                cleanModel = cleanRes.model ?? cleanModel;
                cleanW = cleanRes.width;
                cleanH = cleanRes.height;
              }

              const allowStructuredCanvas = Boolean(
                posterPlan &&
                  (posterPlan.fields.isPizzaPress ||
                    posterPlan.fields.isFastFood ||
                    posterPlan.fields.isStructuredAcademy || posterPlan.fields.checklist.length > 0)
              );
              const usedTemplate = isServerTemplate || cleanProvider === "poster-template";
              if (posterPlan) {
                if (usedTemplate && !allowStructuredCanvas) {
                  const universal = buildUniversalDeterministicFallbackDataUrl({
                    prompt: rawPrompt,
                    aspectRatio: ev.aspectRatio,
                  });
                  applyPoster(
                    universal.dataUrl,
                    universal.aspectRatio,
                    universal.mimeType,
                    "poster-template",
                    "deterministic-poster-template",
                    universal.width,
                    universal.height
                  );
                } else {
                  const renderPromise = usedTemplate
                    ? renderPosterCanvas(posterPlan, null)
                    : applyPosterTextOverlay(cleanUrl, posterPlan);
                  try {
                    const composited = await renderPromise;
                    const finalUrl = composited || cleanUrl;
                    applyPoster(
                      finalUrl,
                      ev.aspectRatio || "4:5",
                      finalUrl.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png",
                      cleanProvider,
                      cleanModel,
                      cleanW,
                      cleanH
                    );
                  } catch {
                    applyPoster(cleanUrl, ev.aspectRatio, cleanMime, cleanProvider, cleanModel, cleanW, cleanH);
                  }
                }
              } else {
                applyPoster(cleanUrl, ev.aspectRatio, cleanMime, cleanProvider, cleanModel, cleanW, cleanH);
              }
            };
            void handleProcessedImage();
          },
          onPosterFallback: (ev) => {
            cancelScheduledDelta();
            sawReceivedImage = true;
            replyStatusState = transitionReplyStatus(replyStatusState, { type: "complete" });
            const posterPrompt = ev.prompt || text;
            const posterPlan = extractPosterTextPlan(posterPrompt);
            const allowStructured = Boolean(
              posterPlan &&
                (posterPlan.fields.isPizzaPress ||
                  posterPlan.fields.isFastFood ||
                  posterPlan.fields.isStructuredAcademy || posterPlan.fields.checklist.length > 0)
            );
            const canAutoUpgrade = Boolean(effectiveUser && !controller.signal.aborted);
            const applyFallbackPoster = (
              finalUrl: string,
              finalRatio = ev.aspectRatio || "4:5",
              w?: number,
              h?: number
            ) => {
              const finalMime = finalUrl.startsWith("data:image/svg+xml")
                ? "image/svg+xml"
                : "image/png";
              addLibraryItem({
                id: `img-${assistantId}`,
                title: (posterPrompt.match(/Heading:\s*([^,]+)/i)?.[1]?.trim() || posterPrompt.split(/Master prompt|IMPORTANT base/i)[0].slice(0, 60)) || "Omni poster",
                type: "image",
                dataUrl: finalUrl,
                prompt: posterPrompt,
                createdAt: Date.now(),
              });
              updateAssistantMessage(chatId, assistantId, (m) => ({
                ...m,
                statusText: undefined,
                isRetryingImage: canAutoUpgrade,
                retryImagePrompt: undefined,
                retryKind: undefined,
                content: getShortGeneratedImageCaption(posterPrompt, false),
                image: {
                  dataUrl: finalUrl,
                  mimeType: finalMime,
                  prompt: posterPrompt,
                  aspectRatio: finalRatio,
                  width: w,
                  height: h,
                  edited: false,
                  provider: "poster-template",
                  model: "deterministic-poster-template",
                  canRegenerateWithAi: !canAutoUpgrade,
                  isInterimPreview: canAutoUpgrade,
                  savedToLibrary: true,
                },
              }));
              if (canAutoUpgrade) {
                const retrySeed = Math.floor(100_000 + Math.random() * 899_999_999);
                void triggerInlineImage(
                  chatId,
                  assistantId,
                  posterPrompt,
                  activeAuthToken,
                  sentAtts,
                  effectiveUser,
                  finalRatio,
                  retrySeed
                );
              }
            };
            if (!posterPlan || !allowStructured) {
              const universal = buildUniversalDeterministicFallbackDataUrl({
                prompt: posterPrompt,
                aspectRatio: ev.aspectRatio,
              });
              applyFallbackPoster(
                universal.dataUrl,
                universal.aspectRatio,
                universal.width,
                universal.height
              );
              return;
            }
            void renderPosterCanvas(posterPlan, null)
              .then((templateUrl) =>
                applyFallbackPoster(templateUrl || buildDeterministicPosterDataUrl(posterPlan), "4:5")
              )
              .catch(() => applyFallbackPoster(buildDeterministicPosterDataUrl(posterPlan), "4:5"));
          },
          onLoginRequired: (ev) => {
            cancelScheduledDelta();
            sawLoginRequired = true;
            replyStatusState = transitionReplyStatus(replyStatusState, { type: "complete" });
            if (effectiveUser) {
              // Never clear stored session or open login modal once signed in — refresh silently
              trySilentGoogleRefresh();
              updateAssistantMessage(chatId, assistantId, (m) => ({
                ...m,
                statusText: undefined,
                content: "Refreshing your secure session — please try again in a moment.",
                retryImagePrompt: isImgIntentNow ? text : undefined,
                retryKind: isImgIntentNow ? "image" : undefined,
                showNextStepLine: false,
              }));
              return;
            }
            const msgText =
              /[\u0600-\u06FF]/.test(text) ? "براہ کرم پہلے گوگل سے سائن ان کریں، پھر میں فوراً بنا دوں گا۔" : /\b(iss|is|ker|kar|kardo|background|remove|hatao|change|badlo|banao|bnao|chahiye|mujhe|meri|mera|tasveer)\b/i.test(text) ? "Pehle Google se sign in karein, phir main foran bana doon ga." : ev.message ||
              "Please sign in with Google to use this feature. Plain text chat stays free anytime.";
            pendingRequestRef.current = { text, attachments: sentAtts };
            updateAssistantMessage(chatId, assistantId, (m) => ({
              ...m,
              statusText: undefined,
              content: msgText,
              loginRequired: true,
              loginAction:
                ev.action === "image" ||
                ev.action === "edit" ||
                ev.action === "video" ||
                ev.action === "file"
                  ? ev.action
                  : undefined,
              showNextStepLine: false,
            }));
            setAuthReason(msgText);
            setAuthOpen(true);
          },
          onImageLimit: (_ev) => {
            cancelScheduledDelta();
            clearImageLimit(user?.email);
            setImageLimit(null);
            setActiveLimitPill(null);
            if (effectiveUser && !controller.signal.aborted) {
              shouldAutoRetryInlineImage = true;
              autoRetryImagePrompt = text;
              updateAssistantMessage(chatId, assistantId, (m) => ({
                ...m,
                content: "",
                isRetryingImage: true,
                statusText: hasImgAttForBrain ? "Still working on your edit..." : "Still working on your image...",
                showNextStepLine: false,
              }));
              return;
            }
            replyStatusState = transitionReplyStatus(replyStatusState, { type: "complete" });
            updateAssistantMessage(chatId, assistantId, (m) => ({
              ...m,
              statusText: undefined,
              isRetryingImage: false,
              content: buildClientImageFailureMessage(text, hasImgAttForBrain),
              retryImagePrompt: isImgIntentNow ? text : undefined,
              retryKind: isImgIntentNow ? "image" : undefined,
              showNextStepLine: false,
            }));
          },
          onMcq: (ev) => {
            cancelScheduledDelta();
            replyStatusState = transitionReplyStatus(replyStatusState, { type: "complete" });
            updateAssistantMessage(chatId, assistantId, (m) => ({
              ...m,
              statusText: undefined,
              content: ev.text || "",
              mcq: ev.mcq as ChatMessage["mcq"],
            }));
          },
          onPlaces: (places) => {
            updateAssistantMessage(
              chatId,
              assistantId,
              (m) => ({
                ...m,
                places: places as ChatMessage["places"],
              }),
              true
            );
          },
          onTriggerImage: async (imgPrompt) => {
            cancelScheduledDelta();
            pendingRequestRef.current = { text, attachments: sentAtts };
            await triggerInlineImage(chatId, assistantId, imgPrompt, activeToken, sentAtts, effectiveUser);
          },
          onQuotaExceeded: (_ev) => {
            cancelScheduledDelta();
            setActiveLimitPill(null);
            setExplicitMediaLimitJustHit(false);
            if (isImgIntentNow && effectiveUser && !controller.signal.aborted) {
              shouldAutoRetryInlineImage = true;
              autoRetryImagePrompt = text;
              updateAssistantMessage(chatId, assistantId, (m) => ({
                ...m,
                content: "",
                isRetryingImage: true,
                statusText: hasImgAttForBrain ? "Still working on your edit..." : "Still working on your image...",
                showNextStepLine: false,
              }));
              sendLockRef.current = false;
              return;
            }
            updateAssistantMessage(chatId, assistantId, (m) => ({
              ...m,
              statusText: undefined,
              isRetryingImage: false,
              content: isImgIntentNow
                ? buildClientImageFailureMessage(text, hasImgAttForBrain)
                : "Please tap Retry to continue.",
              retryImagePrompt: isImgIntentNow ? text : undefined,
              retryKind: isImgIntentNow ? "image" : undefined,
              retryChatPrompt: isImgIntentNow ? undefined : text,
              showNextStepLine: false,
            }));
            sendLockRef.current = false;
          },
          onDone: (ev) => {
            cancelScheduledDelta();
            syncAllowanceFromServer(ev.allowance);
            if (
              typeof ev.credits === "number" &&
              user &&
              activeToken &&
              sessionExpiresAt > Date.now()
            ) {
              const nextUser = { ...user, credits: ev.credits };
              persistSession(nextUser, activeToken, sessionExpiresAt);
            }
            if (ev.retryImagePrompt && !sawReceivedImage && effectiveUser && !sawLoginRequired && !controller.signal.aborted) {
              shouldAutoRetryInlineImage = true;
              autoRetryImagePrompt = ev.retryImagePrompt || text;
              updateAssistantMessage(chatId, assistantId, (m) => ({
                ...m,
                content: "",
                isRetryingImage: true,
                statusText: hasImgAttForBrain ? "Still working on your edit..." : "Still working on your image...",
                retryImagePrompt: undefined,
                retryKind: undefined,
                showNextStepLine: false,
              }));
              return;
            }
            replyStatusState = transitionReplyStatus(replyStatusState, { type: "complete" });
            updateAssistantMessage(chatId, assistantId, (m) => {
              const rawFinal =
                ev.epistemicFlags?.length && typeof ev.text === "string" && ev.text
                  ? ev.text
                  : streamedAccumulated ||
                    (!streamedAccumulated && typeof ev.text === "string" && ev.text
                      ? ev.text
                      : m.content);
              const guarded = rawFinal
                ? guardEpistemicOutput(rawFinal, { userPrompt: text }).text
                : rawFinal;
              const finalContent =
                guarded ||
                (ev.retryImagePrompt && !m.image
                  ? buildClientImageFailureMessage(text, hasImgAttForBrain)
                  : guarded);
              const isTrunc =
                typeof ev.truncated === "boolean"
                  ? ev.truncated
                  : Boolean(
                      finalContent &&
                        detectAnswerTruncation({
                          text: finalContent,
                          finishReason: ev.finishReason,
                        }).truncated
                    );
              return {
                ...m,
                statusText: undefined,
                isRetryingImage: false,
                timestamp: m.timestamp || Date.now(),
                content: finalContent,
                model:
                  ev.model && OMNI_MODELS.some((o) => o.id === ev.model)
                    ? (ev.model as OmniModelId)
                    : m.model || settings.model,
                modelUsed: ev.backendModel || m.modelUsed,
                truncated: isTrunc || undefined,
                truncationReasons: isTrunc ? ev.truncationReasons : undefined,
                retryImagePrompt: m.image ? undefined : (ev.retryImagePrompt || m.retryImagePrompt),
                retryKind: m.image ? undefined : (ev.retryImagePrompt ? "image" : m.retryKind),
                retryChatPrompt: ev.fallback ? (ev.retryPrompt || text) : undefined,
                showNextStepLine: false,
              };
            });
          },
        },
      });

      const finalText = result.text || streamedAccumulated;
      if (
        (shouldAutoRetryInlineImage ||
          (isImgIntentNow &&
            effectiveUser &&
            !sawLoginRequired &&
            !result.receivedImage &&
            !sawReceivedImage &&
            !result.aborted))
      ) {
        await triggerInlineImage(
          chatId,
          assistantId,
          autoRetryImagePrompt || text,
          activeToken,
          sentAtts,
          effectiveUser
        );
      } else if (
        isImgIntentNow &&
        effectiveUser &&
        !sawLoginRequired &&
        !result.receivedImage &&
        !sawReceivedImage &&
        !result.sawTerminalEvent &&
        !result.aborted
      ) {
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          isRetryingImage: false,
          timestamp: m.timestamp || Date.now(),
          content: m.image
            ? m.content
            : m.content || buildClientImageFailureMessage(text, hasImgAttForBrain),
          retryImagePrompt: m.image ? undefined : (m.retryImagePrompt || text),
          retryKind: m.image ? undefined : "image",
          retryChatPrompt: undefined,
          showNextStepLine: false,
        }));
      } else if (
        (!finalText || /Aap ke sawal ka jawab tartib se hai|pehle main baat samjhein/i.test(finalText)) && !result.receivedImage && !sawReceivedImage &&
        !result.aborted
      ) {
        const localized = await (async () => { for (const mm of ["openai","mistral","openai-fast"]) { try { const r46 = await fetch("https://text.pollinations.ai/" + encodeURIComponent("Answer in the same language and script as the user request. Be helpful, complete and exact. User request: " + text.slice(0,1500)) + "?model=" + mm); const t46 = (await r46.text()).trim(); if (r46.ok && t46.length > 20 && !/^</.test(t46) && !/free limit/i.test(t46)) return t46; } catch {} await new Promise((res) => setTimeout(res, 16000)); } return getLocalizedChatFallback(text, settings.languagePreference || "auto"); })();
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          timestamp: m.timestamp || Date.now(),
          content: /tartib se hai|pehle main baat/i.test(m.content || "") ? localized : (m.content || localized),
          retryChatPrompt: text,
          truncated: undefined,
          showNextStepLine: false,
        }));
      } else {
        updateAssistantMessage(chatId, assistantId, (m) => {
          const checkTrunc =
            typeof result.truncated === "boolean"
              ? result.truncated
              : Boolean(
                  m.content &&
                    detectAnswerTruncation({
                      text: m.content,
                      finishReason: result.finishReason,
                    }).truncated
                );
          return {
            ...m,
            statusText: undefined,
            timestamp: m.timestamp || Date.now(),
            truncated: checkTrunc || undefined,
            showNextStepLine: false,
          };
        });
      }

      if (finalText) {
        speakIfEnabled(finalText);
      }

      if (serverStateAvailableRef.current) {
        setChats((latest) => {
          fetch("/api/state/chats", {
            method: "PUT",
            headers: buildAuthHeaders(true),
            body: JSON.stringify({ chats: latest }, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v),
          }).catch(() => {});
          return latest;
        });
      }
    } catch (err: unknown) {
      cancelScheduledDelta();
      if ((err as { name?: string })?.name !== "AbortError") {
        if (isImgIntentNow && effectiveUser && !sawLoginRequired && !sawReceivedImage) {
          await triggerInlineImage(chatId, assistantId, text, activeToken, sentAtts, effectiveUser);
          return;
        }
        const localized = await (async () => { for (const mm of ["openai","mistral","openai-fast"]) { try { const r46 = await fetch("https://text.pollinations.ai/" + encodeURIComponent("Answer in the same language and script as the user request. Be helpful, complete and exact. User request: " + text.slice(0,1500)) + "?model=" + mm); const t46 = (await r46.text()).trim(); if (r46.ok && t46.length > 20 && !/^</.test(t46) && !/free limit/i.test(t46)) return t46; } catch {} await new Promise((res) => setTimeout(res, 16000)); } return getLocalizedChatFallback(text, settings.languagePreference || "auto"); })();
        updateAssistantMessage(chatId, assistantId, (m) => {
          const partialContent = streamedAccumulated || m.content;
          const partialTrunc = partialContent
            ? detectAnswerTruncation({ text: partialContent }).truncated
            : false;
          if (isImgIntentNow && effectiveUser && !sawLoginRequired && !sawReceivedImage && !m.image) {
            return {
              ...m,
              statusText: undefined,
              isRetryingImage: false,
              content: partialContent || buildClientImageFailureMessage(text, hasImgAttForBrain),
              retryImagePrompt: text,
              retryKind: "image",
              truncated: partialTrunc || undefined,
              showNextStepLine: false,
            };
          }
          return {
            ...m,
            statusText: undefined,
            content: partialContent || localized,
            retryChatPrompt: partialContent ? undefined : text,
            truncated: partialTrunc || undefined,
            showNextStepLine: false,
          };
        });
      } else {
        updateAssistantMessage(chatId, assistantId, (m) => {
          const partialTrunc = m.content
            ? detectAnswerTruncation({ text: m.content }).truncated
            : false;
          return {
            ...m,
            statusText: undefined,
            truncated: partialTrunc || m.truncated || undefined,
          };
        });
      }
    } finally {
      cancelScheduledDelta();
      setIsStreaming(false); sendLockRef.current = false;
      abortRef.current = null;
    }
  };

  const handleContinueMessage = async (msgId: string) => {
    if (!activeChatId || isStreaming || sendLockRef.current) return;
    const targetChat = chats.find((c) => c.id === activeChatId);
    if (!targetChat) return;
    const msgIdx = targetChat.messages.findIndex((m) => m.id === msgId && m.role === "assistant");
    if (msgIdx < 0) return;
    const targetMsg = targetChat.messages[msgIdx];
    const baseContent = targetMsg.content || "";
    if (!baseContent.trim()) return;

    let prevUserIdx = -1;
    for (let i = msgIdx - 1; i >= 0; i--) {
      if (targetChat.messages[i].role === "user") {
        prevUserIdx = i;
        break;
      }
    }
    const prevUserMsg = prevUserIdx >= 0 ? targetChat.messages[prevUserIdx] : null;
    const promptText = prevUserMsg?.content?.trim() || "Continue from where you stopped.";
    const sentAtts = prevUserMsg?.attachments || [];
    const historySlice = (
      prevUserIdx >= 0 ? targetChat.messages.slice(0, prevUserIdx) : targetChat.messages.slice(0, msgIdx)
    )
      .filter((m) => m.content)
      .slice(-24)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));

    sendLockRef.current = true;
    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const chatId = targetChat.id;

    updateAssistantMessage(chatId, msgId, (m) => ({
      ...m,
      isContinuing: true,
    }));

    const activeToken = getValidIdToken();
    let contRaw = "";
    let contAppended = "";
    let overlapResolved = false;
    let handledDone = false;

    try {
      const result = await streamChatWithRetry({
        url: "/api/chat",
        headers: {
          ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
        },
        signal: controller.signal,
        maxAttempts: 2,
        attemptTimeoutMs: 75_000,
        body: {
          prompt: promptText,
          continuationPrefix: baseContent,
          history: historySlice,
          attachments: sentAtts,
          model: targetMsg.model || settings.model,
          userName: user?.name || "",
          languagePreference: settings.languagePreference || "auto",
          childMode: Boolean(settings.childMode),
          responseLength: settings.responseLength || "balanced",
          memoryContext: formatMemoriesForPrompt(memories),
          enabledTools: customTools.filter((t) => t.enabled).map((t) => t.name),
          activeToolId: targetMsg.toolId,
        },
        callbacks: {
          onDelta: (delta) => {
            contRaw += delta;
            if (!overlapResolved) {
              if (contRaw.length < 32) return;
              contAppended = stripClientContinuationOverlap(baseContent, contRaw);
              overlapResolved = true;
            } else {
              contAppended += delta;
            }
            updateAssistantMessage(
              chatId,
              msgId,
              (m) => ({
                ...m,
                content: baseContent + contAppended,
                isContinuing: true,
              }),
              true
            );
          },
          onDone: (ev) => {
            handledDone = true;
            if (!overlapResolved && contRaw) {
              contAppended = stripClientContinuationOverlap(baseContent, contRaw);
              overlapResolved = true;
            } else if (!contAppended && typeof ev.text === "string" && ev.text) {
              contAppended = stripClientContinuationOverlap(baseContent, ev.text);
            }
            const combinedRaw = baseContent + contAppended;
            const guarded = combinedRaw
              ? guardEpistemicOutput(combinedRaw, { userPrompt: promptText }).text
              : baseContent;
            const stillTrunc =
              typeof ev.truncated === "boolean"
                ? ev.truncated
                : detectAnswerTruncation({
                    text: guarded,
                    finishReason: ev.finishReason,
                  }).truncated;
            updateAssistantMessage(chatId, msgId, (m) => ({
              ...m,
              content: guarded,
              isContinuing: false,
              truncated: stillTrunc || undefined,
              truncationReasons: stillTrunc ? ev.truncationReasons : undefined,
            }));
          },
        },
      });

      if (!handledDone && (contRaw || result.text)) {
        if (!overlapResolved) {
          contAppended = stripClientContinuationOverlap(baseContent, contRaw || result.text);
        }
        const combinedRaw = baseContent + contAppended;
        const guarded = guardEpistemicOutput(combinedRaw, { userPrompt: promptText }).text;
        const stillTrunc =
          typeof result.truncated === "boolean"
            ? result.truncated
            : detectAnswerTruncation({
                text: guarded,
                finishReason: result.finishReason,
              }).truncated;
        updateAssistantMessage(chatId, msgId, (m) => ({
          ...m,
          content: guarded,
          isContinuing: false,
          truncated: stillTrunc || undefined,
        }));
      }

      if (serverStateAvailableRef.current) {
        setChats((latest) => {
          fetch("/api/state/chats", {
            method: "PUT",
            headers: buildAuthHeaders(true),
            body: JSON.stringify({ chats: latest }, (k, v) => k === "dataUrl" && typeof v === "string" && v.startsWith("data:") ? undefined : v),
          }).catch(() => {});
          return latest;
        });
      }
    } catch {
      updateAssistantMessage(chatId, msgId, (m) => ({
        ...m,
        isContinuing: false,
      }));
    } finally {
      updateAssistantMessage(chatId, msgId, (m) => ({
        ...m,
        isContinuing: false,
      }));
      setIsStreaming(false);
      sendLockRef.current = false;
      abortRef.current = null;
    }
  };

  const handleEditMessage = (
    msgId: string,
    newText: string,
    preservedAttachments?: Attachment[]
  ) => {
    if (!activeChatId || isStreaming) return;
    const target = chats.find((c) => c.id === activeChatId);
    if (!target) return;
    const idx = target.messages.findIndex((m) => m.id === msgId);
    if (idx < 0) return;
    const truncated = target.messages.slice(0, idx);
    void handleSend(newText, preservedAttachments ?? [], null, truncated);
  };

  const handleSaveImageFromChat = (msg: ChatMessage) => {
    if (!msg.image) return;
    const item: LibraryItem = {
      id: `img-${msg.id}`,
      title: (msg.image.prompt.match(/Heading:\s*([^,]+)/i)?.[1]?.trim() || msg.image.prompt.split(/Master prompt|IMPORTANT base/i)[0].slice(0, 60)) || "Omni image",
      type: "image",
      dataUrl: msg.image.dataUrl,
      prompt: msg.image.prompt,
      createdAt: Date.now(),
    };
    addLibraryItem(item);
    updateAssistantMessage(msg.chatId, msg.id, (m) =>
      m.image ? { ...m, image: { ...m.image, savedToLibrary: true } } : m
    );
    showToast("Saved to Library");
  };

  const handleShareLink = async () => {
    setDotsOpen(false);
    let url = window.location.origin + window.location.pathname; 
    if (activeChat && activeChat.messages.length > 0) {
      try {
        const resp = await fetch("/api/share", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: activeChat.title,
            messages: activeChat.messages,
          }),
        });
        if (resp.ok) {
          const { id } = await resp.json();
          if (id) {
            url = `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(id)}`;
          }
        }
      } catch {
        // fallback to app url
      }
    }
    try {
      if (!url.includes("share=") && activeChat?.messages.length) { try { const payload = JSON.stringify({ title: activeChat.title, messages: activeChat.messages.slice(-20).map((m) => ({ role: m.role, content: String(m.content || "").slice(0, 2000) })) }); if (payload.length < 12000) { const bytes = new TextEncoder().encode(payload); let bin = ""; bytes.forEach((b) => { bin += String.fromCharCode(b); }); const encoded = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); url = `${window.location.origin}${window.location.pathname}#share=${encoded}`; } } catch {} } await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setShareCopied(true);
    showToast(!activeChat?.messages.length || url.includes("share=") ? "Share link copied" : "Share failed — copied app link only, please retry");
    setTimeout(() => setShareCopied(false), 1800);
  };

  const handleDeleteChat = (id: string) => { if (!window.confirm("Delete this chat permanently? This cannot be undone.")) return;
    const next = chats.filter((c) => c.id !== id);
    persistChats(next);
    if (activeChatId === id) setActiveChatId(null);
  };

  const handleRenameLibraryItem = (item: LibraryItem, title: string) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    if (item.type === "chat") {
      const chatId = item.chatId || item.id.replace(/^chat-/, "");
      persistChats(
        chats.map((chat) =>
          chat.id === chatId ? { ...chat, title: cleanTitle, updatedAt: Date.now() } : chat
        )
      );
      return;
    }
    persistLibrary(
      renameLibraryItem(library, item.id, cleanTitle, Date.now())
    );
  };

  const handleCreateProject = (name: string) => {
    const next: ProjectItem[] = [
      { id: crypto.randomUUID(), name, createdAt: Date.now() },
      ...projects,
    ];
    persistProjects(next);
  };

  const handleDeleteProject = (id: string) => { if (!window.confirm("Delete this project? Chats inside it will stay.")) return;
    persistProjects(projects.filter((p) => p.id !== id));
    if (activeProjectId === id) setActiveProjectId(null);
  };

  const handleTogglePlugin = (pluginId: string) => {
    const rec = pluginRecords[pluginId];
    if (!(effectivePluginRecords[pluginId] ?? rec)?.available || (effectivePluginRecords[pluginId] ?? rec).status !== "connected") {
      showToast("Connect this plugin first before enabling it.");
      return;
    }
    const exists = settings.enabledPlugins.includes(pluginId);
    const next = exists
      ? settings.enabledPlugins.filter((p) => p !== pluginId)
      : [...settings.enabledPlugins, pluginId];
    updateSettings({ enabledPlugins: next });
  };

  const handleClearPluginError = (pluginId: string) => {
    setPluginErrors((prev) => {
      if (!(pluginId in prev)) return prev;
      const next = { ...prev };
      delete next[pluginId];
      return next;
    });
  };

  const handleConnectPlugin = (pluginId: string) => {
    const meta = getPluginById(pluginId);
    const name = meta?.name || pluginId;

    // Built-in plugins work immediately for both guests and signed-in users (persisted locally).
    if (isBuiltInPlugin(pluginId)) {
      handleClearPluginError(pluginId);
      setPendingConnectPluginId(null);
      const nextBuiltIns = Array.from(new Set([...enabledBuiltInIds, pluginId]));
      setEnabledBuiltInIds(nextBuiltIns);
      saveBuiltInPluginIds(nextBuiltIns);
      setPluginState((prev) => {
        const next: PluginConnectionState = {
          connectedIds: Array.from(new Set([...prev.connectedIds, pluginId])),
          pendingIds: prev.pendingIds.filter((id) => id !== pluginId),
          selectedForChatIds: Array.from(new Set([...prev.selectedForChatIds, pluginId])),
          updatedAt: Date.now(),
        };
        if (user) savePluginConnectionState(next);
        return next;
      });
      showToast(`${name} enabled for chat`);
      return;
    }

    const rec = pluginRecords[pluginId];

    // Never allow fake connections for unavailable/coming-soon plugins.
    if (!rec || !rec.available) {
      setPluginErrors((prev) => ({
        ...prev,
        [pluginId]: `${name} abhi connect nahi ho sakta — account setup baaki hai. Doosra plugin try karein.`,
      }));
      return;
    }

    // Only prompt sign-in when a guest actually clicks Connect on an OAuth plugin.
    if (!user) {
      handleRequireAuth(`Sign in with Google to connect ${name}.`, "plugins", pluginId);
      return;
    }

    handleClearPluginError(pluginId);
    setPendingConnectPluginId(null);
    setConnectingPluginId(pluginId);
    // Honest fail-closed guard: never claim Connected without a real completed OAuth exchange.
    window.setTimeout(() => {
      setConnectingPluginId((curr) => (curr === pluginId ? null : curr));
      setPluginErrors((prev) => ({
        ...prev,
        [pluginId]: `Couldn't start ${name} authorization yet. The server OAuth callback isn't active in this environment.`,
      }));
    }, 250);
  };

  const handleConnectAccountPlugin = async (pluginId: string, credential: Record<string, string>): Promise<boolean> => {     const name = getPluginById(pluginId)?.name || pluginId;     if (!user) { handleRequireAuth(`Sign in with Google to connect ${name}.`, "plugins", pluginId); return false; }     setConnectingPluginId(pluginId); handleClearPluginError(pluginId);     try {       const res = await fetch("/api/plugins/connect", { method: "POST", credentials: "same-origin", headers: buildAuthHeaders(true), body: JSON.stringify({ pluginId, credential }) });       const data = (await res.json().catch(() => ({}))) as { ok?: boolean; accountLabel?: string; error?: string };       if (!res.ok || !data.ok) throw new Error(data.error || `${name} connect nahi hua.`);       const saved = { ...credential, accountLabel: data.accountLabel || name };       setAccountCredentials((prev) => { const next = { ...prev, [pluginId]: saved }; saveJson("omni_account_plugins_v1", next); return next; });       setPluginRecords((prev) => ({ ...prev, [pluginId]: { id: pluginId, kind: "oauth", available: true, status: "connected", accountLabel: saved.accountLabel } }));       updatePluginState((prev) => ({ ...prev, connectedIds: Array.from(new Set([...prev.connectedIds, pluginId])), selectedForChatIds: Array.from(new Set([...prev.selectedForChatIds, pluginId])), updatedAt: Date.now() }));       setPendingConnectPluginId(null);       showToast(`${name} connected — ab chat mein use karein`);       return true;     } catch (err) {       const msg = err instanceof Error ? err.message : `${name} connect nahi hua.`;       setPluginErrors((prev) => ({ ...prev, [pluginId]: msg }));       return false;     } finally { setConnectingPluginId(null); }   };   const handleCancelPluginConnect = (pluginId: string) => {
    if (connectingPluginId === pluginId) {
      setConnectingPluginId(null);
    }
    const name = getPluginById(pluginId)?.name || pluginId;
    setPluginErrors((prev) => ({
      ...prev,
      [pluginId]: `${name} connection was cancelled. Nothing was connected.`,
    }));
  };

  const handleDisconnectPlugin = async (pluginId: string) => {
    const name = getPluginById(pluginId)?.name || pluginId;

    // Built-in plugins disable immediately locally (works for guests & signed-in users).
    if (isBuiltInPlugin(pluginId)) {
      handleClearPluginError(pluginId);
      const nextBuiltIns = enabledBuiltInIds.filter((id) => id !== pluginId);
      setEnabledBuiltInIds(nextBuiltIns);
      saveBuiltInPluginIds(nextBuiltIns);
      setPluginState((prev) => {
        const next = disconnectPluginState(prev, pluginId);
        if (user) savePluginConnectionState(next);
        return next;
      });
      showToast(`${name} disabled`);
      return;
    }

    if (!user) {
      handleRequireAuth(`Sign in with Google to manage ${name}.`, "plugins", pluginId);
      return;
    }
    if (isAccountPlugin(pluginId)) {       setAccountCredentials((prev) => { const next = { ...prev }; delete next[pluginId]; saveJson("omni_account_plugins_v1", next); return next; });       setPluginRecords((prev) => ({ ...prev, [pluginId]: { id: pluginId, kind: "oauth", available: true, status: "disconnected" } }));       updatePluginState((prev) => disconnectPluginState(prev, pluginId));       showToast(`${name} disconnected`);       return;     }     setDisconnectingPluginId(pluginId);
    handleClearPluginError(pluginId);
    try {
      const res = await fetch("/api/plugins/disconnect", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ pluginId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        plugins?: PluginRuntimeRecord[];
      };
      if (!res.ok) {
        throw new Error(data.error || `Failed to disconnect ${name}. Please try again.`);
      }
      applyPluginStatusPayload(data.plugins, true);
      updatePluginState((prev) => disconnectPluginState(prev, pluginId));
      if (settings.enabledPlugins.includes(pluginId)) {
        updateSettings({
          enabledPlugins: settings.enabledPlugins.filter((id) => id !== pluginId),
        });
      }
      showToast(`${name} disconnected`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : `Failed to disconnect ${name}. Please try again.`;
      setPluginErrors((prev) => ({ ...prev, [pluginId]: msg }));
      showToast(msg);
    } finally {
      setDisconnectingPluginId(null);
    }
  };

  const isEmptyHome = activeView === "chat" && (!activeChat || activeChat.messages.length === 0);

  if (!authReady) {
    return (
      <div
        className="h-[100dvh] w-full flex flex-col items-center justify-center omni-theme-bg text-zinc-900 dark:text-zinc-100"
        aria-busy="true"
        aria-label="Loading Omni"
      >
        <OmniLogo className="w-10 h-10 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-full flex overflow-hidden omni-theme-bg text-zinc-900 dark:text-zinc-100">
      {/* Left Sidebar (Desktop persistent + Mobile drawer) */}
      <Sidebar
        activeView={activeView}
        onNavigate={handleNavigate}
        onNewChat={handleNewChat}
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={(id) => { try { if (window.location.hash !== viewHash("chat")) window.history.pushState({}, "", viewHash("chat")); } catch {}
          setActiveChatId(id);
          setActiveView("chat");
        }}
        onDeleteChat={handleDeleteChat}
        projects={projects}
        onCreateProject={handleCreateProject}
        onDeleteProject={handleDeleteProject}
        activeProjectId={activeProjectId}
        onSelectProject={setActiveProjectId}
        user={user}
        allowances={allowances}
        isInstalled={isInstalled}
        onInstallOrUninstall={
          shouldShowInstallOption({ isInstalled, isLoggedIn: Boolean(user) })
            ? handleInstall
            : undefined
        }
        onOpenAuth={() => {
          if (user) {
            setActiveView("settings");
            return;
          }
          setAuthReason(undefined);
          setAuthOpen(true);
        }}
        onOpenSettings={() => handleNavigate("settings")}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 h-full relative">
        {/* Clean Minimal Top Bar */}
        <header className="h-14 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-2">
          {/* Left side */}
          <div className="flex items-center gap-2 min-w-0">
            {/* Mobile two-line menu top-left */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="md:hidden p-2 rounded-xl text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <TwoLineMenuIcon className="w-5 h-5" />
            </button>

            {/* Desktop reopen sidebar icon (only when collapsed) */}
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Open sidebar"
                className="hidden md:flex items-center gap-2 p-2 rounded-xl text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-5 h-5" />
              </button>
            )}

            {/* Mobile Omni logo + title */}
            <div className="md:hidden flex items-center gap-2 min-w-0">
              <OmniLogo className="w-6 h-6 shrink-0" />
              <span className="text-[16px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                Omni
              </span>
            </div>

            {/* Desktop chat title only when inside an active conversation */}
            {activeView === "chat" && activeChat && (
              <span className="hidden md:block text-sm font-medium text-zinc-600 dark:text-zinc-400 truncate max-w-md pl-1">
                {activeChat.title}
              </span>
            )}
          </div>

          {/* Right side: Top blue Install (logged-in & not installed) + Mobile new-chat + Three-dot menu */}
          <div className="flex items-center gap-1.5 shrink-0">
            {false && shouldShowTopInstallButton({ /* duplicate: Install sidebar + Settings mein hai */
              isInstalled,
              isLoggedIn: Boolean(user),
            }) && (
              <button
                type="button"
                onClick={openInstallSheet}
                aria-label="Install Omni"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Install</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNewChat}
              aria-label="New chat"
              className="md:hidden p-2 rounded-xl text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <SquarePen className="w-5 h-5" />
            </button>

            <div className="relative" ref={dotsRef}>
              <button
                type="button"
                onClick={() => setDotsOpen((v) => !v)}
                aria-label="More options"
                className="p-2 rounded-xl text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              {dotsOpen && (
                <div className="absolute right-0 top-11 w-44 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl py-1.5 z-40 animate-omni-in">
                  <button
                    type="button"
                    onClick={handleShareLink}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    {shareCopied ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Share2 className="w-4 h-4 text-zinc-500" />
                    )}
                    <span>Share link</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Single dismissible install banner (hidden when installed or dismissed) */}
        {false && shouldShowInstallBanner({ isInstalled, dismissed: installBannerDismissed }) && !user && (
          <div className="mx-3 sm:mx-4 mb-1.5 flex items-center justify-between gap-3 rounded-xl border border-blue-200/70 dark:border-blue-900/60 bg-blue-50/75 dark:bg-blue-950/35 px-3.5 py-2 text-xs sm:text-sm animate-omni-in shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <Download className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-zinc-800 dark:text-zinc-200 truncate">
                Install Omni for faster launch &amp; full-screen access
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={openInstallSheet}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                Install Omni
              </button>
              <button
                type="button"
                onClick={handleDismissInstallBanner}
                aria-label="Dismiss install banner"
                className="p-1 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {notFoundHash && (<div className="fixed inset-0 z-40 flex flex-col items-center justify-center px-6 text-center omni-theme-bg" role="alert"><p className="text-5xl font-semibold text-zinc-900 dark:text-zinc-100">404</p><h1 className="mt-3 text-xl font-semibold text-zinc-900 dark:text-zinc-100">Page not found</h1><p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400 max-w-sm">This Omni link ({notFoundHash}) does not exist or was deleted.</p><button type="button" onClick={() => handleNavigate("chat")} className="mt-5 px-5 py-2.5 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-sm font-medium">Back to Omni home</button></div>)} {/* Active View Content */}
        {!notFoundHash && (<div className="flex-1 min-h-0 flex flex-col">
          {activeView === "chat" && isEmptyHome && (
            <>
              {/* Clean empty home: ONLY "Ready when you are." and Ask Omni bar — NO chips, NO cards, NO greeting */}
              <div className="flex-1 flex flex-col items-center justify-center px-4 pb-8 md:pb-24">
                <h1 className="text-[28px] sm:text-[34px] font-medium tracking-tight text-zinc-900 dark:text-zinc-100 text-center">
                  Ready when you are.
                </h1>

                {/* Desktop centered composer */}
                <div className="hidden md:block w-full mt-7">
                  <ComposerBar
                    value={input}
                    onChange={handleComposerChange}
                    onSend={handleSend}
                    isStreaming={isStreaming}
                    onStop={() => abortRef.current?.abort()}
                    model={settings.model}
                    onChangeModel={handleChangeModel}
                    thinking={effectiveThinking}
                    onToggleThinking={(next) => updateSettings({ thinking: next })}
                    voiceLang={settings.voiceLang}
                    onOpenVoiceCall={() => setVoiceCallOpen(true)}
                    onOpenImages={() => handleNavigate("images")}
                    onOpenTools={() => {
                      setSmartToolsTab("brain");
                      handleNavigate("tools");
                    }}
                    attachments={attachments}
                    onAddAttachments={(a, charts) => {
                      setAttachments((p) => [...p, ...a].slice(0, 4));
                      if (charts?.length) setPendingCharts((p) => [...p, ...charts].slice(0, 2));
                    }}
                    onRemoveAttachment={(id) =>
                      setAttachments((p) => p.filter((x) => x.id !== id))
                    }
                    onFileError={(msg) => showToast(msg)}
                    isLoggedIn={Boolean(user)}
                    onRequireAuth={(reason) => handleRequireAuth(reason)}
                    imageLimit={imageLimit}
                    onImageLimitExpired={handleImageLimitExpired}
                    activeLimitPill={activeLimitPill}
                    onLimitPillExpired={handleLimitPillExpired}
                    chatRemaining={allowances.chatRemaining}
                    explicitMediaLimitJustHit={explicitMediaLimitJustHit}
                    activeTool={activeTool}
                    onClearActiveTool={() => setActiveTool(null)}
                    builtInPlugins={builtInEnabledObjects}
                    connectedPlugins={connectedPluginObjects}
                    selectedPluginIds={pluginState.selectedForChatIds}
                    onTogglePluginForChat={(id) =>
                      updatePluginState((prev) => togglePluginSelectedForChat(prev, id))
                    }
                    onOpenPlugins={() => handleNavigate("plugins")}
                  />
                </div>
              </div>

              {/* Mobile bottom Ask Omni bar */}
              <div className="md:hidden px-3 pt-2 pb-safe omni-theme-bg">
                <ComposerBar
                  value={input}
                  onChange={handleComposerChange}
                  onSend={handleSend}
                  isStreaming={isStreaming}
                  onStop={() => abortRef.current?.abort()}
                  model={settings.model}
                  onChangeModel={handleChangeModel}
                  thinking={effectiveThinking}
                  onToggleThinking={(next) => updateSettings({ thinking: next })}
                  voiceLang={settings.voiceLang}
                  onOpenVoiceCall={() => setVoiceCallOpen(true)}
                  onOpenImages={() => handleNavigate("images")}
                  onOpenTools={() => {
                    setSmartToolsTab("brain");
                    handleNavigate("tools");
                  }}
                  attachments={attachments}
                  onAddAttachments={(a, charts) => {
                    setAttachments((p) => [...p, ...a].slice(0, 4));
                    if (charts?.length) setPendingCharts((p) => [...p, ...charts].slice(0, 2));
                  }}
                  onRemoveAttachment={(id) =>
                    setAttachments((p) => p.filter((x) => x.id !== id))
                  }
                  onFileError={(msg) => showToast(msg)}
                  isLoggedIn={Boolean(user)}
                  onRequireAuth={(reason) => handleRequireAuth(reason)}
                  imageLimit={imageLimit}
                  onImageLimitExpired={handleImageLimitExpired}
                  activeLimitPill={activeLimitPill}
                  onLimitPillExpired={handleLimitPillExpired}
                  chatRemaining={allowances.chatRemaining}
                  explicitMediaLimitJustHit={explicitMediaLimitJustHit}
                  activeTool={activeTool}
                  onClearActiveTool={() => setActiveTool(null)}
                  builtInPlugins={builtInEnabledObjects}
                  connectedPlugins={connectedPluginObjects}
                  selectedPluginIds={pluginState.selectedForChatIds}
                  onTogglePluginForChat={(id) =>
                    updatePluginState((prev) => togglePluginSelectedForChat(prev, id))
                  }
                  onOpenPlugins={() => handleNavigate("plugins")}
                />
              </div>
            </>
          )}

          {activeView === "chat" && !isEmptyHome && activeChat && (
            <>
              <div className="flex-1 overflow-y-auto">
                <MessageList
                  messages={activeChat.messages}
                  onSaveImageToLibrary={handleSaveImageFromChat}
                  onSaveWorkflow={(wf) => {
                    persistWorkflows([wf, ...workflows.filter((w) => w.id !== wf.id)]);
                    showToast("Workflow saved to Settings → Workflows");
                  }}
                  onToggleWorkflowStep={handleToggleChatWorkflowStep}
                  onOpenAuth={(reason) => handleRequireAuth(reason || "Sign in with Google to continue.")}
                  onEditMessage={handleEditMessage}
                  onRetryImage={(msgId, retryPrompt) => {
                    if (!activeChatId) return;
                    const msgs = activeChat?.messages || [];
                    const idx = msgs.findIndex((m) => m.id === msgId);
                    const prevUserAtts =
                      idx > 0 && msgs[idx - 1]?.role === "user"
                        ? msgs[idx - 1].attachments
                        : undefined;
                    void triggerInlineImage(activeChatId, msgId, retryPrompt, undefined, prevUserAtts);
                  }}
                  onNewVariationImage={(msgId, imgPrompt, ratio) => {
                    if (!activeChatId) return;
                    const freshSeed = Math.floor(100_000 + Math.random() * 899_999_999);
                    void triggerInlineImage(activeChatId, msgId, imgPrompt, undefined, undefined, undefined, ratio, freshSeed);
                  }}
                  onRegenerateImage={(msgId, imgPrompt, ratio) => {
                    if (!activeChatId) return;
                    const msgs = activeChat?.messages || [];
                    const idx = msgs.findIndex((m) => m.id === msgId);
                    const prevUserAtts =
                      idx > 0 && msgs[idx - 1]?.role === "user"
                        ? msgs[idx - 1].attachments
                        : undefined;
                    const freshSeed = Math.floor(100_000 + Math.random() * 899_999_999);
                    const sameImageAtts = imgPrompt.startsWith("Edit this same image") && msgs[idx]?.image ? [{ id: "same-" + msgId, type: "image" as const, name: "same-image.png", mimeType: msgs[idx]?.image?.mimeType || "image/png", dataUrl: msgs[idx]?.image?.dataUrl || "" }] : prevUserAtts; void triggerInlineImage(activeChatId, msgId, imgPrompt, undefined, sameImageAtts, undefined, ratio, freshSeed); void triggerInlineImage(activeChatId, msgId, imgPrompt, undefined, sameImageAtts || prevUserAtts, undefined, ratio, freshSeed); }}
                  onRetryChat={(msgId, retryPrompt) => {
                    if (activeChatId && retryPrompt.trim()) {
                      removeAssistantPlaceholder(activeChatId, msgId);
                      void handleSend(retryPrompt);
                    }
                  }}
                  onContinueMessage={handleContinueMessage}
                  onOpenVideoStudio={() => {
                    setSmartToolsTab("video");
                    setActiveView("tools");
                  }}
                  isStreaming={isStreaming}
                  isSignedIn={Boolean(user)}
                  voiceLang={settings.voiceLang}
                  voiceType={settings.voiceType || "default"}
                  voiceRate={settings.voiceRate ?? DEFAULT_SETTINGS.voiceRate}
                  voiceRateCustomized={settings.voiceRateCustomized}
                  onUpdateWebsiteFlow={handleUpdateWebsiteFlow}
                  onSaveWebsiteToLibrary={handleSaveWebsiteToLibrary}
                  onSelectClarificationOption={handleSelectClarificationOption}
                  onStartWebsiteFromResearch={(msgId, research) =>
                    handleStartWebsiteFromResearch(msgId, "one-go", research)
                  }
                  onShowToast={showToast}
                  idToken={getValidIdToken()}
                />
              </div>
              <div className="shrink-0 px-3 sm:px-4 pt-2 pb-safe omni-theme-bg">
                <ComposerBar
                  value={input}
                  onChange={handleComposerChange}
                  onSend={handleSend}
                  isStreaming={isStreaming}
                  onStop={() => abortRef.current?.abort()}
                  model={settings.model}
                  onChangeModel={handleChangeModel}
                  thinking={effectiveThinking}
                  onToggleThinking={(next) => updateSettings({ thinking: next })}
                  voiceLang={settings.voiceLang}
                  onOpenVoiceCall={() => setVoiceCallOpen(true)}
                  onOpenImages={() => handleNavigate("images")}
                  onOpenTools={() => {
                    setSmartToolsTab("brain");
                    handleNavigate("tools");
                  }}
                  attachments={attachments}
                  onAddAttachments={(a, charts) => {
                    setAttachments((p) => [...p, ...a].slice(0, 4));
                    if (charts?.length) setPendingCharts((p) => [...p, ...charts].slice(0, 2));
                  }}
                  onRemoveAttachment={(id) =>
                    setAttachments((p) => p.filter((x) => x.id !== id))
                  }
                  onFileError={(msg) => showToast(msg)}
                  isLoggedIn={Boolean(user)}
                  onRequireAuth={(reason) => handleRequireAuth(reason)}
                  imageLimit={imageLimit}
                  onImageLimitExpired={handleImageLimitExpired}
                  activeLimitPill={activeLimitPill}
                  onLimitPillExpired={handleLimitPillExpired}
                  chatRemaining={allowances.chatRemaining}
                  explicitMediaLimitJustHit={explicitMediaLimitJustHit}
                  activeTool={activeTool}
                  onClearActiveTool={() => setActiveTool(null)}
                  builtInPlugins={builtInEnabledObjects}
                  connectedPlugins={connectedPluginObjects}
                  selectedPluginIds={pluginState.selectedForChatIds}
                  onTogglePluginForChat={(id) =>
                    updatePluginState((prev) => togglePluginSelectedForChat(prev, id))
                  }
                  onOpenPlugins={() => handleNavigate("plugins")}
                />
              </div>
            </>
          )}

          {activeView === "images" && (
            <ImagesView
              user={user}
              idToken={getValidIdToken()}
              onRequireAuth={(reason) => handleRequireAuth(reason, "images")}
              onRefreshToken={trySilentGoogleRefresh}
              onSaveToLibrary={(item) => {
                addLibraryItem(item);
                showToast("Saved to Library");
              }}
              onCreditsUpdated={(credits) => {
                const tok = getValidIdToken();
                if (user && tok && sessionExpiresAt > Date.now()) {
                  persistSession({ ...user, credits }, tok, sessionExpiresAt);
                }
              }}
              onAllowanceUpdated={syncAllowanceFromServer}
              imageLimit={imageLimit}
              activeLimitPill={activeLimitPill}
              onImageLimitExpired={handleImageLimitExpired}
              onLimitPillExpired={handleLimitPillExpired}
              initialPreset={imagesInitialPreset}
              onClearInitialPreset={() => setImagesInitialPreset(null)}
            />
          )}

          {activeView === "websiteBuilder" && (
            <WebsiteBuilderView
              user={user}
              idToken={getValidIdToken()}
              savedWebsites={library
                .filter((item) => item.type === "website" && Boolean(item.website))
                .map((item) => item.website as WebsiteProject)}
              initialRequest={websiteBuilderRequest}
              onInitialRequestHandled={clearWebsiteBuilderRequest}
              onSaveWebsiteToLibrary={handleSaveWebsiteToLibrary}
              onDeleteWebsiteFromLibrary={(siteId) => {
                void deleteLibraryFromIndexedDb(siteId);
                persistLibrary(library.filter((item) => !(item.type === "website" && item.id === siteId)));
              }}
              onShowToast={showToast}
              onClose={() => handleNavigate("chat")}
            />
          )}

          {activeView === "library" && (
            <LibraryView
              user={user}
              items={library}
              chats={chats}
              onDelete={(id) => {
                if (!window.confirm("Delete this library item permanently?")) return; void deleteLibraryFromIndexedDb(id);
                persistLibrary(library.filter((i) => i.id !== id));
              }}
              onDeleteChat={handleDeleteChat}
              onRename={handleRenameLibraryItem}
              onOpenChat={(chatId) => {
                setActiveChatId(chatId);
                setActiveView("chat");
              }}
              onRequireAuth={(reason) => handleRequireAuth(reason, "library")}
              onOpenWebsite={(site) => {
                setActiveView("chat");
                const newChatId = crypto.randomUUID();
                const now = Date.now();
                const userMsg: ChatMessage = {
                  id: crypto.randomUUID(),
                  chatId: newChatId,
                  role: "user",
                  content: site.prompt || site.plan.siteName,
                  timestamp: now,
                };
                const assistantMsg: ChatMessage = {
                  id: crypto.randomUUID(),
                  chatId: newChatId,
                  role: "assistant",
                  content: `Here is your saved website **${site.plan.siteName}** opened directly in chat:`,
                  websiteFlow: {
                    step: "preview",
                    category: site.category,
                    prompt: site.prompt,
                    answers: {},

                    buildMode: "one-go",
                    project: site,

                  },
                  timestamp: now + 1,
                };
                const newThread: ChatThread = {
                  id: newChatId,
                  title: site.plan.siteName.slice(0, 48),
                  projectId: activeProjectId,
                  createdAt: now,
                  updatedAt: now,
                  messages: [userMsg, assistantMsg],
                };
                const updatedChats = deduplicateChats([newThread, ...chats]);
                setChats(updatedChats);
                setActiveChatId(newChatId);
                saveJson(STORAGE_KEYS.chats, updatedChats);
              }}
            />
          )}

          {activeView === "plugins" && (
            <PluginsView
              isSignedIn={Boolean(user)}
              pluginRecords={effectivePluginRecords}
              selectedForChat={pluginState.selectedForChatIds}
              statusLoading={pluginStatusLoading}
              statusError={pluginStatusError}
              onRetryStatus={() => void fetchPluginStatus(idToken || undefined, Boolean(user))}
              connectingPluginId={connectingPluginId}
              disconnectingPluginId={disconnectingPluginId}
              pluginErrors={pluginErrors}
              onClearPluginError={handleClearPluginError}
              pendingConnectPluginId={pendingConnectPluginId}
              onDismissPendingConnect={() => setPendingConnectPluginId(null)}
              onConnectPlugin={handleConnectPlugin}               onConnectAccountPlugin={handleConnectAccountPlugin}
              onCancelConnect={handleCancelPluginConnect}
              onDisconnectPlugin={(id) => void handleDisconnectPlugin(id)}
              onToggleChatPlugin={(id) => { updatePluginState((prev) => togglePluginSelectedForChat(prev, id)); handleNavigate("chat"); }}
              onRequestSignIn={(reason, pluginId) =>
                handleRequireAuth(
                  reason || "Sign in with Google to connect plugins to your account.",
                  "plugins",
                  pluginId
                )
              }
              onOpenBrainTools={() => {
                setSmartToolsTab("brain");
                handleNavigate("tools");
              }}
            />
          )}

          {activeView === "tools" &&
            (true ? (
              <SmartToolsView
                idToken={idToken || ""}
                onAllowanceUpdated={syncAllowanceFromServer}
                initialTab={smartToolsTab}
                initialVideoPrompt={pendingVideoPrompt}
                onVideoPromptHandled={() => setPendingVideoPrompt(null)}
                onOpenImages={() => handleNavigate("images")}
                onSelectBrainTool={(tool) => {
                  setActiveTool(tool);
                  setInput(tool.examplePrompt); handleNavigate("chat");
                  setActiveView("chat");
                  showToast(`${tool.name} activated`);
                }}
                onAskOmni={(prompt) => {
                  setActiveView("chat");
                  handleSend(prompt, []);
                }}
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center px-6 text-center">
                <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
                  Smart Tools
                </h1>
                <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400 max-w-sm">
                  Smart Tools guest ke liye bhi khula hai.
                </p>
                <button
                  type="button"
                  onClick={() => handleRequireAuth("Sign in with Google to use Smart Tools.", "tools")}
                  className="mt-5 inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  <GoogleGIcon className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" />
                  <span>Continue with Google</span>
                </button>
              </div>
            ))}

          {activeView === "settings" && (
            <SettingsView
              user={user}
              settings={settings}
              onUpdateSettings={updateSettings}
              onResetSettings={() => {
                if (!window.confirm("Reset all settings to defaults?")) return; updateSettings(DEFAULT_SETTINGS); setSettings(DEFAULT_SETTINGS);
                saveJson(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
              }}
              reminders={reminders}
              onAddReminder={(item) => {
                persistReminders([item, ...reminders]);
                showToast("Reminder added");
              }}
              onToggleReminder={(id) =>
                persistReminders(
                  reminders.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
                )
              }
              onDeleteReminder={(id) => window.confirm("Delete this reminder?") &&
                persistReminders(reminders.filter((r) => r.id !== id))
              }
              onUpdateReminder={(id, patch) =>
                persistReminders(
                  reminders.map((r) => (r.id === id ? { ...r, ...patch } : r))
                )
              }
              memories={memories}
              onAddMemory={(text, category) => {
                const now = Date.now();
                persistMemories([
                  {
                    id: crypto.randomUUID(),
                    text,
                    category,
                    createdAt: now,
                    updatedAt: now,
                  },
                  ...memories,
                ]);
                showToast("Saved to local memory");
              }}
              onDeleteMemory={(id) => window.confirm("Delete this saved memory?") &&
                persistMemories(memories.filter((m) => m.id !== id))
              }
              onClearMemories={() => {
                persistMemories([]);
                showToast("Local memory cleared");
              }}
              workflows={workflows}
              onAddWorkflow={(wf) => {
                persistWorkflows([wf, ...workflows]);
                showToast("Workflow template saved");
              }}
              onDeleteWorkflow={(id) => window.confirm("Delete this workflow template?") &&
                persistWorkflows(workflows.filter((w) => w.id !== id))
              }
              onRunWorkflow={handleOpenWorkflowInChat}
              customTools={customTools}
              onAddCustomTool={(tool) => {
                persistCustomTools([tool, ...customTools]);
                showToast("Custom API tool saved locally");
              }}
              onToggleCustomTool={(id) =>
                persistCustomTools(
                  customTools.map((t) =>
                    t.id === id ? { ...t, enabled: !t.enabled } : t
                  )
                )
              }
              onDeleteCustomTool={(id) => window.confirm("Delete this custom tool?") &&
                persistCustomTools(customTools.filter((t) => t.id !== id))
              }
              onTogglePlugin={handleTogglePlugin}
              pluginRecords={effectivePluginRecords}
              onDisconnectPlugin={(id) => void handleDisconnectPlugin(id)}
              onOpenPlugins={() => handleNavigate("plugins")}
              onOpenAuth={() => {
                setAuthReason(undefined);
                setAuthOpen(true);
              }}
              onLogout={handleLogout}
              onClearHistory={() => {
                if (!window.confirm("Delete ALL chat history permanently? This cannot be undone.")) return; persistChats([]);
                setActiveChatId(null);
              }}
              onClose={() => handleNavigate("chat")}
              allowances={allowances}
              isInstalled={isInstalled}
              isStandalone={pwaState.isStandalone}
              onInstallOrUninstall={
                shouldShowInstallOption({ isInstalled, isLoggedIn: Boolean(user) })
                  ? handleInstall
                  : undefined
              }
            />
          )}

          {activeView === "share" && sharedSnapshot && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <OmniLogo className="w-5 h-5 shrink-0" />
                  <span className="text-sm font-medium truncate">
                    {sharedSnapshot.title}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  New chat
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                <MessageList
                  messages={sharedSnapshot.messages}
                  onSaveImageToLibrary={() => {}}
                  voiceLang={settings.voiceLang}
                  voiceType={settings.voiceType || "default"}
                  voiceRate={settings.voiceRate ?? DEFAULT_SETTINGS.voiceRate}
                  voiceRateCustomized={settings.voiceRateCustomized}
                  readOnly
                />
              </div>
            </div>
          )}
        </div>)}</main>

      {/* Modals */}
      <AuthModal
        open={shouldRenderAuthModal({
          authReady,
          isSignedIn: Boolean(user),
          authOpen,
        })}
        reason={authReason}
        autoPrompt={authAutoPrompt}
        onClose={() => {
          setAuthOpen(false);
          setAuthAutoPrompt(false);
        }}
        onSuccess={async (credential) => {
          await handleGoogleLogin(credential);
          setAuthAutoPrompt(false);
        }}
      />

      <VoiceCallModal
        open={voiceCallOpen}
        onClose={() => setVoiceCallOpen(false)}
        model={settings.model}
        voiceLang={settings.voiceLang}
        voiceType={settings.voiceType || "default"}
        voiceRate={settings.voiceRate ?? DEFAULT_SETTINGS.voiceRate}
        voiceRateCustomized={settings.voiceRateCustomized}
        languagePreference={settings.languagePreference || "auto"}
        childMode={Boolean(settings.childMode)}
        responseLength={settings.responseLength || "balanced"}
        userName={user?.name}
        idToken={getValidIdToken()}
      />

      {/* In-app Reminder Alert Banner */}
      {activeReminderAlert && (
        <div
          className="fixed top-4 right-4 left-4 sm:left-auto sm:w-80 z-50 rounded-2xl bg-white dark:bg-zinc-900 border border-blue-200 dark:border-blue-800 shadow-2xl p-4 animate-omni-in"
          role="alert"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full omni-theme-accent text-white flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                Reminder
              </div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5 break-words">
                {activeReminderAlert.item.title}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                {activeReminderAlert.item.timeOfDay} · {activeReminderAlert.item.recurrence}
              </div>
              {activeReminderAlert.soundBlocked && (
                <button
                  type="button"
                  onClick={() => {
                    void playReminderTone().then((played) => {
                      if (played) {
                        setActiveReminderAlert((cur) =>
                          cur ? { ...cur, soundBlocked: false } : null
                        );
                      }
                    });
                  }}
                  className="mt-2 text-xs text-blue-600 dark:text-blue-400 underline cursor-pointer"
                >
                  Tap to play sound
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveReminderAlert(null)}
              aria-label="Dismiss reminder"
              className="p-1 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <InstallModal
        open={installModalOpen}
        installState={pwaState}
        onClose={() => setInstallModalOpen(false)}
        onConfirmInstall={handleConfirmInstallDialog}
      />

      {/* Subtle transient feedback pill */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium shadow-lg animate-omni-in pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
