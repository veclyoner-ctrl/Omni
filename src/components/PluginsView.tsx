import React, { useState } from "react";
import { Search, Check } from "lucide-react";
import { PLUGIN_CATALOG, PluginIcon } from "./OmniLogo";

interface PluginsViewProps {
  enabledPlugins: string[];
  onTogglePlugin: (id: string) => void;
}

export function PluginsView({ enabledPlugins, onTogglePlugin }: PluginsViewProps) {
  const [query, setQuery] = useState("");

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
              {enabledPlugins.length} of {PLUGIN_CATALOG.length} enabled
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((plugin) => {
            const enabled = enabledPlugins.includes(plugin.id);
            return (
              <div
                key={plugin.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-col justify-between gap-4"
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

                <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <span className="text-xs text-zinc-400 dark:text-zinc-500">
                    {plugin.category}
                  </span>
                  <button
                    type="button"
                    onClick={() => onTogglePlugin(plugin.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      enabled
                        ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                        : "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                    }`}
                  >
                    {enabled && <Check className="w-3.5 h-3.5" />}
                    <span>{enabled ? "Connected" : "Connect"}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
