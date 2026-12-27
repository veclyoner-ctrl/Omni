import React, { useState } from "react";
import { Download, Trash2, Search, Copy, Check, LogIn, Globe, Eye } from "lucide-react";
import type { LibraryItem, UserProfile, WebsiteProject } from "../types";

interface LibraryViewProps {
  user: UserProfile | null;
  items: LibraryItem[];
  onDelete: (id: string) => void;
  onRequireAuth: (reason: string) => void;
  onOpenWebsite?: (site: WebsiteProject) => void;
}

export function LibraryView({
  user,
  items,
  onDelete,
  onRequireAuth,
  onOpenWebsite,
}: LibraryViewProps) {
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="h-full flex flex-col items-center justify-center px-6 text-center">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
          Library
        </h1>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400 max-w-sm">
          Sign in with Google to view and manage your saved images and items.
        </p>
        <button
          type="button"
          onClick={() => onRequireAuth("Sign in with Google to access your Library.")}
          className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>Continue with Google</span>
        </button>
      </div>
    );
  }

  const filtered = items.filter(
    (it) =>
      it.title.toLowerCase().includes(query.trim().toLowerCase()) ||
      (it.prompt || "").toLowerCase().includes(query.trim().toLowerCase())
  );

  const handleDownload = (item: LibraryItem) => {
    if (item.type === "website" && (item.website?.html || item.content)) {
      const html = item.website?.html || item.content || "";
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const slug = (item.website?.plan.siteName || item.title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      a.download = `${slug || "website"}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    if (!item.dataUrl) return;
    const a = document.createElement("a");
    a.href = item.dataUrl;
    a.download = `omni-${item.id.slice(0, 6)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCopy = async (item: LibraryItem) => {
    try {
      await navigator.clipboard.writeText(item.content || item.prompt || item.title);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Library
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
              {items.length} saved {items.length === 1 ? "item" : "items"}
            </p>
          </div>
          {items.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search library..."
                className="w-full pl-9 pr-3 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <div className="py-16 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Your library is empty
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Images are only saved when you tap Save to Library.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center">
            No items match "{query}".
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col"
              >
                {item.type === "image" && item.dataUrl && (
                  <img
                    src={item.dataUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-square object-cover bg-zinc-100 dark:bg-zinc-800"
                  />
                )}
                {item.type === "website" && item.website && (
                  <div
                    className="p-4 border-b border-zinc-100 dark:border-zinc-800"
                    style={{
                      backgroundColor: item.website.theme.canvas,
                      color: item.website.theme.ink,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
                      <span
                        className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider"
                        style={{ color: item.website.theme.accent }}
                      >
                        <Globe className="w-3 h-3" />
                        <span>{item.website.category}</span>
                      </span>
                      <span className="opacity-75">{item.website.theme.name}</span>
                    </div>
                    <p className="text-sm font-semibold line-clamp-1">
                      {item.website.plan.siteName}
                    </p>
                    <p className="text-xs opacity-80 line-clamp-2 mt-0.5">
                      {item.website.plan.tagline}
                    </p>
                  </div>
                )}
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 line-clamp-2">
                      {item.title}
                    </p>
                    <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1 tabular-nums">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    {item.type === "website" && item.website ? (
                      <div className="flex items-center gap-3">
                        {onOpenWebsite && (
                          <button
                            type="button"
                            onClick={() => onOpenWebsite(item.website!)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Open</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDownload(item)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>.html</span>
                        </button>
                      </div>
                    ) : item.dataUrl ? (
                      <button
                        type="button"
                        onClick={() => handleDownload(item)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleCopy(item)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === item.id ? "Copied" : "Copy"}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="p-1 text-zinc-400 hover:text-red-500 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
