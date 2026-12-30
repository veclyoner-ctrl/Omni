import React, { useMemo, useState } from "react";
import {
  Search,
  X,
  ArrowUpRight,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogIn,
  Clock,
  Sparkles,
} from "lucide-react";
import { PLUGIN_CATALOG, PluginIcon } from "./OmniLogo";
import { getOmniBrainStats } from "../utils/omniBrain";
import {
  PLUGIN_CATEGORIES,
  buildDefaultPluginRecords,
  filterPlugins,
  getBuiltInPluginCapability,
  getVerifiedConnectedPluginIds,
  isBuiltInPlugin,
  type PluginFilterTab,
  type PluginRuntimeRecord,
} from "../utils/plugins";

interface PluginsViewProps {
  /** Whether the user is currently signed in with Google. */
  isSignedIn?: boolean;
  /** Combined runtime status records (built-in local + server-verified OAuth). */
  pluginRecords?: Readonly<Record<string, PluginRuntimeRecord>>;
  /** Subset of active plugin IDs enabled as chat context. */
  selectedForChat?: string[];
  /** Loading/error state for the server /api/plugins/status fetch. */
  statusLoading?: boolean;
  statusError?: string | null;
  onRetryStatus?: () => void;
  /** Plugin ID currently initiating/completing connection or disconnect. */
  connectingPluginId?: string | null;
  disconnectingPluginId?: string | null;
  /** Per-plugin inline error messages (e.g. cancelled OAuth, network failure). */
  pluginErrors?: Readonly<Record<string, string>>;
  onClearPluginError?: (id: string) => void;
  /** Plugin ID the user intended to connect right before signing in. */
  pendingConnectPluginId?: string | null;
  onDismissPendingConnect?: () => void;
  /** Actions */
  onConnectPlugin?: (id: string) => void;
  onCancelConnect?: (id: string) => void;
  onDisconnectPlugin?: (id: string) => void;
  onToggleChatPlugin?: (id: string) => void;
  onRequestSignIn?: (reason?: string, pluginId?: string) => void;
  onOpenBrainTools?: () => void;
}

export function PluginsView({
  isSignedIn = false,
  pluginRecords,
  selectedForChat = [],
  statusLoading = false,
  statusError = null,
  onRetryStatus,
  connectingPluginId = null,
  disconnectingPluginId = null,
  pluginErrors = {},
  onClearPluginError,
  pendingConnectPluginId = null,
  onDismissPendingConnect,
  onConnectPlugin,
  onCancelConnect,
  onDisconnectPlugin,
  onToggleChatPlugin,
  onRequestSignIn,
  onOpenBrainTools,
}: PluginsViewProps) {
  const brainStats = getOmniBrainStats();
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<PluginFilterTab>("All");

  const records = useMemo(
    () => pluginRecords ?? buildDefaultPluginRecords(),
    [pluginRecords]
  );

  // Deduplicate catalogue once defensively so no duplicate cards can ever render.
  const uniqueCatalog = useMemo(() => {
    const seen = new Set<string>();
    return PLUGIN_CATALOG.filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
  }, []);

  const builtInCount = useMemo(
    () => uniqueCatalog.filter((p) => isBuiltInPlugin(p.id)).length,
    [uniqueCatalog]
  );

  const connectedIds = useMemo(
    () => getVerifiedConnectedPluginIds(records, isSignedIn),
    [records, isSignedIn]
  );
  const connectedSet = useMemo(() => new Set(connectedIds), [connectedIds]);
  const selectedSet = useMemo(
    () => new Set(selectedForChat.filter((id) => connectedSet.has(id))),
    [selectedForChat, connectedSet]
  );

  const expiredIds = useMemo(() => {
    if (!isSignedIn) return [];
    return uniqueCatalog
      .filter(
        (p) =>
          !isBuiltInPlugin(p.id) &&
          records[p.id]?.available &&
          records[p.id]?.status === "expired"
      )
      .map((p) => p.id);
  }, [isSignedIn, uniqueCatalog, records]);

  const topConnectedPlugins = useMemo(() => {
    const activeIds = new Set([...connectedIds, ...expiredIds]);
    return uniqueCatalog.filter((p) => activeIds.has(p.id));
  }, [connectedIds, expiredIds, uniqueCatalog]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of uniqueCatalog) {
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    }
    return counts;
  }, [uniqueCatalog]);

  const filteredPlugins = useMemo(() => {
    const raw = filterPlugins(uniqueCatalog, {
      query,
      category: activeTab,
      connectedIds: connectedSet,
    });
    // Sort working built-in plugins before coming-soon OAuth integrations
    return [...raw].sort((a, b) => {
      const aBuiltIn = isBuiltInPlugin(a.id) ? 0 : 1;
      const bBuiltIn = isBuiltInPlugin(b.id) ? 0 : 1;
      if (aBuiltIn !== bBuiltIn) return aBuiltIn - bBuiltIn;
      const aConn = connectedSet.has(a.id) ? 0 : 1;
      const bConn = connectedSet.has(b.id) ? 0 : 1;
      return aConn - bConn;
    });
  }, [uniqueCatalog, query, activeTab, connectedSet]);

  const builtInFiltered = useMemo(
    () => filteredPlugins.filter((p) => isBuiltInPlugin(p.id) && !(activeTab === "All" && !query.trim() && topConnectedPlugins.some((t) => t.id === p.id))),
    [filteredPlugins]
  );
  const externalFiltered = useMemo(
    () => filteredPlugins.filter((p) => !isBuiltInPlugin(p.id) && !(activeTab === "All" && !query.trim() && topConnectedPlugins.some((t) => t.id === p.id))),
    [filteredPlugins]
  );

  const pendingPlugin = useMemo(
    () =>
      pendingConnectPluginId
        ? uniqueCatalog.find((p) => p.id === pendingConnectPluginId) ?? null
        : null,
    [pendingConnectPluginId, uniqueCatalog]
  );

  const hasFilters = query.trim().length > 0 || activeTab !== "All";
  const isDefaultAllBrowse = activeTab === "All" && !query.trim();
  const clearFilters = () => {
    setQuery("");
    setActiveTab("All");
  };

  const renderCard = (plugin: (typeof uniqueCatalog)[number], sectionKey: string) => {
    const builtIn = isBuiltInPlugin(plugin.id);
    const cap = builtIn ? getBuiltInPluginCapability(plugin.id) : undefined;
    const rec = records[plugin.id] ?? {
      id: plugin.id,
      kind: builtIn ? ("builtin" as const) : ("oauth" as const),
      available: builtIn,
      status: builtIn ? ("disconnected" as const) : ("coming-soon" as const),
    };
    const isConnected = builtIn
      ? rec.status === "connected"
      : isSignedIn && rec.available && rec.status === "connected";
    const isExpired = !builtIn && isSignedIn && rec.available && rec.status === "expired";
    const isAvailable = builtIn ? true : rec.available;
    const isConnecting = connectingPluginId === plugin.id;
    const isDisconnecting = disconnectingPluginId === plugin.id;
    const isSelectedForChat = isConnected && selectedSet.has(plugin.id);
    const errorMsg = pluginErrors[plugin.id] || (isExpired ? rec.error : undefined);
    const isHighlighted = pendingConnectPluginId === plugin.id;

    return (
      <article
        key={`${sectionKey}-${plugin.id}`}
        data-plugin-id={plugin.id}
        data-plugin-kind={builtIn ? "builtin" : "oauth"}
        className={`flex flex-col rounded-2xl border p-4 transition-colors bg-white dark:bg-zinc-900/50 ${
          isHighlighted
            ? "border-blue-500/70 ring-1 ring-blue-500/30"
            : isConnected
            ? "border-emerald-500/40 dark:border-emerald-500/35"
            : builtIn
            ? "border-zinc-200 dark:border-zinc-700/80 hover:border-emerald-400/60 dark:hover:border-emerald-500/40"
            : "border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center shrink-0">
            <PluginIcon id={plugin.id} className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {plugin.name}
              </h3>
              {isConnected ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{builtIn ? "Enabled" : "Connected"}</span>
                </span>
              ) : isExpired ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Expired</span>
                </span>
              ) : builtIn ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 shrink-0">
                  <Sparkles className="w-3 h-3" />
                  <span>Built-in</span>
                </span>
              ) : !isAvailable ? (
                <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 shrink-0">
                  Coming soon
                </span>
              ) : null}
            </div>
            <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 mt-0.5">
              {builtIn && cap ? `${plugin.category} · ${cap.label}` : plugin.category}
            </p>
          </div>
        </div>

        <p className="mt-2.5 text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
          {builtIn && cap ? cap.whatItDoes : plugin.description}
        </p>

        {isConnected && builtIn && (
          <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            {isSignedIn ? "Active in chat · Saved on this device" : "Active in chat · Local"}
          </p>
        )}

        {isConnected && !builtIn && rec.accountLabel && (
          <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            Account: {rec.accountLabel}
          </p>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-red-200/80 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 px-2.5 py-2 text-[11px] text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span className="flex-1 min-w-0">{errorMsg}</span>
            {onClearPluginError && pluginErrors[plugin.id] && (
              <button
                type="button"
                onClick={() => onClearPluginError(plugin.id)}
                aria-label={`Dismiss ${plugin.name} error`}
                className="text-red-500 hover:text-red-700 dark:hover:text-red-200 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        <div className="mt-3.5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2 mt-auto">
          {isConnected ? (
            <>
              <button
                type="button"
                aria-pressed={isSelectedForChat}
                onClick={() => onToggleChatPlugin?.(plugin.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  isSelectedForChat
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                {isSelectedForChat ? "In chat" : "Use in chat"}
              </button>
              <button
                type="button"
                disabled={isDisconnecting}
                onClick={() => onDisconnectPlugin?.(plugin.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-red-300 hover:text-red-600 dark:hover:border-red-800 dark:hover:text-red-400 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isDisconnecting ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>{builtIn ? "Disabling…" : "Disconnecting…"}</span>
                  </>
                ) : (
                  <span>{builtIn ? "Disable" : "Disconnect"}</span>
                )}
              </button>
            </>
          ) : isExpired ? (
            <>
              <button
                type="button"
                disabled={isConnecting}
                onClick={() => onConnectPlugin?.(plugin.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 text-white hover:bg-amber-700 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Reconnecting…</span>
                  </>
                ) : (
                  <span>Reconnect</span>
                )}
              </button>
              <button
                type="button"
                disabled={isDisconnecting}
                onClick={() => onDisconnectPlugin?.(plugin.id)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400 transition-colors cursor-pointer disabled:opacity-50"
              >
                Disconnect
              </button>
            </>
          ) : isConnecting ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Connecting…</span>
              </span>
              <button
                type="button"
                onClick={() => onCancelConnect?.(plugin.id)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancel
              </button>
            </>
          ) : builtIn ? (
            <button
              type="button"
              onClick={() => {
                if (pluginErrors[plugin.id]) onClearPluginError?.(plugin.id);
                onConnectPlugin?.(plugin.id);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              <span>Enable</span>
            </button>
          ) : isAvailable ? (
            <button
              type="button"
              onClick={() => {
                if (pluginErrors[plugin.id]) onClearPluginError?.(plugin.id);
                onConnectPlugin?.(plugin.id);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              <span>{pluginErrors[plugin.id] ? "Retry connect" : "Connect"}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled
              aria-disabled="true"
              title="External account OAuth isn't configured for this plugin yet."
              className="w-full inline-flex items-center justify-center px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200/80 dark:border-zinc-800 text-zinc-400 dark:text-zinc-500 bg-zinc-50/70 dark:bg-zinc-900/40 cursor-not-allowed"
            >
              Connect
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="h-full overflow-y-auto omni-theme-bg">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Plugins
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              <span className="tabular-nums font-medium text-zinc-700 dark:text-zinc-300">
                {connectedIds.length} connected
              </span>
              {" · "}
              <span className="tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                {builtInCount} works now
              </span>
              {" · "}
              <span className="tabular-nums">{uniqueCatalog.length} total</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onRetryStatus && (
              <button
                type="button"
                onClick={onRetryStatus}
                disabled={statusLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
            )}
            {onOpenBrainTools && (
              <button
                type="button"
                onClick={onOpenBrainTools}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
              >
                <span>{brainStats.totalTools} built-in tools</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </header>

        {/* Non-blocking guest banner (never blocks browsing or built-in plugins) */}
        {!isSignedIn && (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-900/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300">
              Enable built-in plugins (<span className="font-medium text-zinc-800 dark:text-zinc-100">Weather, News, Wikipedia, Translate, Google Maps</span>) right now — saved on this device. Sign in with Google when you&apos;re ready for account integrations.
            </p>
            <button
              type="button"
              onClick={() => onRequestSignIn?.("Sign in with Google to connect account plugins.")}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </button>
          </div>
        )}

        {/* Resume strip after returning from sign-in */}
        {isSignedIn && pendingPlugin && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-blue-900 dark:text-blue-200">
              You&apos;re signed in.{" "}
              {records[pendingPlugin.id]?.available
                ? `Finish enabling ${pendingPlugin.name} below.`
                : `${pendingPlugin.name} is coming soon — external OAuth isn't configured yet.`}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              {records[pendingPlugin.id]?.available &&
                records[pendingPlugin.id]?.status !== "connected" && (
                  <button
                    type="button"
                    onClick={() => onConnectPlugin?.(pendingPlugin.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer"
                  >
                    {isBuiltInPlugin(pendingPlugin.id) ? `Enable ${pendingPlugin.name}` : `Connect ${pendingPlugin.name}`}
                  </button>
                )}
              {onDismissPendingConnect && (
                <button
                  type="button"
                  onClick={onDismissPendingConnect}
                  aria-label="Dismiss notice"
                  className="p-1 text-blue-700/70 hover:text-blue-900 dark:text-blue-300/70 dark:hover:text-blue-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Status fetch error banner with retry */}
        {statusError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2 text-xs sm:text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusError}</span>
            </div>
            {onRetryStatus && (
              <button
                type="button"
                onClick={onRetryStatus}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-red-300 dark:border-red-800 text-red-700 dark:text-red-200 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer shrink-0"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Search + Category filter tabs */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search plugins by name, category, or capability..."
              aria-label="Search plugins"
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-300 dark:focus:ring-zinc-700"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Plugin categories"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "All"}
              onClick={() => setActiveTab("All")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === "All"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
              }`}
            >
              All <span className="opacity-70 tabular-nums ml-1">{uniqueCatalog.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "Connected"}
              onClick={() => setActiveTab("Connected")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === "Connected"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
              }`}
            >
              Connected <span className="opacity-70 tabular-nums ml-1">{connectedIds.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "Built-in"}
              onClick={() => setActiveTab("Built-in")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === "Built-in"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
              }`}
            >
              Works now <span className="opacity-70 tabular-nums ml-1">{builtInCount}</span>
            </button>
            {PLUGIN_CATEGORIES.map((category) => {
              const count = categoryCounts.get(category) || 0;
              if (count === 0) return null;
              const isActive = activeTab === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(category)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
                  }`}
                >
                  {category} <span className="opacity-70 tabular-nums ml-1">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 1. Connected section at the top whenever any plugin is connected/enabled */}
        {topConnectedPlugins.length > 0 && isDefaultAllBrowse && (
          <section aria-labelledby="connected-plugins-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2
                id="connected-plugins-heading"
                className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
              >
                Connected ({connectedIds.length})
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {topConnectedPlugins.map((plugin) => renderCard(plugin, "connected"))}
            </div>
          </section>
        )}

        {/* Default All browse: Works now first, then Coming soon account integrations */}
        {isDefaultAllBrowse ? (
          <div className="space-y-8 pb-8">
            <section aria-labelledby="works-now-plugins-heading" className="space-y-3">
              <div>
                <h2
                  id="works-now-plugins-heading"
                  className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  Works now <span className="ml-1.5 text-xs font-normal text-zinc-500 dark:text-zinc-400 tabular-nums">{builtInFiltered.length}</span>
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Built-in Omni tools ready to enable immediately for guests and signed-in users.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {builtInFiltered.map((plugin) => renderCard(plugin, "builtin"))}
              </div>
            </section>

            <section aria-labelledby="account-integrations-heading" className="space-y-3">
              <div>
                <h2
                  id="account-integrations-heading"
                  className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  Coming soon · Account integrations (not connected yet) <span className="ml-1.5 text-xs font-normal text-zinc-500 dark:text-zinc-400 tabular-nums">{externalFiltered.length}</span>
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Require external OAuth app credentials or Google account scopes not yet configured on the server.
                </p>
              </div>
              <details><summary className="cursor-pointer text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">Show {externalFiltered.length} coming-soon integrations</summary>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {externalFiltered.map((plugin) => renderCard(plugin, "oauth"))}
              </div>
              </details>
            </section>
          </div>
        ) : (
          <section aria-labelledby="all-plugins-heading" className="space-y-3 pb-8">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="all-plugins-heading"
                className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
              >
                {activeTab === "Connected"
                  ? "Connected plugins"
                  : activeTab === "Built-in"
                  ? "Works now"
                  : activeTab === "All"
                  ? "Search results"
                  : activeTab}
                <span className="ml-2 text-xs font-normal text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {filteredPlugins.length}
                </span>
              </h2>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>

            {filteredPlugins.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 px-6 py-12 text-center">
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  {activeTab === "Connected" && !query.trim()
                    ? "No connected plugins yet"
                    : "No matching plugins"}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                  {activeTab === "Connected" && !query.trim()
                    ? "Enable a built-in plugin (Weather, News, Wikipedia, Translate, or Google Maps) to manage it here and use it in chat right away."
                    : "Try a different keyword or reset your filters to browse all plugins."}
                </p>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors cursor-pointer"
                  >
                    Clear search &amp; filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredPlugins.map((plugin) => renderCard(plugin, "filtered"))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
