import React, { useState } from "react";
import { Search, Check, ArrowUpRight, ExternalLink, Sparkles } from "lucide-react";
import { PLUGIN_CATALOG, PluginIcon } from "./OmniLogo";
import { getOmniBrainStats } from "../utils/omniBrain";
import { PLUGIN_LOGIN_OPENED_TEXT, getPluginConnectUrl } from "../utils/plugins";

interface PluginsViewProps {
  /** Only truly verified OAuth-connected plugin IDs. Never populated by clicking Connect alone. */
  verifiedPlugins?: string[];
  onDisconnectPlugin?: (id: string) => void;
  onOpenBrainTools?: () => void;
}

export function PluginsView({
  verifiedPlugins = [],
  onDisconnectPlugin,
  onOpenBrainTools,
}: PluginsViewProps) {
  const brainStats = getOmniBrainStats();
  const [query, setQuery] = useState("");
  const [loginOpenedMap, setLoginOpenedMap] = useState<Record<string, boolean>>({});

  const filtered = PLUGIN_CATALOG.filter(
    (p) =>
      p.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      p.category.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Plugins
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
              {verifiedPlugins.length} of {PLUGIN_CATALOG.length} connected
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search plugins..."
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
        </div>

        <div className="mb-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 px-3.5 py-2.5 text-xs text-zinc-600 dark:text-zinc-400">
          These buttons open official provider pages only; they do not yet grant Omni access to those accounts. A real connection needs a provider OAuth app, callback route, requested scopes, and secure token storage. Omni never marks a provider <strong>Connected</strong> just because a login page opened.
        </div>

        {onOpenBrainTools && (
          <div className="mb-6 rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Omni Brain — {brainStats.totalTools} Built-In Tools
                </div>
                <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Search {brainStats.categoryCount} categories covering writing, coding, research, images, Video Studio, audio, and calculators.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenBrainTools}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shrink-0 cursor-pointer"
            >
              <span>Browse {brainStats.totalTools} tools</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((plugin) => {
            const isVerifiedConnected = verifiedPlugins.includes(plugin.id);
            const connectUrl = getPluginConnectUrl(plugin.id) || plugin.connectUrl;
            const loginOpened = Boolean(loginOpenedMap[plugin.id]);
            return (
              <div
                key={plugin.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${plugin.bgClass}`}
                  >
                    <PluginIcon id={plugin.id} className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {plugin.name}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                      {plugin.description}
                    </div>
                  </div>
                </div>

                {!isVerifiedConnected && loginOpened && (
                  <p className="text-[11px] leading-snug text-amber-700 dark:text-amber-400 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-900/50 rounded-lg px-2.5 py-1.5">
                    {PLUGIN_LOGIN_OPENED_TEXT}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <span className="text-xs text-zinc-400 dark:text-zinc-500 truncate">
                    {plugin.category}
                  </span>

                  {isVerifiedConnected ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <Check className="w-3.5 h-3.5" />
                        <span>Connected</span>
                      </span>
                      {onDisconnectPlugin && (
                        <button
                          type="button"
                          onClick={() => onDisconnectPlugin(plugin.id)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          Disconnect
                        </button>
                      )}
                    </div>
                  ) : (
                    <a
                      href={connectUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        // Never mark Connected just because Connect was clicked or a tab opened.
                        setLoginOpenedMap((prev) => ({ ...prev, [plugin.id]: true }));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors shrink-0"
                    >
                      <span>Open official login</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
