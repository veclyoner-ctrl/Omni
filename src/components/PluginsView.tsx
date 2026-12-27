import React, { useMemo, useState } from "react";
import {
  Search,
  Check,
  ArrowUpRight,
  ExternalLink,
  X,
  Clock,
  SkipForward,
  RefreshCw,
  MessageSquare,
} from "lucide-react";
import { PLUGIN_CATALOG, PluginIcon } from "./OmniLogo";
import { getOmniBrainStats } from "../utils/omniBrain";
import {
  PLUGIN_CATEGORIES,
  buildConnectAllQueue,
  getPluginById,
  getPluginConnectUrl,
  getPluginOpenUrl,
  type PluginCategory,
} from "../utils/plugins";

type FilterOption = "All" | "Connected" | PluginCategory;

interface PluginsViewProps {
  /** User-confirmed connected plugin IDs (persisted locally). */
  connectedPlugins?: string[];
  /** Backwards-compatible alias for connectedPlugins. */
  verifiedPlugins?: string[];
  /** Plugins where official Connect link was opened, awaiting confirmation. */
  pendingPlugins?: string[];
  /** Subset of connected plugins selected as active chat context. */
  selectedForChat?: string[];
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
  pendingPlugins = [],
  selectedForChat = [],
  onStartConnect,
  onConfirmConnect,
  onCancelPending,
  onDisconnectPlugin,
  onToggleChatPlugin,
  onOpenChat,
  onOpenBrainTools,
}: PluginsViewProps) {
  const brainStats = getOmniBrainStats();
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterOption>("All");
  const [localPending, setLocalPending] = useState<string[]>([]);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);

  const effectiveConnected = connectedPlugins ?? verifiedPlugins;
  const connectedSet = useMemo(() => new Set(effectiveConnected), [effectiveConnected]);
  const pendingSet = useMemo(
    () => new Set([...pendingPlugins, ...localPending].filter((id) => !connectedSet.has(id))),
    [pendingPlugins, localPending, connectedSet]
  );
  const selectedSet = useMemo(
    () => new Set(selectedForChat.filter((id) => connectedSet.has(id))),
    [selectedForChat, connectedSet]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of PLUGIN_CATALOG) {
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    }
    return counts;
  }, []);

  const unconnectedIds = useMemo(
    () => buildConnectAllQueue(effectiveConnected),
    [effectiveConnected]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLUGIN_CATALOG.filter((p) => {
      if (activeFilter === "Connected" && !connectedSet.has(p.id)) return false;
      if (activeFilter !== "All" && activeFilter !== "Connected" && p.category !== activeFilter) {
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
  }, [query, activeFilter, connectedSet]);

  const handleOpenConnect = (pluginId: string) => {
    // Honesty rule: never mark Connected just because Connect was clicked.
    if (onStartConnect) {
      onStartConnect(pluginId);
    } else {
      setLocalPending((prev) => (prev.includes(pluginId) ? prev : [...prev, pluginId]));
    }
  };

  const handleConfirm = (pluginId: string) => {
    setLocalPending((prev) => prev.filter((id) => id !== pluginId));
    onConfirmConnect?.(pluginId);
  };

  const handleCancel = (pluginId: string) => {
    setLocalPending((prev) => prev.filter((id) => id !== pluginId));
    onCancelPending?.(pluginId);
  };

  const startConnectAllQueue = () => {
    const nextQueue = buildConnectAllQueue(effectiveConnected);
    if (nextQueue.length === 0) return;
    setQueueIds(nextQueue);
    setQueueIndex(0);
  };

  const closeQueue = () => {
    setQueueIds([]);
    setQueueIndex(0);
  };

  const advanceQueue = () => {
    if (queueIndex + 1 >= queueIds.length) {
      closeQueue();
    } else {
      setQueueIndex((i) => i + 1);
    }
  };

  const currentQueuePlugin = queueIds.length > 0 ? getPluginById(queueIds[queueIndex]) : undefined;
  const connectedObjects = useMemo(
    () => effectiveConnected.map((id) => getPluginById(id)).filter((p): p is NonNullable<typeof p> => Boolean(p)),
    [effectiveConnected]
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Plugins
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
              {effectiveConnected.length} of {PLUGIN_CATALOG.length} connected
              <span aria-hidden="true"> · </span>
              Official links, user-confirmed status
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search plugins..."
                aria-label="Search plugins"
                className="w-full min-h-[44px] pl-9 pr-9 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {unconnectedIds.length > 0 && (
              <button
                type="button"
                onClick={startConnectAllQueue}
                className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer"
              >
                Connect all ({unconnectedIds.length})
              </button>
            )}
          </div>
        </div>

        {/* Honest connection note */}
        <p className="mb-5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 border-b border-zinc-200/80 dark:border-zinc-800 pb-4">
          Each Connect button opens that service&apos;s official connect or account settings page in a new tab. After finishing there, tap <strong>I connected it</strong> to mark it connected and use it as chat context. Nothing is marked connected automatically, and no passwords or fake tokens are stored here.
        </p>

        {/* Connect-all one-by-one stepper (avoids browser popup blockers) */}
        {currentQueuePlugin && (
          <div
            role="region"
            aria-label="Connect all plugins queue"
            className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/30 p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-blue-700 dark:text-blue-300 tabular-nums">
                  Connect queue · {queueIndex + 1} of {queueIds.length}
                </div>
                <div className="text-base font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5 flex items-center gap-2.5">
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${currentQueuePlugin.bgClass}`}
                  >
                    <PluginIcon id={currentQueuePlugin.id} className="w-4 h-4" />
                  </span>
                  <span className="truncate">{currentQueuePlugin.name}</span>
                  <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                    {currentQueuePlugin.category}
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5">
                  {currentQueuePlugin.description}
                </p>
              </div>
              <button
                type="button"
                onClick={closeQueue}
                aria-label="Close connect queue"
                className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-zinc-500 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={getPluginConnectUrl(currentQueuePlugin.id) || currentQueuePlugin.connectUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => handleOpenConnect(currentQueuePlugin.id)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
              >
                <span>Open connect page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              {pendingSet.has(currentQueuePlugin.id) && (
                <button
                  type="button"
                  onClick={() => {
                    handleConfirm(currentQueuePlugin.id);
                    advanceQueue();
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>I connected it</span>
                </button>
              )}

              <button
                type="button"
                onClick={advanceQueue}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>{queueIndex + 1 >= queueIds.length ? "Finish" : "Skip / Next"}</span>
              </button>
            </div>
          </div>
        )}

        {/* Active chat context selector for connected plugins */}
        {connectedObjects.length > 0 && (
          <div className="mb-5 pb-4 border-b border-zinc-200/80 dark:border-zinc-800">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                Use in chat ({selectedSet.size} of {connectedObjects.length} selected)
              </div>
              {onOpenChat && (
                <button
                  type="button"
                  onClick={onOpenChat}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Open chat</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {connectedObjects.map((p) => {
                const active = selectedSet.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onToggleChatPlugin?.(p.id)}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Interactive category filter controls */}
        <div
          role="tablist"
          aria-label="Filter plugins by category"
          className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-5 -mx-1 px-1"
        >
          {(["All", "Connected", ...PLUGIN_CATEGORIES] as FilterOption[]).map((cat) => {
            const count =
              cat === "All"
                ? PLUGIN_CATALOG.length
                : cat === "Connected"
                ? effectiveConnected.length
                : categoryCounts.get(cat) || 0;
            if (cat !== "All" && cat !== "Connected" && count === 0) return null;
            const active = activeFilter === cat;
            return (
              <button
                key={cat}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveFilter(cat)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 tabular-nums transition-colors cursor-pointer ${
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

        {/* Built-in Omni Brain quick entry */}
        {onOpenBrainTools && activeFilter === "All" && !query.trim() && (
          <div className="mb-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Omni Brain — {brainStats.totalTools} built-in tools
              </div>
              <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                {brainStats.categoryCount} categories ready right inside chat without external setup.
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenBrainTools}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Browse tools</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Empty state */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-6 py-12 text-center">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {activeFilter === "Connected" && !query.trim()
                ? "No connected plugins yet"
                : "No plugins match your filter"}
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
              {activeFilter === "Connected" && !query.trim()
                ? "Tap Connect on any service, finish signing in there, then confirm with I connected it."
                : "Try a different keyword or clear the active category filter."}
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveFilter("All");
              }}
              className="mt-4 min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              Show all plugins
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filtered.map((plugin) => {
              const isConnected = connectedSet.has(plugin.id);
              const isPending = !isConnected && pendingSet.has(plugin.id);
              const isSelectedForChat = isConnected && selectedSet.has(plugin.id);
              const connectUrl = getPluginConnectUrl(plugin.id) || plugin.connectUrl;
              const openUrl = getPluginOpenUrl(plugin.id) || plugin.openUrl;

              return (
                <div
                  key={plugin.id}
                  className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-col justify-between gap-3.5"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${plugin.bgClass}`}
                    >
                      <PluginIcon id={plugin.id} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {plugin.name}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{plugin.category}</span>
                        <span aria-hidden="true">·</span>
                        {isConnected ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <Check className="w-3 h-3" />
                            <span>Connected</span>
                          </span>
                        ) : isPending ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                            <Clock className="w-3 h-3" />
                            <span>Connecting…</span>
                          </span>
                        ) : (
                          <span>Not connected</span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5 leading-snug">
                        {plugin.description}
                      </p>
                    </div>
                  </div>

                  {/* Action row */}
                  <div className="pt-2.5 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center gap-2">
                    {isConnected ? (
                      <>
                        {onToggleChatPlugin && (
                          <button
                            type="button"
                            aria-pressed={isSelectedForChat}
                            onClick={() => onToggleChatPlugin(plugin.id)}
                            className={`min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                              isSelectedForChat
                                ? "bg-blue-600 text-white hover:bg-blue-700"
                                : "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                            }`}
                          >
                            {isSelectedForChat && <Check className="w-3.5 h-3.5" />}
                            <span>{isSelectedForChat ? "In chat" : "Use in chat"}</span>
                          </button>
                        )}
                        <a
                          href={connectUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Reconnect</span>
                        </a>
                        <a
                          href={openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${plugin.name}`}
                          className="min-h-[40px] inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
                        >
                          <span>Open</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        {onDisconnectPlugin && (
                          <button
                            type="button"
                            onClick={() => onDisconnectPlugin(plugin.id)}
                            className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap cursor-pointer"
                          >
                            Disconnect
                          </button>
                        )}
                      </>
                    ) : isPending ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleConfirm(plugin.id)}
                          className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>I connected it</span>
                        </button>
                        <a
                          href={connectUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleOpenConnect(plugin.id)}
                          className="min-h-[44px] inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
                        >
                          <span>Re-open</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCancel(plugin.id)}
                          className="min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <a
                          href={connectUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleOpenConnect(plugin.id)}
                          className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                        >
                          <span>Connect</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${plugin.name}`}
                          className="min-h-[44px] inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
