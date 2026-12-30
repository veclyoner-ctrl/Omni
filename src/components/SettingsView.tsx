import React, { useEffect, useState } from "react";
import {
  SlidersHorizontal,
  Palette,
  Volume2,
  Bell,
  Database,
  User,
  LogOut,
  LogIn,
  Trash2,
  Check,
  X,
  Plus,
  Play,
  Square,
  RotateCcw,
  Brain,
  GitBranch,
  Plug,
  AlertTriangle,
  ExternalLink,
  Download,
  CreditCard,
} from "lucide-react";
import { getInstallActionLabel, shouldShowInstallOption } from "../utils/pwaInstall";
import { CONNECTOR_TO_PLUGIN_ID, type PluginRuntimeRecord } from "../utils/plugins";
import type {
  AppSettings,
  ColorTheme,
  CustomApiTool,
  MemoryItem,
  OmniModelId,
  ReminderItem,
  ReminderRecurrence,
  ResponseLength,
  UserAllowances,
  UserProfile,
  VoiceLang,
  VoiceType,
  WorkflowTemplate,
} from "../types";
import {
  COLOR_THEMES,
  INITIAL_CREDITS,
  LANGUAGE_OPTIONS,
  OMNI_MODELS,
} from "../types";
import { createInitialAllowances, formatAllowanceSummary } from "../utils/allowances";
import { DAILY_WEBSITE_LIMIT } from "../utils/websiteQuota";
import {
  getCloudPlaybackRate,
  getCloudVoiceName,
  speakOmniText,
  stopOmniSpeech,
} from "../utils/tts";
import {
  formatReminderTime,
  getUserTimezone,
  playReminderTone,
  unlockReminderAudio,
} from "../utils/reminders";
import {
  BUILT_IN_CONNECTORS,
  runCustomApiTool,
  validateSafeApiUrl,
} from "../utils/connectors";
import { buildWorkflowFromPrompt } from "../utils/workflows";

interface SettingsViewProps {
  user: UserProfile | null;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetSettings: () => void;
  reminders: ReminderItem[];
  onAddReminder: (item: ReminderItem) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onUpdateReminder: (id: string, patch: Partial<ReminderItem>) => void;
  memories: MemoryItem[];
  onAddMemory: (text: string, category: MemoryItem["category"]) => void;
  onDeleteMemory: (id: string) => void;
  onClearMemories: () => void;
  workflows: WorkflowTemplate[];
  onAddWorkflow: (wf: WorkflowTemplate) => void;
  onDeleteWorkflow: (id: string) => void;
  onRunWorkflow: (wf: WorkflowTemplate) => void;
  customTools: CustomApiTool[];
  onAddCustomTool: (tool: CustomApiTool) => void;
  onToggleCustomTool: (id: string) => void;
  onDeleteCustomTool: (id: string) => void;
  onTogglePlugin: (id: string) => void;
  pluginRecords?: Readonly<Record<string, PluginRuntimeRecord>>;
  onDisconnectPlugin?: (id: string) => void;
  onOpenPlugins?: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onClearHistory: () => void;
  onClose?: () => void;
  allowances?: UserAllowances | null;
  isInstalled?: boolean;
  isStandalone?: boolean;
  onInstallOrUninstall?: () => void;
}

type SettingsTab =
  | "general"
  | "appearance"
  | "voice"
  | "memory"
  | "workflows"
  | "tools"
  | "reminders"
  | "data"
  | "account"
  | "plans";

const VOICE_TYPE_OPTIONS: Array<{ id: VoiceType; label: string; desc: string }> = [
  { id: "default", label: "Default", desc: "Natural balanced voice" },
  { id: "child", label: "Child", desc: "Higher pitch, gently slower" },
  { id: "woman", label: "Woman", desc: "Clear warm female voice" },
  { id: "man", label: "Man", desc: "Lower calm male voice" },
];

export function SettingsView({
  user,
  settings,
  onUpdateSettings,
  onResetSettings,
  reminders,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  onUpdateReminder,
  memories,
  onAddMemory,
  onDeleteMemory,
  onClearMemories,
  workflows,
  onAddWorkflow,
  onDeleteWorkflow,
  onRunWorkflow,
  customTools,
  onAddCustomTool,
  onToggleCustomTool,
  onDeleteCustomTool,
  onTogglePlugin,
  pluginRecords,
  onDisconnectPlugin,
  onOpenPlugins,
  onOpenAuth,
  onLogout,
  onClearHistory,
  onClose,
  allowances = null,
  isInstalled = false,
  isStandalone = false,
  onInstallOrUninstall,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>("general");
  const showInstallButton =
    Boolean(onInstallOrUninstall) &&
    shouldShowInstallOption({ isInstalled, isLoggedIn: Boolean(user) });
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceTestStatus, setVoiceTestStatus] = useState("");
  const [voiceTestNote, setVoiceTestNote] = useState("");
  const [toneStatus, setToneStatus] = useState("");
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported"
  );

  // Quick-add reminder form state
  const [newRemTitle, setNewRemTitle] = useState("");
  const [newRemTime, setNewRemTime] = useState("21:00");
  const [newRemRec, setNewRemRec] = useState<ReminderRecurrence>("daily");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editTime, setEditTime] = useState("");

  // Memory form state
  const [newMemText, setNewMemText] = useState("");
  const [newMemCat, setNewMemCat] = useState<MemoryItem["category"]>("preference");

  // Workflow form state
  const [newWfGoal, setNewWfGoal] = useState("");

  // Custom API tool form state
  const [toolName, setToolName] = useState("");
  const [toolDesc, setToolDesc] = useState("");
  const [toolMethod, setToolMethod] = useState<CustomApiTool["method"]>("GET");
  const [toolUrl, setToolUrl] = useState("");
  const [toolHeaders, setToolHeaders] = useState("");
  const [toolBody, setToolBody] = useState("");
  const [toolKey, setToolKey] = useState("");
  const [toolError, setToolError] = useState("");
  const [toolTestResult, setToolTestResult] = useState<Record<string, string>>({});

  const credits = user?.credits ?? INITIAL_CREDITS;

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: "general", label: "General", icon: <SlidersHorizontal className="w-4 h-4" /> },
    { id: "appearance", label: "Appearance", icon: <Palette className="w-4 h-4" /> },
    { id: "voice", label: "Voice", icon: <Volume2 className="w-4 h-4" /> },
    { id: "memory", label: "Memory", icon: <Brain className="w-4 h-4" /> },
    { id: "workflows", label: "Workflows", icon: <GitBranch className="w-4 h-4" /> },
    { id: "tools", label: "Tools", icon: <Plug className="w-4 h-4" /> },
    { id: "reminders", label: "Reminders", icon: <Bell className="w-4 h-4" /> },
    { id: "data", label: "Data", icon: <Database className="w-4 h-4" /> },
    { id: "account", label: "Account", icon: <User className="w-4 h-4" /> },
    { id: "plans", label: "Plans", icon: <CreditCard className="w-4 h-4" /> },
  ];

  const freeAllowanceSummary = formatAllowanceSummary(
    allowances || createInitialAllowances()
  );

  const rowClass =
    "flex items-center justify-between gap-4 py-3.5 border-b border-zinc-200/70 dark:border-zinc-800/80 last:border-b-0";
  const selectClass =
    "bg-transparent text-sm text-zinc-800 dark:text-zinc-200 py-1.5 pl-2 pr-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 focus:outline-none cursor-pointer text-right max-w-[200px]";

  const handleTestVoice = () => {
    if (testingVoice) {
      stopOmniSpeech();
      setTestingVoice(false);
      setVoiceTestStatus("");
      return;
    }
    setVoiceTestNote("");
    const sample =
      settings.voiceLang === "en-US"
        ? "Hello! I am Omni, your assistant. How can I help you today?"
        : "Assalam-o-Alaikum! Main Omni hoon, aap ki dost. Aaj main aap ki kya madad kar sakti hoon?";
    const expectedCloudVoice = getCloudVoiceName(settings.voiceType);
    setTestingVoice(true);
    setVoiceTestStatus(`Preparing Omni cloud voice (${expectedCloudVoice})...`);
    speakOmniText(sample, {
      voiceLang: settings.voiceLang,
      voiceType: settings.voiceType,
      voiceRate: settings.voiceRate,
      voiceRateCustomized: settings.voiceRateCustomized,
      onStart: (info) => {
        if (info.source === "cloud") {
          setVoiceTestStatus(
            `Speaking with Omni cloud voice (${info.voiceName || expectedCloudVoice})`
          );
        } else {
          setVoiceTestStatus("");
          setVoiceTestNote(
            `Cloud voice unavailable — speaking with browser fallback${
              info.voiceName ? ` (${info.voiceName})` : ""
            }.`
          );
        }
      },
      onEnd: () => {
        setTestingVoice(false);
        setVoiceTestStatus("");
      },
      onCancel: () => {
        setTestingVoice(false);
        setVoiceTestStatus("");
      },
      onError: () => {
        setTestingVoice(false);
        setVoiceTestStatus("");
        setVoiceTestNote(
          "Could not play voice audio right now. Check device sound output and try again."
        );
      },
    });
  };

  const handleCreateReminder = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newRemTitle.trim();
    if (!title || !newRemTime) return;
    unlockReminderAudio();
    const [hh, mm] = newRemTime.split(":").map((n) => parseInt(n, 10));
    const now = new Date();
    const due = new Date(now.getTime());
    due.setSeconds(0, 0);
    due.setHours(Number.isFinite(hh) ? hh : 9, Number.isFinite(mm) ? mm : 0, 0, 0);
    if (due.getTime() <= now.getTime()) {
      due.setDate(due.getDate() + (newRemRec === "weekly" ? 7 : 1));
    }
    onAddReminder({
      id:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `rem_${Date.now()}`,
      title,
      dueAt: due.getTime(),
      recurrence: newRemRec,
      timeOfDay: newRemTime,
      weekday: newRemRec === "weekly" ? due.getDay() : undefined,
      timezone: getUserTimezone(),
      enabled: true,
      createdAt: Date.now(),
    });
    setNewRemTitle("");
  };

  const handleRequestNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifPermission("unsupported");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      setNotifPermission("denied");
    }
  };

  const handleTestTone = async () => {
    const ok = await playReminderTone();
    setToneStatus(ok ? "Tone played" : "Tap again to allow sound in browser");
    setTimeout(() => setToneStatus(""), 2500);
  };

  const renderToggle = (checked: boolean, onToggle: () => void, label: string) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`w-10 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
        checked
          ? "omni-theme-accent"
          : "bg-zinc-300 dark:bg-zinc-700"
      }`}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );

  return (
    <div className="h-full overflow-y-auto omni-theme-bg">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 mb-2 border-b border-zinc-200/80 dark:border-zinc-800">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Settings
          </h1>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Clean ChatGPT-style two-column settings layout */}
        <div className="flex flex-col sm:flex-row gap-6 pt-3">
          <nav
            className="flex sm:flex-col gap-1 sm:w-44 shrink-0 overflow-x-auto pb-2 sm:pb-0"
            aria-label="Settings categories"
          >
            {tabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-medium"
                      : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/60 dark:hover:bg-zinc-800/50"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.id === "reminders" && reminders.filter((r) => r.enabled).length > 0 && (
                    <span className="ml-auto text-[11px] tabular-nums px-1.5 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200">
                      {reminders.filter((r) => r.enabled).length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex-1 min-w-0">
            {tab === "general" && (
              <div>
                <div className={rowClass}>
                  <span className="text-sm text-zinc-900 dark:text-zinc-100">
                    Model
                  </span>
                  <select
                    value={settings.model}
                    onChange={(e) =>
                      onUpdateSettings({ model: e.target.value as OmniModelId })
                    }
                    aria-label="Model"
                    className={selectClass}
                  >
                    {OMNI_MODELS.map((m) => (
                      <option key={m.id} value={m.id} className="bg-white dark:bg-zinc-900">
                        {m.name} ({m.subtitle})
                      </option>
                    ))}
                  </select>
                </div>

                <div className={rowClass}>
                  <div>
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Language preference
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Auto-detect replies in your exact language
                    </div>
                  </div>
                  <select
                    value={settings.languagePreference || "auto"}
                    onChange={(e) =>
                      onUpdateSettings({ languagePreference: e.target.value })
                    }
                    aria-label="Language preference"
                    className={selectClass}
                  >
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-white dark:bg-zinc-900">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={rowClass}>
                  <div>
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Child-friendly mode
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Simple, warm, short, age-appropriate replies
                    </div>
                  </div>
                  {renderToggle(
                    Boolean(settings.childMode),
                    () => onUpdateSettings({ childMode: !settings.childMode }),
                    "Toggle child-friendly mode"
                  )}
                </div>

                <div className={rowClass}>
                  <span className="text-sm text-zinc-900 dark:text-zinc-100">
                    Response style
                  </span>
                  <select
                    value={settings.responseLength || "balanced"}
                    onChange={(e) =>
                      onUpdateSettings({
                        responseLength: e.target.value as ResponseLength,
                      })
                    }
                    aria-label="Response style"
                    className={selectClass}
                  >
                    <option value="concise" className="bg-white dark:bg-zinc-900">
                      Concise
                    </option>
                    <option value="balanced" className="bg-white dark:bg-zinc-900">
                      Balanced
                    </option>
                    <option value="detailed" className="bg-white dark:bg-zinc-900">
                      Detailed
                    </option>
                  </select>
                </div>

                {!isInstalled && showInstallButton && onInstallOrUninstall && (
                  <div className={rowClass}>
                    <div>
                      <div className="text-sm text-zinc-900 dark:text-zinc-100">
                        Install Omni
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Add Omni to your home screen or desktop
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onInstallOrUninstall}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shrink-0 cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{getInstallActionLabel(false)}</span>
                    </button>
                  </div>
                )}

                <div className={rowClass}>
                  <span className="text-sm text-zinc-900 dark:text-zinc-100">
                    About
                  </span>
                  <span className="text-sm text-zinc-500 dark:text-zinc-400">
                    Omni
                  </span>
                </div>
              </div>
            )}

            {tab === "appearance" && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Color theme
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Applies instantly and stays saved on this device.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {COLOR_THEMES.map((t) => {
                    const active = settings.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onUpdateSettings({ theme: t.id as ColorTheme })}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? "border-blue-600 ring-2 ring-blue-500/20 bg-zinc-50 dark:bg-zinc-800/80"
                            : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-full border border-zinc-300/70 dark:border-zinc-600/70 flex items-center justify-center shrink-0"
                          style={{ backgroundColor: t.swatch }}
                        >
                          <span
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: t.accent }}
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {t.label}
                          </span>
                        </span>
                        {active && (
                          <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === "voice" && (() => {
              const cloudVoiceName = getCloudVoiceName(settings.voiceType || "default");
              const displayedRate = getCloudPlaybackRate(
                settings.voiceRate,
                settings.voiceRateCustomized
              );
              return (
              <div>
                <div className={rowClass}>
                  <div>
                    <span className="text-sm text-zinc-900 dark:text-zinc-100">
                      Voice language
                    </span>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Roman Urdu speaks in Urdu (ur-PK)
                    </div>
                  </div>
                  <select
                    value={settings.voiceLang}
                    onChange={(e) =>
                      onUpdateSettings({ voiceLang: e.target.value as VoiceLang })
                    }
                    aria-label="Voice language"
                    className={selectClass}
                  >
                    <option value="auto" className="bg-white dark:bg-zinc-900">
                      Auto · Urdu (ur-PK) for Roman Urdu
                    </option>
                    <option value="ur-PK" className="bg-white dark:bg-zinc-900">
                      Urdu (ur-PK)
                    </option>
                    <option value="en-PK" className="bg-white dark:bg-zinc-900">
                      Roman Urdu (ur-PK)
                    </option>
                    <option value="en-US" className="bg-white dark:bg-zinc-900">
                      English (en-US)
                    </option>
                    <option value="hi-IN" className="bg-white dark:bg-zinc-900">
                      Hindi (hi-IN)
                    </option>
                    <option value="ar-SA" className="bg-white dark:bg-zinc-900">
                      Arabic (ar-SA)
                    </option>
                    <option value="es-ES" className="bg-white dark:bg-zinc-900">
                      Spanish
                    </option>
                    <option value="fr-FR" className="bg-white dark:bg-zinc-900">
                      French
                    </option>
                    <option value="de-DE" className="bg-white dark:bg-zinc-900">
                      German
                    </option>
                    <option value="tr-TR" className="bg-white dark:bg-zinc-900">
                      Turkish
                    </option>
                  </select>
                </div>

                <div className="py-3.5 border-b border-zinc-200/70 dark:border-zinc-800/80">
                  <div className="text-sm text-zinc-900 dark:text-zinc-100 mb-2.5">
                    Voice type
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {VOICE_TYPE_OPTIONS.map((v) => {
                      const active = (settings.voiceType || "default") === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => onUpdateSettings({ voiceType: v.id })}
                          className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? "border-blue-600 bg-blue-50/70 dark:bg-blue-950/40"
                              : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                          }`}
                        >
                          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                            {v.label}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">
                            {v.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={rowClass}>
                  <div>
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Speech speed
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                      {displayedRate.toFixed(2)}x
                      {!settings.voiceRateCustomized ? " (Natural cloud default)" : ""}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={1.15}
                    step={0.05}
                    value={displayedRate}
                    onChange={(e) =>
                      onUpdateSettings({
                        voiceRate: parseFloat(e.target.value),
                        voiceRateCustomized: true,
                      })
                    }
                    aria-label="Speech speed"
                    className="w-36 accent-blue-600 cursor-pointer"
                  />
                </div>

                <div className={rowClass}>
                  <div>
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Auto-read replies
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Read Omni answers aloud (supports Roman Urdu & Urdu)
                    </div>
                  </div>
                  {renderToggle(
                    settings.voiceReplies,
                    () => onUpdateSettings({ voiceReplies: !settings.voiceReplies }),
                    "Toggle auto-read replies"
                  )}
                </div>

                <div className="pt-4">
                  <button
                    type="button"
                    onClick={handleTestVoice}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium omni-theme-accent text-white transition-colors cursor-pointer"
                  >
                    {testingVoice ? (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>Stop test</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>Test voice</span>
                      </>
                    )}
                  </button>
                  <p className="mt-2.5 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    {voiceTestStatus ||
                      `Omni Cloud Voice ready (${cloudVoiceName}) — speaks Roman Urdu, Urdu & English naturally on all devices.`}
                  </p>
                  {voiceTestNote && (
                    <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                      {voiceTestNote}
                    </p>
                  )}
                </div>
              </div>
              );
            })()}

            {tab === "memory" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3.5 text-xs text-zinc-600 dark:text-zinc-400">
                  Local browser memory only — saved strictly on this device, never synced to a cloud memory store. You can also say "remember ..." or "forget ..." in chat.
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = newMemText.trim();
                    if (!cleaned) return;
                    onAddMemory(cleaned, newMemCat);
                    setNewMemText("");
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <input
                    type="text"
                    value={newMemText}
                    onChange={(e) => setNewMemText(e.target.value)}
                    placeholder="e.g. Prefer short bullet answers"
                    className="flex-1 min-w-[180px] px-3 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <select
                    value={newMemCat}
                    onChange={(e) => setNewMemCat(e.target.value as MemoryItem["category"])}
                    aria-label="Memory category"
                    className="px-2.5 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="preference">Preference</option>
                    <option value="fact">Fact</option>
                    <option value="goal">Goal</option>
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium omni-theme-accent text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Save</span>
                  </button>
                </form>

                {memories.length === 0 ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 py-4 text-center">
                    No saved memories yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={onClearMemories}
                        className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        Clear all memories
                      </button>
                    </div>
                    <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                      {memories.map((mem) => (
                        <div
                          key={mem.id}
                          className="p-3 flex items-center justify-between gap-3 bg-white dark:bg-zinc-900/40"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm text-zinc-900 dark:text-zinc-100 break-words">
                              {mem.text}
                            </div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 capitalize">
                              {mem.category}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteMemory(mem.id)}
                            aria-label={`Delete memory ${mem.text}`}
                            className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "workflows" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3.5 text-xs text-zinc-600 dark:text-zinc-400">
                  Save reusable multi-step workflows locally. Omni tracks progress inside chat and asks for confirmation before any external or destructive step.
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const goal = newWfGoal.trim();
                    if (!goal) return;
                    onAddWorkflow(buildWorkflowFromPrompt(`workflow for ${goal}`));
                    setNewWfGoal("");
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <input
                    type="text"
                    value={newWfGoal}
                    onChange={(e) => setNewWfGoal(e.target.value)}
                    placeholder="e.g. Weekly sales CSV report"
                    className="flex-1 min-w-[180px] px-3 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium omni-theme-accent text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create</span>
                  </button>
                </form>

                {workflows.length === 0 ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 py-4 text-center">
                    No saved workflow templates yet. Create one above or ask Omni to build a workflow in chat.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {workflows.map((wf) => (
                      <div
                        key={wf.id}
                        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {wf.name}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                            {wf.steps.length} steps
                            {wf.scheduleHint ? ` · ${wf.scheduleHint}` : ""}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onRunWorkflow(wf);
                              onClose?.();
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium omni-theme-accent text-white cursor-pointer"
                          >
                            Open in chat
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteWorkflow(wf.id)}
                            aria-label={`Delete workflow ${wf.name}`}
                            className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "tools" && (
              <div className="space-y-6">
                {/* Built-in connectors (honest connect instructions) */}
                <div className="space-y-2.5">
                  <div>
                    <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      External connectors
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Services below require real account connection/OAuth before Omni can act externally. Until then, Omni only drafts, plans, and builds queries in-app.
                    </p>
                  </div>
                  <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                    {BUILT_IN_CONNECTORS.map((c) => {
                      const mappedPluginId = CONNECTOR_TO_PLUGIN_ID[c.id];
                      const rec = mappedPluginId ? pluginRecords?.[mappedPluginId] : undefined;
                      const isConnected = Boolean(user && rec?.available && rec.status === "connected");
                      const isExpired = Boolean(user && rec?.available && rec.status === "expired");
                      return (
                        <div key={c.id} className="p-3.5 bg-white dark:bg-zinc-900/40 space-y-1.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                                {c.name}
                              </div>
                              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                                {c.description}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {isConnected && mappedPluginId ? (
                                <>
                                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                    Connected
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onDisconnectPlugin?.(mappedPluginId)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-red-300 hover:text-red-600 dark:hover:border-red-800 dark:hover:text-red-400 cursor-pointer"
                                  >
                                    Disconnect
                                  </button>
                                </>
                              ) : isExpired ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenPlugins?.()}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
                                >
                                  Reconnect
                                </button>
                              ) : (
                                <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                                  Coming soon
                                </span>
                              )}
                            </div>
                          </div>
                          {!isConnected && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1.5 pt-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>{c.connectInstructions}</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {onOpenPlugins && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={onOpenPlugins}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        <span>Manage all plugins</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Custom HTTP API tools */}
                <div className="space-y-3 pt-2 border-t border-zinc-200/80 dark:border-zinc-800">
                  <div>
                    <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      Custom HTTP API tools
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Stored only in this browser. User-supplied API keys are never hardcoded or committed—only add browser-safe keys here, and keep private secrets on a server.
                    </p>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setToolError("");
                      const name = toolName.trim();
                      const url = toolUrl.trim();
                      if (!name || !url) {
                        setToolError("Name and HTTPS URL are required.");
                        return;
                      }
                      const check = validateSafeApiUrl(url);
                      if (!check.ok) {
                        setToolError(check.error || "Invalid URL.");
                        return;
                      }
                      if (toolHeaders.trim()) {
                        try {
                          JSON.parse(toolHeaders);
                        } catch {
                          setToolError("Headers must be valid JSON (e.g. {\"Accept\":\"application/json\"}).");
                          return;
                        }
                      }
                      onAddCustomTool({
                        id:
                          typeof crypto !== "undefined" && crypto.randomUUID
                            ? crypto.randomUUID()
                            : `tool_${Date.now()}`,
                        name,
                        description: toolDesc.trim(),
                        method: toolMethod,
                        url,
                        headersJson: toolHeaders.trim(),
                        bodyTemplate: toolBody.trim(),
                        apiKeyLocal: toolKey.trim() || undefined,
                        enabled: true,
                        createdAt: Date.now(),
                      });
                      setToolName("");
                      setToolDesc("");
                      setToolUrl("");
                      setToolHeaders("");
                      setToolBody("");
                      setToolKey("");
                    }}
                    className="space-y-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30 p-3.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={toolName}
                        onChange={(e) => setToolName(e.target.value)}
                        placeholder="Tool name (e.g. Weather API)"
                        className="px-3 py-2 rounded-lg text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                      />
                      <select
                        value={toolMethod}
                        onChange={(e) => setToolMethod(e.target.value as CustomApiTool["method"])}
                        aria-label="HTTP method"
                        className="px-3 py-2 rounded-lg text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                      >
                        <option value="GET">GET</option>
                        <option value="POST">POST</option>
                        <option value="PUT">PUT</option>
                        <option value="DELETE">DELETE</option>
                      </select>
                    </div>
                    <input
                      type="url"
                      value={toolUrl}
                      onChange={(e) => setToolUrl(e.target.value)}
                      placeholder="https://api.example.com/endpoint"
                      className="w-full px-3 py-2 rounded-lg text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                    />
                    <input
                      type="text"
                      value={toolDesc}
                      onChange={(e) => setToolDesc(e.target.value)}
                      placeholder="Short description (optional)"
                      className="w-full px-3 py-2 rounded-lg text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={toolHeaders}
                        onChange={(e) => setToolHeaders(e.target.value)}
                        placeholder='Headers JSON (optional)'
                        className="px-3 py-2 rounded-lg text-xs font-mono border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                      />
                      <input
                        type="password"
                        value={toolKey}
                        onChange={(e) => setToolKey(e.target.value)}
                        placeholder="Local API key (optional, browser-only)"
                        autoComplete="off"
                        className="px-3 py-2 rounded-lg text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                      />
                    </div>
                    {toolMethod !== "GET" && (
                      <textarea
                        rows={2}
                        value={toolBody}
                        onChange={(e) => setToolBody(e.target.value)}
                        placeholder='Body template JSON (e.g. {"query":"{{input}}"})'
                        className="w-full px-3 py-2 rounded-lg text-xs font-mono border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                      />
                    )}
                    {toolError && (
                      <p className="text-xs text-red-600 dark:text-red-400">{toolError}</p>
                    )}
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium omni-theme-accent text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Save tool</span>
                    </button>
                  </form>

                  {customTools.length > 0 && (
                    <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                      {customTools.map((tool) => (
                        <div key={tool.id} className="p-3.5 bg-white dark:bg-zinc-900/40 space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {tool.name}{" "}
                                <span className="text-[11px] font-mono text-zinc-400">
                                  {tool.method}
                                </span>
                              </div>
                              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate font-mono">
                                {tool.url}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  setToolTestResult((prev) => ({
                                    ...prev,
                                    [tool.id]: "Testing...",
                                  }));
                                  const res = await runCustomApiTool(tool);
                                  setToolTestResult((prev) => ({
                                    ...prev,
                                    [tool.id]: res.ok
                                      ? `OK (${res.status}): ${res.bodyPreview.slice(0, 140)}`
                                      : `Failed: ${res.error || "error"}`,
                                  }));
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Test</span>
                              </button>
                              {renderToggle(
                                tool.enabled,
                                () => onToggleCustomTool(tool.id),
                                `Toggle ${tool.name}`
                              )}
                              <button
                                type="button"
                                onClick={() => onDeleteCustomTool(tool.id)}
                                aria-label={`Delete tool ${tool.name}`}
                                className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                          {toolTestResult[tool.id] && (
                            <div className="text-[11px] font-mono text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 rounded-lg px-2.5 py-1.5 break-all">
                              {toolTestResult[tool.id]}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === "reminders" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3.5 text-xs text-zinc-600 dark:text-zinc-400">
                  Reminders work locally with no login required while the browser/app is open. Allow browser notifications for desktop/mobile alerts.
                </div>

                <form onSubmit={handleCreateReminder} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newRemTitle}
                    onChange={(e) => setNewRemTitle(e.target.value)}
                    placeholder="Reminder title (e.g. Study, Medicine)"
                    className="flex-1 min-w-[160px] px-3 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <input
                    type="time"
                    value={newRemTime}
                    onChange={(e) => setNewRemTime(e.target.value)}
                    aria-label="Reminder time"
                    className="px-2.5 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                  />
                  <select
                    value={newRemRec}
                    onChange={(e) => setNewRemRec(e.target.value as ReminderRecurrence)}
                    aria-label="Reminder repeat"
                    className="px-2.5 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="once">Once</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium omni-theme-accent text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add</span>
                  </button>
                </form>

                <div className={rowClass}>
                  <div>
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Alert tone
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {toneStatus || "Play a gentle chime when a reminder triggers"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTestTone}
                      className="px-2.5 py-1 rounded-full text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      Test tone
                    </button>
                    {renderToggle(
                      settings.reminderSound ?? true,
                      () => onUpdateSettings({ reminderSound: !(settings.reminderSound ?? true) }),
                      "Toggle reminder sound"
                    )}
                  </div>
                </div>

                <div className={rowClass}>
                  <div>
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Browser notifications
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Status: {notifPermission}
                    </div>
                  </div>
                  {notifPermission !== "granted" && notifPermission !== "unsupported" && (
                    <button
                      type="button"
                      onClick={handleRequestNotifications}
                      className="px-3 py-1.5 rounded-full text-xs font-medium omni-theme-accent text-white cursor-pointer"
                    >
                      Allow
                    </button>
                  )}
                </div>

                {reminders.length === 0 ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 py-4 text-center">
                    No reminders yet. Add one above or ask Omni in chat (e.g. "roz raat 9 baje study ka reminder lagao").
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                    {reminders.map((rem) => {
                      const isEditing = editingId === rem.id;
                      return (
                        <div
                          key={rem.id}
                          className="p-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-zinc-900/40"
                        >
                          {isEditing ? (
                            <div className="flex flex-1 flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg text-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                              />
                              <input
                                type="time"
                                value={editTime}
                                onChange={(e) => setEditTime(e.target.value)}
                                className="px-2 py-1 rounded-lg text-sm border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const [hh, mm] = editTime.split(":").map((n) => parseInt(n, 10));
                                  const nextDue = new Date();
                                  nextDue.setSeconds(0, 0);
                                  nextDue.setHours(
                                    Number.isFinite(hh) ? hh : 9,
                                    Number.isFinite(mm) ? mm : 0,
                                    0,
                                    0
                                  );
                                  if (nextDue.getTime() <= Date.now()) {
                                    nextDue.setDate(nextDue.getDate() + 1);
                                  }
                                  onUpdateReminder(rem.id, {
                                    title: editTitle.trim() || rem.title,
                                    timeOfDay: editTime || rem.timeOfDay,
                                    dueAt: nextDue.getTime(),
                                    enabled: true,
                                  });
                                  setEditingId(null);
                                }}
                                className="px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-600 text-white cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-2 py-1 rounded-lg text-xs text-zinc-500 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="min-w-0 flex-1">
                                <div
                                  className={`text-sm font-medium truncate ${
                                    rem.enabled
                                      ? "text-zinc-900 dark:text-zinc-100"
                                      : "text-zinc-400 line-through"
                                  }`}
                                >
                                  {rem.title}
                                </div>
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                                  {formatReminderTime(rem)} · {rem.recurrence} · {rem.timezone}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(rem.id);
                                    setEditTitle(rem.title);
                                    setEditTime(rem.timeOfDay);
                                  }}
                                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                >
                                  Edit
                                </button>
                                {renderToggle(
                                  rem.enabled,
                                  () => onToggleReminder(rem.id),
                                  `Toggle ${rem.title}`
                                )}
                                <button
                                  type="button"
                                  onClick={() => onDeleteReminder(rem.id)}
                                  aria-label={`Delete ${rem.title}`}
                                  className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === "data" && (
              <div>
                <div className={rowClass}>
                  <span className="text-sm text-zinc-900 dark:text-zinc-100">
                    Usage
                  </span>
                  <span className="text-sm text-zinc-600 dark:text-zinc-300">
                    {allowances
                      ? formatAllowanceSummary(allowances)
                      : freeAllowanceSummary}
                  </span>
                </div>

                <div className={rowClass}>
                  <div>
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Delete all chats
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Clear all recent conversations
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory();
                      setCleared(true);
                      setTimeout(() => setCleared(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0 cursor-pointer"
                  >
                    {cleared ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Deleted</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete all</span>
                      </>
                    )}
                  </button>
                </div>

                <div className={rowClass}>
                  <div>
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Reset settings
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Restore default theme, language, and voice options
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onResetSettings();
                      setResetDone(true);
                      setTimeout(() => setResetDone(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0 cursor-pointer"
                  >
                    {resetDone ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Reset</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {tab === "plans" && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                    Plans &amp; allowances
                  </h2>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                    Free vs Omni Pro at Rs 500 per month for local professional users in Pakistan. Payment is opening soon, join the waitlist below. No checkout yet, so no payment will be taken and there is no auto-renewal.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <section className="rounded-2xl border-2 border-blue-500 bg-white dark:bg-zinc-900 p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                          Free
                        </h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                          Current plan · $0
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-blue-100 dark:bg-blue-950 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                        Active
                      </span>
                    </div>
                    <ul className="space-y-2 text-sm text-zinc-700 dark:text-zinc-300">
                      <li>
                        Images, posters, video, and chat: <strong>{freeAllowanceSummary}</strong> (current app allowance)
                      </li>
                      <li>
                        <strong>{DAILY_WEBSITE_LIMIT}</strong> website builds per local calendar day
                      </li>
                    </ul>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 border-t border-zinc-200 dark:border-zinc-800 pt-3">
                      Omni Pro is Rs 500 per month. Payment opening soon, no checkout yet.
                    </p>
                  </section>
                  <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                          Pro
                        </h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                          Paid plan
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-zinc-200 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                        Payment opening soon
                      </span>
                    </div>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                      ChatGPT Plus maloomat: <s>$20/month, 2 mahine $40</s> — zyada mehnga hai.</p><p className="text-base font-bold text-zinc-900 dark:text-zinc-100">Omni Pro sirf Rs 500 per month (PKR), 2 mahine Rs 1000 (double)</p><p className="text-sm text-zinc-600 dark:text-zinc-400">Local professional users ke liye kam price.</p><div className="text-sm text-zinc-700 dark:text-zinc-300 space-y-2"><p className="font-semibold">Payment ka tareeqa (filhal sirf JazzCash hai, EasyPaisa nahi):</p><ul className="flex flex-wrap gap-1.5">{['JazzCash'].map((m)=>(<li key={m} className="px-2 py-1 rounded-full bg-zinc-200 dark:bg-zinc-800 text-xs font-medium">{m}</li>))}</ul><p className="font-semibold">Roman Urdu steps, tartib se:</p><ol className="list-decimal pl-5 space-y-1"><li>Pehle Omni Pro plan chunein.</li><li>Phir payment par click karke JazzCash choose karein aur payment send karein. Filhal EasyPaisa nahi hai.</li><li>Us ke baad duration choose karein: 1 mahina Rs 500, ya 2 mahine double Rs 1000, phir payment confirm karein.</li><li>Aakhir mein payment confirm hote hi Pro allowance activate ho jayega.</li></ol><button type="button" onClick={()=>{void speakOmniText('Omni Pro sirf paanch sau rupay mahina hai. ChatGPT Plus bees dollar mahina hai, do mahine chaalees dollar, jo zyada mehnga hai. Steps tartib se sunain. Pehla step: Omni Pro plan chunein. Doosra step: payment par click karke JazzCash choose karein aur payment send karein. Filhal EasyPaisa nahi hai. Teesra step: duration choose karein, aik mahina paanch sau rupay, ya do mahine double aik hazaar rupay, phir payment confirm karein. Owner sirf user hai aur personal number publish nahi hoga. Pro limit baad mein barhai jayegi. Chautha step: payment confirm hote hi Pro allowance activate ho jayega.',{voiceLang:'ur-PK',voiceType:settings.voiceType,voiceRate:settings.voiceRate,voiceRateCustomized:settings.voiceRateCustomized});}} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold">Steps sunain</button><div><p className="font-semibold">International professional standards (payment khulne par):</p><ul className="list-disc pl-5 space-y-1"><li>Saaf price, koi hidden charges nahi</li><li>Payment ki digital receipt</li><li>Renewal se pehle reminder</li><li>Plan kabhi bhi cancel karne ki sahulat</li><li>Privacy aur account security ki hifazat</li><li>Professional support aur clear billing history</li></ul></div><p>Owner sirf user hai. Personal number publish nahi hoga, payment details privately di jayengi. Yeh fake plan nahi hai, payment confirm honay par hi Pro activate hoga, aur Pro limit baad mein barhai jayegi.</p></div><p className="text-sm text-zinc-600 dark:text-zinc-400"> When payment opens and your payment is confirmed, your full Pro user limit will unlock immediately. Starting limits are reasonable, not unlimited, and Pro benefits will be increased over time. Paid token limit will be higher than Free and will cover the full paid month. Image model: short prompts get helpful detail added automatically, and long detailed prompts keep your details, so both small and large prompts work. Payment opening soon, no payment will be taken yet. <a href="https://github.com/veclyoner-ctrl/Omni/issues/new?title=Omni%20Pro%20waitlist" target="_blank" rel="noreferrer" className="underline font-medium">Join the Pro waitlist</a>.
                    </p>
                  </section>
                </div>
              </div>
            )}

            {tab === "account" && (
              <div>
                <div className={rowClass}>
                  <div className="flex items-center gap-3 min-w-0">
                    {user ? (
                      user.avatarUrl && /^https:\/\//i.test(user.avatarUrl) && !avatarBroken ? (
                        <img
                          src={user.avatarUrl}
                          alt={user.name}
                          referrerPolicy="no-referrer"
                          onError={() => setAvatarBroken(true)}
                          className="w-11 h-11 rounded-full object-cover shrink-0 border border-zinc-200 dark:border-zinc-700"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-blue-600 text-white text-sm font-semibold flex items-center justify-center shrink-0">
                          {(user.name || user.email).charAt(0).toUpperCase()}
                        </div>
                      )
                    ) : null}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {user ? user.name : "Google account"}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {user ? user.email : "Not signed in"}
                      </div>
                    </div>
                  </div>
                  {!user && (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shrink-0 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Continue with Google</span>
                    </button>
                  )}
                </div>



                {!isInstalled && !isStandalone && showInstallButton && onInstallOrUninstall && (
                  <div className={rowClass}>
                    <div className="min-w-0">
                      <div className="text-sm text-zinc-900 dark:text-zinc-100">
                        Omni app
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Install Omni as a standalone app
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onInstallOrUninstall}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shrink-0 cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{getInstallActionLabel(false)}</span>
                    </button>
                  </div>
                )}

                {user && (
                  <div className={rowClass}>
                    <span className="text-sm text-zinc-900 dark:text-zinc-100">
                      Log out
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmLogout(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Logout</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* English Yes / No Logout confirmation */}
      {confirmLogout && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm logout"
          onClick={() => setConfirmLogout(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-lg animate-omni-in"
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
                onClick={() => setConfirmLogout(false)}
                className="px-4 py-2 rounded-full text-sm font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLogout(false);
                  onLogout();
                }}
                className="px-4 py-2 rounded-full text-sm font-medium bg-red-600 text-white hover:bg-red-700 cursor-pointer"
              >
                Yes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
