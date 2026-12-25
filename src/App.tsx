import React, { useEffect, useRef, useState } from "react";
import {
  PanelLeftOpen,
  SquarePen,
  MoreVertical,
  Share2,
  LogIn,
  LogOut,
  Check,
  Bell,
  X,
} from "lucide-react";
import type {
  AppSettings,
  AppView,
  Attachment,
  ChatMessage,
  ChatThread,
  LibraryItem,
  ProjectItem,
  ReminderItem,
  ShareSnapshot,
  UserProfile,
} from "./types";
import { COLOR_THEMES, DEFAULT_SETTINGS, INITIAL_CREDITS } from "./types";
import { Sidebar } from "./components/Sidebar";
import { ComposerBar } from "./components/ComposerBar";
import { MessageList } from "./components/MessageList";
import { ImagesView } from "./components/ImagesView";
import { LibraryView } from "./components/LibraryView";
import { PluginsView } from "./components/PluginsView";
import { SmartToolsView } from "./components/SmartToolsView";
import { SettingsView } from "./components/SettingsView";
import { AuthModal } from "./components/AuthModal";
import { VoiceCallModal } from "./components/VoiceCallModal";
import { GoogleGIcon, OmniLogo } from "./components/OmniLogo";
import { speakOmniText } from "./utils/tts";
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

interface StoredSession {
  profile: UserProfile;
  idToken: string;
  expiresAt: number;
}

interface PendingRequest {
  text?: string;
  attachments?: Attachment[];
  view?: AppView;
}

const STORAGE_KEYS = {
  user: "omni_user_v1",
  session: "omni_session_v1",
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
    localStorage.setItem(key, JSON.stringify(val));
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

function loadValidSession(): StoredSession | null {
  try {
    const s = loadJson<StoredSession | null>(STORAGE_KEYS.session, null);
    if (!s || !s.profile || !s.idToken || typeof s.expiresAt !== "number") {
      return null;
    }
    if (s.expiresAt <= Date.now()) {
      localStorage.removeItem(STORAGE_KEYS.session);
      localStorage.removeItem(STORAGE_KEYS.user);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export default function App() {
  const initialSession = loadValidSession();
  const [user, setUser] = useState<UserProfile | null>(
    () => initialSession?.profile ?? null
  );
  const [idToken, setIdToken] = useState<string | null>(
    () => initialSession?.idToken ?? null
  );
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number>(
    () => initialSession?.expiresAt ?? 0
  );
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<AppSettings>>(STORAGE_KEYS.settings, {}),
  }));
  const [chats, setChats] = useState<ChatThread[]>(() =>
    loadJson<ChatThread[]>(STORAGE_KEYS.chats, [])
  );
  const [projects, setProjects] = useState<ProjectItem[]>(() =>
    loadJson<ProjectItem[]>(STORAGE_KEYS.projects, [])
  );
  const [library, setLibrary] = useState<LibraryItem[]>(() =>
    loadJson<LibraryItem[]>(STORAGE_KEYS.library, [])
  );

  const [activeView, setActiveView] = useState<AppView>("chat");
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const [dotsOpen, setDotsOpen] = useState(false);
  const dotsRef = useRef<HTMLDivElement>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [authOpen, setAuthOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [voiceCallOpen, setVoiceCallOpen] = useState(false);
  const pendingRequestRef = useRef<PendingRequest | null>(null);

  const [sharedSnapshot, setSharedSnapshot] = useState<ShareSnapshot | null>(null);
  const [reminders, setReminders] = useState<ReminderItem[]>(() => loadReminders());
  const [activeReminderAlert, setActiveReminderAlert] = useState<{
    item: ReminderItem;
    soundBlocked: boolean;
  } | null>(null);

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

  // Check URL for ?share=<id>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get("share");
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
    }
  }, []);

  const clearSession = () => {
    setUser(null);
    setIdToken(null);
    setSessionExpiresAt(0);
    localStorage.removeItem(STORAGE_KEYS.session);
    localStorage.removeItem(STORAGE_KEYS.user);
  };

  const getValidIdToken = (): string | null => {
    if (!idToken || !sessionExpiresAt) return null;
    if (sessionExpiresAt <= Date.now()) {
      clearSession();
      return null;
    }
    return idToken;
  };

  const buildAuthHeaders = (includeJson = false): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (includeJson) headers["Content-Type"] = "application/json";
    const token = getValidIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  };

  const persistSession = (profile: UserProfile, token: string, expiresAt: number) => {
    setUser(profile);
    setIdToken(token);
    setSessionExpiresAt(expiresAt);
    saveJson(STORAGE_KEYS.session, { profile, idToken: token, expiresAt });
    saveJson(STORAGE_KEYS.user, profile);
  };

  // Auto-expire session cleanly when Google ID token expires
  useEffect(() => {
    if (!sessionExpiresAt) return;
    const msLeft = sessionExpiresAt - Date.now();
    if (msLeft <= 0) {
      clearSession();
      return;
    }
    const timer = window.setTimeout(() => {
      clearSession();
      showToast("Session expired. Please sign in again.");
    }, Math.min(msLeft, 2147483647));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionExpiresAt]);

  // Hydrate server-persisted workspace state on mount / verified user switch
  useEffect(() => {
    const token = getValidIdToken();
    const headers: Record<string, string> = token
      ? { Authorization: `Bearer ${token}` }
      : {};
    fetch("/api/state", { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (data.profile && token && sessionExpiresAt > Date.now()) {
          persistSession(data.profile, token, sessionExpiresAt);
        }
        if (Array.isArray(data.chats) && data.chats.length > 0) {
          setChats(data.chats);
          saveJson(STORAGE_KEYS.chats, data.chats);
        }
        if (Array.isArray(data.projects) && data.projects.length > 0) {
          setProjects(data.projects);
          saveJson(STORAGE_KEYS.projects, data.projects);
        }
        if (Array.isArray(data.library) && data.library.length > 0) {
          setLibrary(data.library);
          saveJson(STORAGE_KEYS.library, data.library);
        }
        if (data.settings) {
          const merged = { ...DEFAULT_SETTINGS, ...data.settings };
          setSettings(merged);
          saveJson(STORAGE_KEYS.settings, merged);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, idToken]);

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
    setChats(next);
    saveJson(STORAGE_KEYS.chats, next);
    fetch("/api/state/chats", {
      method: "PUT",
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ chats: next }),
    }).catch(() => {});
  };

  const persistProjects = (next: ProjectItem[]) => {
    setProjects(next);
    saveJson(STORAGE_KEYS.projects, next);
    fetch("/api/state/projects", {
      method: "PUT",
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ projects: next }),
    }).catch(() => {});
  };

  const persistLibrary = (next: LibraryItem[]) => {
    setLibrary(next);
    saveJson(STORAGE_KEYS.library, next);
    fetch("/api/state/library", {
      method: "PUT",
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ library: next }),
    }).catch(() => {});
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveJson(STORAGE_KEYS.settings, next);
      fetch("/api/state/settings", {
        method: "PUT",
        headers: buildAuthHeaders(true),
        body: JSON.stringify({ settings: next }),
      }).catch(() => {});
      return next;
    });
  };

  const handleGoogleLogin = async (credential: string) => {
    const resp = await fetch("/api/auth/google", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.profile) {
      throw new Error(
        data?.error || "Could not verify your Google account. Please try again."
      );
    }
    const expiresAt =
      typeof data.expiresAt === "number" && data.expiresAt > Date.now()
        ? data.expiresAt
        : Date.now() + 55 * 60 * 1000;
    const profile: UserProfile = {
      ...data.profile,
      credits:
        typeof data.profile.credits === "number"
          ? data.profile.credits
          : INITIAL_CREDITS,
    };
    persistSession(profile, credential, expiresAt);
    if (Array.isArray(data.chats) && data.chats.length > 0) {
      setChats(data.chats);
      saveJson(STORAGE_KEYS.chats, data.chats);
    }
    if (Array.isArray(data.projects) && data.projects.length > 0) {
      setProjects(data.projects);
      saveJson(STORAGE_KEYS.projects, data.projects);
    }
    if (Array.isArray(data.library) && data.library.length > 0) {
      setLibrary(data.library);
      saveJson(STORAGE_KEYS.library, data.library);
    }
    showToast(`Welcome, ${profile.name}`);

    // Auto-resume any pending gated request or navigation right after sign-in
    const pending = pendingRequestRef.current;
    pendingRequestRef.current = null;
    if (pending) {
      if (pending.view) {
        setActiveView(pending.view);
      } else if (pending.text || (pending.attachments && pending.attachments.length > 0)) {
        window.setTimeout(() => {
          void handleSend(pending.text || "", pending.attachments || [], credential);
        }, 50);
      }
    }
  };

  const handleLogout = () => {
    clearSession();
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

  const handleRequireAuth = (reason: string, pendingView?: AppView) => {
    if (pendingView) {
      pendingRequestRef.current = { view: pendingView };
    }
    setAuthReason(reason);
    setAuthOpen(true);
  };

  const handleNavigate = (view: AppView) => {
    const gated: AppView[] = ["images", "library", "plugins", "tools"];
    if (gated.includes(view) && (!user || !getValidIdToken())) {
      const labelMap: Record<string, string> = {
        images: "create or edit images",
        library: "access your Library",
        plugins: "use Plugins",
        tools: "use Smart Tools",
      };
      handleRequireAuth(`Sign in with Google to ${labelMap[view] || "continue"}.`, view);
      return;
    }
    setActiveView(view);
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setActiveChatId(null);
    setActiveView("chat");
    setInput("");
    setAttachments([]);
    if (window.location.search.includes("share=")) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  };

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;

  const updateAssistantMessage = (
    chatId: string,
    msgId: string,
    updater: (m: ChatMessage) => ChatMessage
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
      saveJson(STORAGE_KEYS.chats, next);
      return next;
    });
  };

  const persistReminders = (next: ReminderItem[]) => {
    setReminders(next);
    saveReminders(next);
  };

  const speakIfEnabled = (text: string) => {
    if (!settings.voiceReplies || !text.trim() || !("speechSynthesis" in window)) return;
    speakOmniText(text, {
      voiceLang: settings.voiceLang,
      voiceType: settings.voiceType || "default",
      voiceRate: settings.voiceRate ?? 1.0,
    });
  };

  const triggerInlineImage = async (
    chatId: string,
    assistantId: string,
    imgPrompt: string,
    overrideToken?: string | null
  ) => {
    const token = overrideToken ?? getValidIdToken();
    if (!user || !token) {
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        content: "Please sign in with Google to create or edit images. Plain text chat stays free anytime.",
        loginRequired: true,
        loginAction: "image",
        showNextStepLine: false,
      }));
      handleRequireAuth("Sign in with Google to create or edit images.");
      return;
    }

    updateAssistantMessage(chatId, assistantId, (m) => ({
      ...m,
      statusText: "Creating image...",
    }));

    try {
      const resp = await fetch("/api/image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt: imgPrompt,
          aspectRatio: imgPrompt.toLowerCase().includes("banner") || imgPrompt.toLowerCase().includes("thumbnail") ? "16:9" : imgPrompt.toLowerCase().includes("poster") ? "3:4" : "1:1",
        }),
      });
      const data = await resp.json();
      if (resp.status === 401 || data?.loginRequired) {
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: data?.error || data?.message || "Please sign in with Google to create or edit images.",
          loginRequired: true,
          loginAction: "image",
          showNextStepLine: false,
        }));
        handleRequireAuth("Sign in with Google to create or edit images.");
        return;
      }
      if (!resp.ok || !data.dataUrl) {
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: data.error || "Could not create that image right now. No credits were deducted.",
          showNextStepLine: false,
        }));
        return;
      }
      if (typeof data.credits === "number" && sessionExpiresAt > Date.now()) {
        const updatedUser = { ...user, credits: data.credits };
        persistSession(updatedUser, token, sessionExpiresAt);
      }
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        content: "",
        image: {
          dataUrl: data.dataUrl,
          mimeType: data.mimeType || "image/png",
          prompt: imgPrompt,
          aspectRatio: data.aspectRatio,
          savedToLibrary: false,
        },
        showNextStepLine: true,
      }));
    } catch {
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        content: "Image generation hit a brief pause. No credits were deducted.",
      }));
    }
  };

  const handleSend = async (
    overrideText?: string,
    overrideAtts?: Attachment[],
    overrideToken?: string | null
  ) => {
    const text = (overrideText ?? input).trim();
    const sentAtts = overrideAtts ?? attachments;
    if ((!text && sentAtts.length === 0) || isStreaming) return;

    setActiveView("chat");
    setInput("");
    setAttachments([]);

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

    const assistantId = crypto.randomUUID();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      chatId: chatId || "",
      role: "assistant",
      content: "",
      timestamp: now + 1,
      model: settings.model,
      statusText: "Thinking...",
    };

    let updatedChats: ChatThread[];
    if (!chatId || !chats.some((c) => c.id === chatId)) {
      chatId = crypto.randomUUID();
      userMsg.chatId = chatId;
      assistantMsg.chatId = chatId;
      const newThread: ChatThread = {
        id: chatId,
        title: (text || sentAtts[0]?.name || "New chat").slice(0, 48),
        projectId: activeProjectId,
        createdAt: now,
        updatedAt: now,
        messages: [userMsg, assistantMsg],
      };
      updatedChats = [newThread, ...chats];
      setActiveChatId(chatId);
    } else {
      const target = chats.find((c) => c.id === chatId)!;
      existingHistory = target.messages
        .filter((m) => m.content)
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));
      userMsg.chatId = chatId;
      assistantMsg.chatId = chatId;
      updatedChats = chats.map((c) =>
        c.id === chatId
          ? {
              ...c,
              updatedAt: now,
              messages: [...c.messages, userMsg, assistantMsg],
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

    // Local reminder creation / list (NO login required, instant response)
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
      speakIfEnabled(listMsg);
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
        showToast("Reminder saved");
        return;
      }
    }

    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    // Optional geolocation for nearby Maps queries
    let location: { latitude: number; longitude: number } | null = null;
    if (/near me|nearby|directions|how far/i.test(text) && navigator.geolocation) {
      location = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            }),
          () => resolve(null),
          { timeout: 2000 }
        );
      });
    }

    const activeToken = overrideToken ?? getValidIdToken();
    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: text,
          history: existingHistory,
          attachments: sentAtts,
          model: settings.model,
          userName: user?.name || "",
          languagePreference: settings.languagePreference || "auto",
          childMode: effectiveChildMode,
          responseLength: settings.responseLength || "balanced",
          location,
        }),
      });

      const reader = resp.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";
      let receivedImage = false;

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const ev = JSON.parse(line);
              if (ev.type === "status" && ev.text) {
                updateAssistantMessage(chatId, assistantId, (m) => ({
                  ...m,
                  statusText: ev.text,
                }));
              } else if (ev.type === "delta" && ev.text) {
                accumulated += ev.text;
                const snapshot = accumulated;
                updateAssistantMessage(chatId, assistantId, (m) => ({
                  ...m,
                  statusText: undefined,
                  content: snapshot,
                }));
              } else if (ev.type === "image" && ev.dataUrl) {
                receivedImage = true;
                updateAssistantMessage(chatId, assistantId, (m) => ({
                  ...m,
                  statusText: undefined,
                  image: {
                    dataUrl: ev.dataUrl,
                    mimeType: ev.mimeType || "image/png",
                    prompt: ev.alt || text || "Omni image",
                    edited: Boolean(ev.edited),
                    savedToLibrary: false,
                  },
                }));
              } else if (ev.type === "login_required") {
                const msgText =
                  ev.message ||
                  ev.text ||
                  "Please sign in with Google to use this feature. Plain text chat stays free anytime.";
                pendingRequestRef.current = { text, attachments: sentAtts };
                if (activeToken && getValidIdToken() === activeToken && !overrideToken) {
                  clearSession();
                }
                updateAssistantMessage(chatId, assistantId, (m) => ({
                  ...m,
                  statusText: undefined,
                  content: msgText,
                  loginRequired: true,
                  loginAction: ev.action,
                  showNextStepLine: false,
                }));
                setAuthReason(msgText);
                setAuthOpen(true);
              } else if (ev.type === "mcq" && ev.mcq) {
                updateAssistantMessage(chatId, assistantId, (m) => ({
                  ...m,
                  statusText: undefined,
                  content: ev.text || "",
                  mcq: ev.mcq,
                }));
              } else if (ev.type === "places" && Array.isArray(ev.places)) {
                updateAssistantMessage(chatId, assistantId, (m) => ({
                  ...m,
                  places: ev.places,
                }));
              } else if (ev.type === "trigger_image" && ev.prompt) {
                pendingRequestRef.current = { text, attachments: sentAtts };
                await triggerInlineImage(chatId, assistantId, ev.prompt, activeToken);
              } else if (ev.type === "done") {
                if (typeof ev.credits === "number" && user && activeToken && sessionExpiresAt > Date.now()) {
                  const nextUser = { ...user, credits: ev.credits };
                  persistSession(nextUser, activeToken, sessionExpiresAt);
                }
                updateAssistantMessage(chatId, assistantId, (m) => ({
                  ...m,
                  statusText: undefined,
                  content:
                    receivedImage && !accumulated && typeof ev.text === "string"
                      ? ev.text
                      : m.content,
                  showNextStepLine: Boolean(ev.showNextStepLine),
                }));
              }
            } catch {
              // ignore malformed stream line
            }
          }
        }
      }

      if (accumulated) {
        speakIfEnabled(accumulated);
      }

      // Sync latest chats to server store
      setChats((latest) => {
        fetch("/api/state/chats", {
          method: "PUT",
          headers: buildAuthHeaders(true),
          body: JSON.stringify({ chats: latest }),
        }).catch(() => {});
        return latest;
      });
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== "AbortError") {
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content:
            m.content ||
            "Connection paused briefly. Please try again—no credits were deducted.",
        }));
      } else {
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
        }));
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSaveImageFromChat = (msg: ChatMessage) => {
    if (!msg.image) return;
    if (!user) {
      handleRequireAuth("Sign in with Google to save images to your Library.");
      return;
    }
    const item: LibraryItem = {
      id: crypto.randomUUID(),
      title: msg.image.prompt.slice(0, 60) || "Omni image",
      type: "image",
      dataUrl: msg.image.dataUrl,
      prompt: msg.image.prompt,
      createdAt: Date.now(),
    };
    persistLibrary([item, ...library]);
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
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setShareCopied(true);
    showToast("Share link copied");
    setTimeout(() => setShareCopied(false), 1800);
  };

  const handleDeleteChat = (id: string) => {
    const next = chats.filter((c) => c.id !== id);
    persistChats(next);
    if (activeChatId === id) setActiveChatId(null);
  };

  const handleCreateProject = (name: string) => {
    const next: ProjectItem[] = [
      { id: crypto.randomUUID(), name, createdAt: Date.now() },
      ...projects,
    ];
    persistProjects(next);
  };

  const handleDeleteProject = (id: string) => {
    persistProjects(projects.filter((p) => p.id !== id));
    if (activeProjectId === id) setActiveProjectId(null);
  };

  const handleTogglePlugin = (pluginId: string) => {
    const exists = settings.enabledPlugins.includes(pluginId);
    const next = exists
      ? settings.enabledPlugins.filter((p) => p !== pluginId)
      : [...settings.enabledPlugins, pluginId];
    updateSettings({ enabledPlugins: next });
  };

  const isEmptyHome = activeView === "chat" && (!activeChat || activeChat.messages.length === 0);

  return (
    <div className="h-[100dvh] w-full flex overflow-hidden omni-theme-bg text-zinc-900 dark:text-zinc-100">
      {/* Left Sidebar (Desktop persistent + Mobile drawer) */}
      <Sidebar
        activeView={activeView}
        onNavigate={handleNavigate}
        onNewChat={handleNewChat}
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={(id) => {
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
        onOpenAuth={() => {
          setAuthReason(undefined);
          setAuthOpen(true);
        }}
        onOpenSettings={() => setActiveView("settings")}
        onLogoutRequest={() => setLogoutConfirmOpen(true)}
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

          {/* Right side: Mobile new-chat icon + Three-dot menu (ONLY Share link & Login/Logout) */}
          <div className="flex items-center gap-1 shrink-0">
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
                  {user ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDotsOpen(false);
                        setLogoutConfirmOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Logout</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDotsOpen(false);
                        setAuthReason(undefined);
                        setAuthOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <LogIn className="w-4 h-4 text-zinc-500" />
                      <span>Login</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active View Content */}
        <div className="flex-1 min-h-0 flex flex-col">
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
                    onChange={setInput}
                    onSend={handleSend}
                    isStreaming={isStreaming}
                    onStop={() => abortRef.current?.abort()}
                    model={settings.model}
                    onChangeModel={(m) => updateSettings({ model: m })}
                    voiceLang={settings.voiceLang}
                    onOpenVoiceCall={() => setVoiceCallOpen(true)}
                    onOpenImages={() => handleNavigate("images")}
                    onOpenTools={() => handleNavigate("tools")}
                    attachments={attachments}
                    onAddAttachments={(a) => setAttachments((p) => [...p, ...a].slice(0, 4))}
                    onRemoveAttachment={(id) =>
                      setAttachments((p) => p.filter((x) => x.id !== id))
                    }
                    isLoggedIn={Boolean(user && idToken)}
                    onRequireAuth={(reason) => handleRequireAuth(reason)}
                  />
                </div>
              </div>

              {/* Mobile bottom Ask Omni bar */}
              <div className="md:hidden px-3 pt-2 pb-safe omni-theme-bg">
                <ComposerBar
                  value={input}
                  onChange={setInput}
                  onSend={handleSend}
                  isStreaming={isStreaming}
                  onStop={() => abortRef.current?.abort()}
                  model={settings.model}
                  onChangeModel={(m) => updateSettings({ model: m })}
                  voiceLang={settings.voiceLang}
                  onOpenVoiceCall={() => setVoiceCallOpen(true)}
                  onOpenImages={() => handleNavigate("images")}
                  onOpenTools={() => handleNavigate("tools")}
                  attachments={attachments}
                  onAddAttachments={(a) => setAttachments((p) => [...p, ...a].slice(0, 4))}
                  onRemoveAttachment={(id) =>
                    setAttachments((p) => p.filter((x) => x.id !== id))
                  }
                  isLoggedIn={Boolean(user && idToken)}
                  onRequireAuth={(reason) => handleRequireAuth(reason)}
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
                  onOpenAuth={(reason) => handleRequireAuth(reason || "Sign in with Google to continue.")}
                  voiceLang={settings.voiceLang}
                  voiceType={settings.voiceType || "default"}
                  voiceRate={settings.voiceRate ?? 1.0}
                />
              </div>
              <div className="shrink-0 px-3 sm:px-4 pt-2 pb-safe omni-theme-bg">
                <ComposerBar
                  value={input}
                  onChange={setInput}
                  onSend={handleSend}
                  isStreaming={isStreaming}
                  onStop={() => abortRef.current?.abort()}
                  model={settings.model}
                  onChangeModel={(m) => updateSettings({ model: m })}
                  voiceLang={settings.voiceLang}
                  onOpenVoiceCall={() => setVoiceCallOpen(true)}
                  onOpenImages={() => handleNavigate("images")}
                  onOpenTools={() => handleNavigate("tools")}
                  attachments={attachments}
                  onAddAttachments={(a) => setAttachments((p) => [...p, ...a].slice(0, 4))}
                  onRemoveAttachment={(id) =>
                    setAttachments((p) => p.filter((x) => x.id !== id))
                  }
                  isLoggedIn={Boolean(user && idToken)}
                  onRequireAuth={(reason) => handleRequireAuth(reason)}
                />
              </div>
            </>
          )}

          {activeView === "images" && (
            <ImagesView
              user={user}
              idToken={idToken}
              onRequireAuth={(reason) => handleRequireAuth(reason, "images")}
              onSaveToLibrary={(item) => {
                persistLibrary([item, ...library]);
                showToast("Saved to Library");
              }}
              onCreditsUpdated={(credits) => {
                if (user && idToken && sessionExpiresAt > Date.now()) {
                  persistSession({ ...user, credits }, idToken, sessionExpiresAt);
                }
              }}
            />
          )}

          {activeView === "library" && (
            <LibraryView
              user={user}
              items={library}
              onDelete={(id) => persistLibrary(library.filter((i) => i.id !== id))}
              onRequireAuth={(reason) => handleRequireAuth(reason, "library")}
            />
          )}

          {activeView === "plugins" &&
            (user && idToken ? (
              <PluginsView
                enabledPlugins={settings.enabledPlugins}
                onTogglePlugin={handleTogglePlugin}
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center px-6 text-center">
                <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
                  Plugins
                </h1>
                <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400 max-w-sm">
                  Sign in with Google to enable and manage plugins.
                </p>
                <button
                  type="button"
                  onClick={() => handleRequireAuth("Sign in with Google to use Plugins.", "plugins")}
                  className="mt-5 inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  <GoogleGIcon className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" />
                  <span>Continue with Google</span>
                </button>
              </div>
            ))}

          {activeView === "tools" &&
            (user && idToken ? (
              <SmartToolsView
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
                  Sign in with Google to access Smart Tools.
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
                setSettings(DEFAULT_SETTINGS);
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
              onDeleteReminder={(id) =>
                persistReminders(reminders.filter((r) => r.id !== id))
              }
              onUpdateReminder={(id, patch) =>
                persistReminders(
                  reminders.map((r) => (r.id === id ? { ...r, ...patch } : r))
                )
              }
              onOpenAuth={() => {
                setAuthReason(undefined);
                setAuthOpen(true);
              }}
              onLogout={handleLogout}
              onClearHistory={() => {
                persistChats([]);
                setActiveChatId(null);
              }}
              onClose={() => setActiveView("chat")}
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
                  voiceRate={settings.voiceRate ?? 1.0}
                  readOnly
                />
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Modals */}
      <AuthModal
        open={authOpen}
        reason={authReason}
        onClose={() => setAuthOpen(false)}
        onSuccess={handleGoogleLogin}
      />

      <VoiceCallModal
        open={voiceCallOpen}
        onClose={() => setVoiceCallOpen(false)}
        model={settings.model}
        voiceLang={settings.voiceLang}
        voiceType={settings.voiceType || "default"}
        voiceRate={settings.voiceRate ?? 1.0}
        userName={user?.name}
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

      {/* Red Logout Yes/No confirmation (accessible from three-dot menu too) */}
      {logoutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm logout"
          onClick={() => setLogoutConfirmOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-xl animate-omni-in"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Logout?
            </h2>
            <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
              Are you sure you want to log out of Omni?
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirmOpen(false);
                  handleLogout();
                }}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-red-600 text-white hover:bg-red-700 cursor-pointer"
              >
                Yes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle transient feedback pill */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium shadow-lg animate-omni-in pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
