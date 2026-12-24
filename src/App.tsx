import React, { useEffect, useRef, useState } from "react";
import {
  PanelLeftOpen,
  SquarePen,
  MoreVertical,
  Share2,
  LogIn,
  LogOut,
  Check,
} from "lucide-react";
import type {
  AppSettings,
  AppView,
  Attachment,
  ChatMessage,
  ChatThread,
  LibraryItem,
  ProjectItem,
  ShareSnapshot,
  UserProfile,
} from "./types";
import { DEFAULT_SETTINGS, INITIAL_CREDITS } from "./types";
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
import { OmniLogo } from "./components/OmniLogo";

const STORAGE_KEYS = {
  user: "omni_user_v1",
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

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() =>
    loadJson<UserProfile | null>(STORAGE_KEYS.user, null)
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

  const [sharedSnapshot, setSharedSnapshot] = useState<ShareSnapshot | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [settings.theme]);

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

  // Hydrate server-persisted workspace state on mount / user switch
  useEffect(() => {
    const headers: Record<string, string> = user?.email
      ? { "x-omni-user": user.email }
      : {};
    fetch("/api/state", { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (data.profile) {
          setUser(data.profile);
          saveJson(STORAGE_KEYS.user, data.profile);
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
  }, [user?.email]);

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
      headers: {
        "Content-Type": "application/json",
        ...(user?.email ? { "x-omni-user": user.email } : {}),
      },
      body: JSON.stringify({ chats: next }),
    }).catch(() => {});
  };

  const persistProjects = (next: ProjectItem[]) => {
    setProjects(next);
    saveJson(STORAGE_KEYS.projects, next);
    fetch("/api/state/projects", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(user?.email ? { "x-omni-user": user.email } : {}),
      },
      body: JSON.stringify({ projects: next }),
    }).catch(() => {});
  };

  const persistLibrary = (next: LibraryItem[]) => {
    setLibrary(next);
    saveJson(STORAGE_KEYS.library, next);
    fetch("/api/state/library", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(user?.email ? { "x-omni-user": user.email } : {}),
      },
      body: JSON.stringify({ library: next }),
    }).catch(() => {});
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveJson(STORAGE_KEYS.settings, next);
      fetch("/api/state/settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(user?.email ? { "x-omni-user": user.email } : {}),
        },
        body: JSON.stringify({ settings: next }),
      }).catch(() => {});
      return next;
    });
  };

  const handleGoogleLogin = async (email: string, name: string) => {
    const resp = await fetch("/api/auth/google", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name }),
    });
    if (!resp.ok) throw new Error("Sign in failed");
    const data = await resp.json();
    const profile: UserProfile = data.profile ?? {
      id: crypto.randomUUID(),
      name: name || email.split("@")[0],
      email,
      credits: INITIAL_CREDITS,
      createdAt: Date.now(),
    };
    setUser(profile);
    saveJson(STORAGE_KEYS.user, profile);
    if (Array.isArray(data.chats)) {
      setChats(data.chats);
      saveJson(STORAGE_KEYS.chats, data.chats);
    }
    if (Array.isArray(data.projects)) {
      setProjects(data.projects);
      saveJson(STORAGE_KEYS.projects, data.projects);
    }
    if (Array.isArray(data.library)) {
      setLibrary(data.library);
      saveJson(STORAGE_KEYS.library, data.library);
    }
    showToast(`Welcome, ${profile.name}`);
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem(STORAGE_KEYS.user);
    setActiveChatId(null);
    setActiveView("chat");
    showToast("Logged out");
  };

  const handleRequireAuth = (reason: string) => {
    setAuthReason(reason);
    setAuthOpen(true);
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

  const speakIfEnabled = (text: string) => {
    if (!settings.voiceReplies || !text.trim() || !("speechSynthesis" in window)) return;
    const clean = text.replace(/```[\s\S]*?```/g, " ").replace(/[*_#`>]/g, " ");
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean.slice(0, 700));
    u.lang = settings.voiceLang === "ur-PK" ? "ur-PK" : "en-US";
    window.speechSynthesis.speak(u);
  };

  const triggerInlineImage = async (
    chatId: string,
    assistantId: string,
    imgPrompt: string
  ) => {
    if (!user) {
      updateAssistantMessage(chatId, assistantId, (m) => ({
        ...m,
        statusText: undefined,
        content: "Sign in with Google to create or edit images. Chat stays free anytime.",
        showNextStepLine: false,
      }));
      handleRequireAuth("Sign in with Google to create images.");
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
          "x-omni-user": user.email,
        },
        body: JSON.stringify({
          prompt: imgPrompt,
          aspectRatio: imgPrompt.toLowerCase().includes("banner") || imgPrompt.toLowerCase().includes("thumbnail") ? "16:9" : imgPrompt.toLowerCase().includes("poster") ? "3:4" : "1:1",
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.dataUrl) {
        updateAssistantMessage(chatId, assistantId, (m) => ({
          ...m,
          statusText: undefined,
          content: data.error || "Could not create that image right now. No credits were deducted.",
          showNextStepLine: false,
        }));
        return;
      }
      if (typeof data.credits === "number") {
        const updatedUser = { ...user, credits: data.credits };
        setUser(updatedUser);
        saveJson(STORAGE_KEYS.user, updatedUser);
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

  const handleSend = async (overrideText?: string, overrideAtts?: Attachment[]) => {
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

    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(user?.email ? { "x-omni-user": user.email } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: text,
          history: existingHistory,
          attachments: sentAtts,
          model: settings.model,
          userName: user?.name || "",
          location,
        }),
      });

      const reader = resp.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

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
                await triggerInlineImage(chatId, assistantId, ev.prompt);
              } else if (ev.type === "done") {
                if (typeof ev.credits === "number" && user) {
                  const nextUser = { ...user, credits: ev.credits };
                  setUser(nextUser);
                  saveJson(STORAGE_KEYS.user, nextUser);
                }
                updateAssistantMessage(chatId, assistantId, (m) => ({
                  ...m,
                  statusText: undefined,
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
          headers: {
            "Content-Type": "application/json",
            ...(user?.email ? { "x-omni-user": user.email } : {}),
          },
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
    <div className="h-[100dvh] w-full flex overflow-hidden bg-white dark:bg-[#212121] text-zinc-900 dark:text-zinc-100">
      {/* Left Sidebar (Desktop persistent + Mobile drawer) */}
      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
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
                    onOpenImages={() => setActiveView("images")}
                    onOpenTools={() => setActiveView("tools")}
                    attachments={attachments}
                    onAddAttachments={(a) => setAttachments((p) => [...p, ...a].slice(0, 4))}
                    onRemoveAttachment={(id) =>
                      setAttachments((p) => p.filter((x) => x.id !== id))
                    }
                  />
                </div>
              </div>

              {/* Mobile bottom Ask Omni bar */}
              <div className="md:hidden px-3 pt-2 pb-safe bg-white dark:bg-[#212121]">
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
                  onOpenImages={() => setActiveView("images")}
                  onOpenTools={() => setActiveView("tools")}
                  attachments={attachments}
                  onAddAttachments={(a) => setAttachments((p) => [...p, ...a].slice(0, 4))}
                  onRemoveAttachment={(id) =>
                    setAttachments((p) => p.filter((x) => x.id !== id))
                  }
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
                />
              </div>
              <div className="shrink-0 px-3 sm:px-4 pt-2 pb-safe bg-white dark:bg-[#212121]">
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
                  onOpenImages={() => setActiveView("images")}
                  onOpenTools={() => setActiveView("tools")}
                  attachments={attachments}
                  onAddAttachments={(a) => setAttachments((p) => [...p, ...a].slice(0, 4))}
                  onRemoveAttachment={(id) =>
                    setAttachments((p) => p.filter((x) => x.id !== id))
                  }
                />
              </div>
            </>
          )}

          {activeView === "images" && (
            <ImagesView
              user={user}
              onRequireAuth={handleRequireAuth}
              onSaveToLibrary={(item) => {
                persistLibrary([item, ...library]);
                showToast("Saved to Library");
              }}
              onCreditsUpdated={(credits) => {
                if (user) {
                  const next = { ...user, credits };
                  setUser(next);
                  saveJson(STORAGE_KEYS.user, next);
                }
              }}
            />
          )}

          {activeView === "library" && (
            <LibraryView
              user={user}
              items={library}
              onDelete={(id) => persistLibrary(library.filter((i) => i.id !== id))}
              onRequireAuth={handleRequireAuth}
            />
          )}

          {activeView === "plugins" && (
            <PluginsView
              enabledPlugins={settings.enabledPlugins}
              onTogglePlugin={handleTogglePlugin}
            />
          )}

          {activeView === "tools" && (
            <SmartToolsView
              onAskOmni={(prompt) => {
                setActiveView("chat");
                handleSend(prompt, []);
              }}
            />
          )}

          {activeView === "settings" && (
            <SettingsView
              user={user}
              settings={settings}
              onUpdateSettings={updateSettings}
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
        userName={user?.name}
        userEmail={user?.email}
      />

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
