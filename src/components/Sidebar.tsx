import React, { useEffect, useState } from "react";
import {
  SquarePen,
  Image as ImageIcon,
  FolderOpen,
  Blocks,
  LayoutGrid,
  Plus,
  Trash2,
  X,
  PanelLeftClose,
  Settings,
  LogIn,
  Download,
} from "lucide-react";
import type { AppView, ChatThread, ProjectItem, UserAllowances, UserProfile } from "../types";
import { shouldShowInstallOption } from "../utils/pwaInstall";
import { deduplicateChats } from "../utils/libraryStore";
import {
  CANONICAL_ACCOUNT_SIGN_IN_LABEL,
  CANONICAL_PRIMARY_NAV_ITEMS,
} from "../utils/navigation";
import { OmniLogo } from "./OmniLogo";

interface SidebarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onNewChat: () => void;
  chats: ChatThread[];
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onDeleteChat: (chatId: string) => void;
  projects: ProjectItem[];
  onCreateProject: (name: string) => void;
  onDeleteProject: (id: string) => void;
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  user: UserProfile | null;
  allowances?: UserAllowances | null;
  isInstalled?: boolean;
  onInstallOrUninstall?: () => void;
  onOpenAuth: () => void;
  onOpenSettings: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar({
  activeView,
  onNavigate,
  onNewChat,
  chats,
  activeChatId,
  onSelectChat,
  onDeleteChat,
  projects,
  onCreateProject,
  onDeleteProject,
  activeProjectId,
  onSelectProject,
  user,
  isInstalled = false,
  onInstallOrUninstall,
  onOpenAuth,
  onOpenSettings,
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  const [addingProject, setAddingProject] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [avatarBroken, setAvatarBroken] = useState(false);
  const showInstallOption =
    Boolean(onInstallOrUninstall) &&
    shouldShowInstallOption({ isInstalled, isLoggedIn: Boolean(user) });

  useEffect(() => {
    setAvatarBroken(false);
  }, [user?.avatarUrl]);

  const safeAvatarUrl =
    user?.avatarUrl && /^https:\/\//i.test(user.avatarUrl) && !avatarBroken
      ? user.avatarUrl
      : null;

  const handleProjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim()) return;
    onCreateProject(projectName.trim());
    setProjectName("");
    setAddingProject(false);
  };

  const navIconMap: Partial<Record<AppView, React.ReactNode>> = {
    images: <ImageIcon className="w-[18px] h-[18px]" />,
    library: <FolderOpen className="w-[18px] h-[18px]" />,
    plugins: <Blocks className="w-[18px] h-[18px]" />,
    tools: <LayoutGrid className="w-[18px] h-[18px]" />,
  };
  const navItems: Array<{ id: AppView; label: string; icon: React.ReactNode }> =
    CANONICAL_PRIMARY_NAV_ITEMS.map((item) => ({
      id: item.id,
      label: item.label,
      icon: navIconMap[item.id] ?? null,
    }));

  const uniqueChats = React.useMemo(() => { const allChats = deduplicateChats(chats); const seen = new Set<string>(allChats.filter((c) => c.id === activeChatId).map((c) => (c.title || "").trim().toLowerCase()).filter(Boolean)); return allChats.filter((c) => { const k = (c.title || "").trim().toLowerCase(); if (!k || c.id === activeChatId) return true; if (seen.has(k)) return false; seen.add(k); return true; }); }, [chats, activeChatId]);
  const visibleChatsAll = activeProjectId
    ? uniqueChats.filter((c) => c.projectId === activeProjectId)
    : uniqueChats; const visibleChats = (() => { const top = visibleChatsAll.slice(0, 20); const active = visibleChatsAll.find((c) => c.id === activeChatId); return active && !top.some((c) => c.id === active.id) ? [active, ...top] : top; })();

  const content = (
    <div className="flex flex-col h-full omni-theme-sidebar border-r border-zinc-200/50 dark:border-zinc-800/60 select-none">
      {/* Top Brand: Omni */}
      <div className="flex items-center justify-between px-4 h-14 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectProject(null);
            onNewChat();
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-zinc-900 dark:text-zinc-100 cursor-pointer"
        >
          <OmniLogo className="w-7 h-7 shrink-0" />
          <span className="text-[17px] font-semibold tracking-tight">Omni</span>
        </button>

        {/* Close on mobile / collapse on desktop */}
        <button
          type="button"
          onClick={() => {
            if (mobileOpen) onCloseMobile();
            else onToggleCollapse();
          }}
          aria-label="Close sidebar"
          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          {mobileOpen ? (
            <X className="w-5 h-5" />
          ) : (
            <PanelLeftClose className="w-[18px] h-[18px]" />
          )}
        </button>
      </div>

      {/* Scrollable middle */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-5">
        {/* Primary Actions */}
        <nav className="space-y-0.5 pt-1" aria-label="Primary navigation">
          <button
            type="button"
            onClick={() => {
              onSelectProject(null);
              onNewChat();
              onCloseMobile();
            }}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[14px] font-medium cursor-pointer ${
              activeView === "chat" && !activeChatId
                ? "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/30 dark:hover:bg-zinc-800/30"
            }`}
          >
            <SquarePen className="w-[18px] h-[18px] shrink-0" />
            <span className="truncate">New chat</span>
          </button>

          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id} aria-current={active ? "page" : undefined}
                type="button"
                onClick={() => {
                  onNavigate(item.id); (document.activeElement as HTMLElement | null)?.blur();
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[14px] font-medium cursor-pointer ${
                  active
                    ? "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                    : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/30 dark:hover:bg-zinc-800/30"
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Projects */}
        <div>
          <div className="flex items-center justify-between px-3 mb-1.5">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Projects
            </span>
            <button
              type="button"
              onClick={() => setAddingProject((v) => !v)}
              aria-label="Create project"
              className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {addingProject && (
            <form onSubmit={handleProjectSubmit} className="px-2 mb-2">
              <input
                type="text"
                autoFocus
                placeholder="Project name"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                onBlur={() => {
                  if (!projectName.trim()) setAddingProject(false);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-sm bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </form>
          )}

          {projects.length > 0 && (
            <div className="space-y-0.5">
              {projects.map((p) => {
                const selected = activeProjectId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`group flex items-center justify-between px-3 py-1.5 rounded-lg text-sm transition-colors ${
                      selected
                        ? "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-medium"
                        : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/30 dark:hover:bg-zinc-800/30"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProject(selected ? null : p.id)}
                      className="flex-1 text-left truncate cursor-pointer"
                    >
                      {p.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(p.id)}
                      aria-label={`Delete project ${p.name}`}
                      className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-red-500 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recents */}
        {visibleChats.length > 0 && (
          <div>
            <div className="flex items-center justify-between px-3 mb-1.5">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {activeProjectId ? "Project chats" : "Recents"}
              </span>
              {activeProjectId && (
                <button
                  type="button"
                  onClick={() => onSelectProject(null)}
                  className="text-xs text-blue-600 dark:text-blue-400 cursor-pointer"
                >
                  All
                </button>
              )}
            </div>

            <div className="space-y-0.5">
              {visibleChats.map((c) => {
                const selected = activeView === "chat" && activeChatId === c.id;
                return (
                  <div
                    key={c.id}
                    className={`group flex items-center justify-between px-3 py-1.5 rounded-lg text-[13.5px] transition-colors ${
                      selected
                        ? "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-medium"
                        : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/30 dark:hover:bg-zinc-800/30"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChat(c.id);
                        onCloseMobile();
                      }}
                      className="flex-1 text-left truncate cursor-pointer"
                    >
                      {c.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteChat(c.id)}
                      aria-label={`Delete chat ${c.title}`}
                      className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-red-500 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Install + Profile/Settings (no Logout in sidebar; tapping profile opens Settings directly) */}
      <div className="p-2.5 border-t border-zinc-200/80 dark:border-zinc-800/80 shrink-0 space-y-1">
        {showInstallOption && onInstallOrUninstall && (
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onInstallOrUninstall();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-blue-600 dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40 hover:bg-blue-100/80 dark:hover:bg-blue-950/70 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Install Omni</span>
          </button>
        )}

        {user ? (
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            aria-label="Open Settings"
            aria-current={activeView === "settings" ? "page" : undefined} className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left cursor-pointer ${activeView === "settings" ? "bg-zinc-200/70 dark:bg-zinc-800" : "hover:bg-zinc-200/30 dark:hover:bg-zinc-800/30"}`}
          >
            {safeAvatarUrl ? (
              <img
                src={safeAvatarUrl}
                alt={user.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarBroken(true)}
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-zinc-200 dark:border-zinc-700"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {(user.name || user.email).charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                {user.name}
              </div>
              <div className="text-[11.5px] text-zinc-500 dark:text-zinc-400 truncate">
                {user.email}
              </div>
            </div>
            <Settings className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        ) : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onOpenAuth();
                onCloseMobile();
              }}
              className="flex-1 flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-zinc-500" />
              <span>{CANONICAL_ACCOUNT_SIGN_IN_LABEL}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                onCloseMobile();
              }}
              aria-label="Open settings"
              className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        className={`hidden md:block shrink-0 h-full transition-all duration-200 overflow-hidden ${
          collapsed ? "w-0" : "w-[260px]"
        }`}
      >
        <div className="w-[260px] h-full">{content}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative w-[280px] max-w-[82vw] h-full z-10 shadow-2xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
