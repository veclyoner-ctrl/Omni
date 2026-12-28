import React, { useMemo, useState } from "react";
import {
  Search,
  ArrowUpRight,
  ExternalLink,
  X,
} from "lucide-react";
import { PLUGIN_CATALOG, PluginIcon } from "./OmniLogo";
import { getOmniBrainStats } from "../utils/omniBrain";
import {
  PLUGIN_CATEGORIES,
  getPluginOpenUrl,
  type PluginCategory,
} from "../utils/plugins";

type FilterOption = "All" | "Enabled" | PluginCategory;

interface PluginsViewProps {
  /** Enabled/connected plugin IDs (persisted locally). */
  connectedPlugins?: string[];
  /** Backwards-compatible alias for connectedPlugins. */
  verifiedPlugins?: string[];
  /** Unused legacy prop kept for compatibility. */
  pendingPlugins?: string[];
  /** Active plugin IDs sent as chat/tool context. */
  selectedForChat?: string[];
  /** Toggle a plugin ON/OFF directly (affects chat & tools). */
  onTogglePlugin?: (id: string) => void;
  /** Backwards-compatible handlers. */
  onStartConnect?: (id: string) => void;
  onConfirmConnect?: (id: string) => void;
  onCancelPending?: (id: string) => void;
  onDisconnectPlugin?: (id: string) => void;
  onToggleChatPlugin?: (id: string) => void;
  onOpenChat?: () => void;
  onOpenBrainTools?: () => void;
}

export function PluginsView({
  connectedPlugins,
  verifiedPlugins = [],
  selectedForChat = [],
  onTogglePlugin,
  onConfirmConnect,
  onDisconnectPlugin,
  onToggleChatPlugin,
  onOpenBrainTools,
}: PluginsViewProps) {
  const brainStats = getOmniBrainStats();
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterOption>("All");

  const effectiveConnected = connectedPlugins ?? verifiedPlugins;
  const enabledSet = useMemo(() => {
    const connected = new Set(effectiveConnected);
    if (selectedForChat.length > 0) {
      return new Set(selectedForChat.filter((id) => connected.has(id)));
    }
    return connected;
  }, [effectiveConnected, selectedForChat]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of PLUGIN_CATALOG) {
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    }
    return counts;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLUGIN_CATALOG.filter((p) => {
      if (activeFilter === "Enabled" && !enabledSet.has(p.id)) return false;
      if (activeFilter !== "All" && activeFilter !== "Enabled" && p.category !== activeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [query, activeFilter, enabledSet]);

  const handleToggle = (pluginId: string) => {
    if (onTogglePlugin) {
      onTogglePlugin(pluginId);
      return;
    }
    if (enabledSet.has(pluginId)) {
      if (onDisconnectPlugin) onDisconnectPlugin(pluginId);
      else onToggleChatPlugin?.(pluginId);
    } else {
      if (onConfirmConnect) onConfirmConnect(pluginId);
      else onToggleChatPlugin?.(pluginId);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Plugins
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
              {enabledSet.size} of {PLUGIN_CATALOG.length} enabled for chat &amp; tools
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search plugins..."
              aria-label="Search plugins"
              className="w-full h-10 pl-9 pr-9 rounded-xl text-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Category filter tabs */}
        <div
          role="tablist"
          aria-label="Filter plugins by category"
          className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-4 -mx-1 px-1"
        >
          {(["All", "Enabled", ...PLUGIN_CATEGORIES] as FilterOption[]).map((cat) => {
            const count =
              cat === "All"
                ? PLUGIN_CATALOG.length
                : cat === "Enabled"
                ? enabledSet.size
                : categoryCounts.get(cat) || 0;
            if (cat !== "All" && cat !== "Enabled" && count === 0) return null;
            const active = activeFilter === cat;
            return (
              <button
                key={cat}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveFilter(cat)}
                className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 tabular-nums transition-colors cursor-pointer ${
                  active
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-zinc-700"
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>

        {/* Single-line Omni Brain quick row */}
        {onOpenBrainTools && activeFilter === "All" && !query.trim() && (
          <button
            type="button"
            onClick={onOpenBrainTools}
            className="w-full mb-4 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
                Omni Brain
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {brainStats.totalTools} built-in tools across {brainStats.categoryCount} categories ready in chat
              </span>
            </div>
            <ArrowUpRight className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        )}

        {/* Single-line plugin list */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-6 py-12 text-center">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {activeFilter === "Enabled" && !query.trim()
                ? "No plugins enabled yet"
                : "No plugins match your filter"}
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
              {activeFilter === "Enabled" && !query.trim()
                ? "Toggle any plugin on to tailor chat responses and tools automatically."
                : "Try a different keyword or clear the active category filter."}
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveFilter("All");
              }}
              className="mt-4 h-9 px-4 rounded-xl text-xs font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              Show all plugins
            </button>
          </div>
        ) : (
          <div
            role="list"
            aria-label="Plugins"
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-zinc-100 dark:divide-zinc-800/80 overflow-hidden"
          >
            {filtered.map((plugin) => {
              const isEnabled = enabledSet.has(plugin.id);
              const openUrl = getPluginOpenUrl(plugin.id) || plugin.openUrl;

              return (
                <div
                  key={plugin.id}
                  role="listitem"
                  className="flex items-center gap-3 px-3.5 sm:px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                >
                  {/* Icon */}
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${plugin.bgClass}`}
                  >
                    <PluginIcon id={plugin.id} className="w-4 h-4" />
                  </div>

                  {/* Name + single-line description */}
                  <div className="flex-1 min-w-0 flex items-center gap-2.5">
                    <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
                      {plugin.name}
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate hidden sm:inline">
                      {plugin.description}
                    </span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate sm:hidden">
                      {plugin.category}
                    </span>
                  </div>

                  {/* Subtle external link */}
                  <a
                    href={openUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${plugin.name}`}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  {/* Real enable/disable toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isEnabled}
                    aria-label={`${isEnabled ? "Disable" : "Enable"} ${plugin.name}`}
                    onClick={() => handleToggle(plugin.id)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                      isEnabled ? "bg-blue-600" : "bg-zinc-300 dark:bg-zinc-700"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        isEnabled ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
