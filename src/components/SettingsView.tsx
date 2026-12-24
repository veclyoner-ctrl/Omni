import React, { useState } from "react";
import {
  SlidersHorizontal,
  Volume2,
  Database,
  User,
  LogOut,
  LogIn,
  Trash2,
  Check,
  X,
} from "lucide-react";
import type { AppSettings, OmniModelId, UserProfile, VoiceLang } from "../types";
import { INITIAL_CREDITS, OMNI_MODELS } from "../types";

interface SettingsViewProps {
  user: UserProfile | null;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onClearHistory: () => void;
  onClose?: () => void;
}

type SettingsTab = "general" | "speech" | "data" | "account";

export function SettingsView({
  user,
  settings,
  onUpdateSettings,
  onOpenAuth,
  onLogout,
  onClearHistory,
  onClose,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>("general");
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [cleared, setCleared] = useState(false);

  const credits = user?.credits ?? INITIAL_CREDITS;

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: "general", label: "General", icon: <SlidersHorizontal className="w-4 h-4" /> },
    { id: "speech", label: "Speech", icon: <Volume2 className="w-4 h-4" /> },
    { id: "data", label: "Data controls", icon: <Database className="w-4 h-4" /> },
    { id: "account", label: "Account", icon: <User className="w-4 h-4" /> },
  ];

  const rowClass =
    "flex items-center justify-between gap-4 py-3.5 border-b border-zinc-200/70 dark:border-zinc-800/80 last:border-b-0";
  const selectClass =
    "bg-transparent text-sm text-zinc-800 dark:text-zinc-200 py-1.5 pl-2 pr-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 focus:outline-none cursor-pointer text-right";

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-[#212121]">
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
          {/* Left category list */}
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
                </button>
              );
            })}
          </nav>

          {/* Right clean rows */}
          <div className="flex-1 min-w-0">
            {tab === "general" && (
              <div>
                <div className={rowClass}>
                  <span className="text-sm text-zinc-900 dark:text-zinc-100">
                    Theme
                  </span>
                  <select
                    value={settings.theme}
                    onChange={(e) =>
                      onUpdateSettings({ theme: e.target.value as "light" | "dark" })
                    }
                    aria-label="Theme"
                    className={selectClass}
                  >
                    <option value="light" className="bg-white dark:bg-zinc-900">
                      Light
                    </option>
                    <option value="dark" className="bg-white dark:bg-zinc-900">
                      Dark
                    </option>
                  </select>
                </div>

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
                      <option
                        key={m.id}
                        value={m.id}
                        className="bg-white dark:bg-zinc-900"
                      >
                        {m.name} ({m.subtitle})
                      </option>
                    ))}
                  </select>
                </div>

                <div className={rowClass}>
                  <span className="text-sm text-zinc-900 dark:text-zinc-100">
                    Language
                  </span>
                  <span className="text-sm text-zinc-500 dark:text-zinc-400">
                    Auto-detect (English / Urdu / Roman Urdu)
                  </span>
                </div>

                <div className={rowClass}>
                  <span className="text-sm text-zinc-900 dark:text-zinc-100">
                    About
                  </span>
                  <span className="text-sm text-zinc-500 dark:text-zinc-400">
                    Omni · Made by Mubshir
                  </span>
                </div>
              </div>
            )}

            {tab === "speech" && (
              <div>
                <div className={rowClass}>
                  <span className="text-sm text-zinc-900 dark:text-zinc-100">
                    Voice language
                  </span>
                  <select
                    value={settings.voiceLang}
                    onChange={(e) =>
                      onUpdateSettings({ voiceLang: e.target.value as VoiceLang })
                    }
                    aria-label="Voice language"
                    className={selectClass}
                  >
                    <option value="auto" className="bg-white dark:bg-zinc-900">
                      Auto-detect
                    </option>
                    <option value="en-US" className="bg-white dark:bg-zinc-900">
                      English
                    </option>
                    <option value="ur-PK" className="bg-white dark:bg-zinc-900">
                      Urdu
                    </option>
                    <option value="en-PK" className="bg-white dark:bg-zinc-900">
                      Roman Urdu
                    </option>
                  </select>
                </div>

                <div className={rowClass}>
                  <div>
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Voice replies
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Speak answers aloud automatically
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.voiceReplies}
                    onClick={() =>
                      onUpdateSettings({ voiceReplies: !settings.voiceReplies })
                    }
                    className={`w-10 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                      settings.voiceReplies
                        ? "bg-zinc-900 dark:bg-zinc-100"
                        : "bg-zinc-300 dark:bg-zinc-700"
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white dark:bg-zinc-900 shadow-xs transition-transform ${
                        settings.voiceReplies ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {tab === "data" && (
              <div>
                <div className={rowClass}>
                  <span className="text-sm text-zinc-900 dark:text-zinc-100">
                    Credits
                  </span>
                  <span className="text-sm tabular-nums text-zinc-600 dark:text-zinc-300">
                    {credits.toLocaleString()} free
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
              </div>
            )}

            {tab === "account" && (
              <div>
                <div className={rowClass}>
                  <div className="min-w-0">
                    <div className="text-sm text-zinc-900 dark:text-zinc-100">
                      Google account
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      {user ? user.email : "Not signed in"}
                    </div>
                  </div>
                  {!user && (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shrink-0 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Login</span>
                    </button>
                  )}
                </div>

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

        {/* Always-visible quick red Logout link on mobile below tabs when logged in */}
        {user && tab !== "account" && (
          <div className="mt-8 pt-4 border-t border-zinc-200/70 dark:border-zinc-800/80">
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className="inline-flex items-center gap-2 text-sm font-medium text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        )}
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
