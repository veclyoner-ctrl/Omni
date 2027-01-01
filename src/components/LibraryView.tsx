import React, { useEffect, useMemo, useState } from "react";
import {
  Download,
  Trash2,
  Search,
  Copy,
  Check,
  LogIn,
  Globe,
  Eye,
  MessageSquare,
  Image as ImageIcon,
  X,
  Pencil,
} from "lucide-react";
import type { ChatThread, LibraryItem, UserProfile, WebsiteProject } from "../types";
import { buildCombinedLibraryEntries } from "../utils/libraryStore";
import { formatLocalDateTime } from "../utils/formatTime";

type LibraryFilter = "all" | "chat" | "image" | "website";

interface LibraryViewProps {
  user: UserProfile | null;
  items: LibraryItem[];
  chats?: ChatThread[];
  onDelete: (id: string) => void;
  onDeleteChat?: (chatId: string) => void;
  onRequireAuth: (reason: string) => void;
  onOpenWebsite?: (site: WebsiteProject) => void;
  onOpenChat?: (chatId: string) => void;
  onRename?: (item: LibraryItem, title: string) => void;
}

export function LibraryView({
  user,
  items,
  chats = [],
  onDelete,
  onDeleteChat,
  onRequireAuth,
  onOpenWebsite,
  onOpenChat,
  onRename,
}: LibraryViewProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<LibraryItem | null>(null); useEffect(() => { if (!previewImage) return; const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPreviewImage(null); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [previewImage]);
  const [editingId, setEditingId] = useState<string | null>(null); const [visibleCount, setVisibleCount] = useState(24);
  const [editTitle, setEditTitle] = useState("");

  const combined = useMemo(
    () => buildCombinedLibraryEntries(items, chats),
    [items, chats]
  );

  const counts = useMemo(() => {
    let chat = 0;
    let image = 0;
    let website = 0;
    for (const it of combined) {
      if (it.type === "chat") chat += 1;
      else if (it.type === "image") image += 1;
      else if (it.type === "website") website += 1;
    }
    return { all: combined.length, chat, image, website };
  }, [combined]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return combined.filter((it) => {
      if (filter !== "all" && it.type !== filter) return false;
      if (!q) return true;
      return (
        (it.title || "").toLowerCase().includes(q) ||
        (it.prompt || "").toLowerCase().includes(q) ||
        (it.content || "").toLowerCase().includes(q)
      );
    });
  }, [combined, filter, query]);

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
      if (item.type === "image" && item.dataUrl && "ClipboardItem" in window && navigator.clipboard?.write) { const blob = await (await fetch(item.dataUrl)).blob(); await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]); } else { await navigator.clipboard.writeText(item.content || item.prompt || item.title); }
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleDeleteItem = (item: LibraryItem) => {
    if (item.type === "chat") {
      const chatId = item.chatId || item.id.replace(/^chat-/, "");
      if (onDeleteChat) {
        onDeleteChat(chatId);
        return;
      }
    }
    onDelete(item.id);
  };

  const tabs: Array<{ id: LibraryFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: counts.all },
    { id: "chat", label: "Chats", count: counts.chat },
    { id: "image", label: "Images", count: counts.image },
    { id: "website", label: "Websites", count: counts.website },
  ];

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24">
        {/* Guest sync banner (non-blocking) */}
        {!user && (
          <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70">
            <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300">
              Saved locally on this device. Sign in to sync across devices.
            </p>
            <button
              type="button"
              onClick={() => onRequireAuth("Sign in with Google to sync your Library across devices.")}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in to sync</span>
            </button>
          </div>
        )}

        {/* Header + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Library
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
              {combined.length} saved {combined.length === 1 ? "item" : "items"}
              {user ? " · Synced" : " · Local"}
            </p>
          </div>
          {combined.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search library..."
                aria-label="Search library"
                className="w-full pl-9 pr-8 py-2 rounded-xl text-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Type filter tabs */}
        <div
          role="tablist"
          aria-label="Filter library by type"
          className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-5 -mx-1 px-1"
        >
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => { setFilter(tab.id); setVisibleCount(24); }}
                className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 tabular-nums transition-colors cursor-pointer ${
                  active
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-zinc-700"
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>

        {combined.length === 0 ? (
          <div className="py-16 px-6 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              Your library is empty
            </p>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1.5 max-w-md mx-auto leading-relaxed">
              Every chat you start, every image or poster you generate, and every website you build is added here automatically so you can search, reopen, download, or delete it anytime.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 px-6 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {query.trim()
                ? `No items match "${query}".`
                : `No ${filter === "chat" ? "chats" : `${filter}s`} in your library yet.`}
            </p>
            {(query.trim() || filter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
                className="mt-3 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
              >
                Show all items
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"><div className="col-span-full flex items-center justify-between text-xs text-zinc-500"><span>Showing {Math.min(visibleCount, filtered.length)} of {filtered.length} items</span>{visibleCount < filtered.length && <button type="button" onClick={() => setVisibleCount((v) => v + 24)} className="px-3 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-medium">Load more / Aur dikhayein</button>}</div>
            {filtered.slice(0, visibleCount).map((item) => (
              <div
                key={`${item.type}-${item.id}`}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col"
              >
                {/* Image preview */}
                {item.type === "image" && item.dataUrl && (
                  <button
                    type="button"
                    onClick={() => setPreviewImage(item)}
                    aria-label={`Preview ${item.title}`}
                    className="block w-full text-left cursor-pointer bg-zinc-100 dark:bg-zinc-800"
                  >
                    <img
                      src={item.dataUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/5] object-contain hover:opacity-95 transition-opacity"
                    />
                  </button>
                )}

                {/* Website preview header */}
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
                      {item.title || item.website.plan.siteName}
                    </p>
                    <p className="text-xs opacity-80 line-clamp-2 mt-0.5">
                      {item.website.plan.tagline}
                    </p>
                  </div>
                )}

                {/* Chat preview header */}
                {item.type === "chat" && (
                  <div className="px-3.5 pt-3.5 pb-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 mb-1.5">
                      <span className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400">
                        <MessageSquare className="w-3 h-3" />
                        <span>Chat</span>
                      </span>
                      {typeof item.messageCount === "number" && (
                        <span className="tabular-nums">
                          {item.messageCount} {item.messageCount === 1 ? "msg" : "msgs"}
                        </span>
                      )}
                    </div>
                    {item.content && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-3 leading-relaxed">
                        {item.content.replace(/[*_`#]/g, "")}
                      </p>
                    )}
                  </div>
                )}

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      {editingId === item.id ? (
                        <input
                          type="text"
                          value={editTitle}
                          autoFocus
                          aria-label={`Rename ${item.title}`}
                          onChange={(event) => setEditTitle(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              const title = editTitle.trim();
                              if (title && onRename) onRename(item, title);
                              setEditingId(null);
                            } else if (event.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          className="min-w-0 flex-1 px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100"
                        />
                      ) : (
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 line-clamp-2">
                          {item.title}
                        </p>
                      )}
                      {item.type === "image" && (
                        <ImageIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
                      )}
                    </div>
                    <time className="text-xs text-zinc-400 dark:text-zinc-500 mt-1 tabular-nums">
                      {formatLocalDateTime(item.updatedAt || item.createdAt)}
                    </time>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    {item.type === "chat" ? (
                      <div className="flex items-center gap-3">
                        {onOpenChat && (
                          <button
                            type="button"
                            onClick={() => onOpenChat(item.chatId || item.id.replace(/^chat-/, ""))}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Open</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy(item)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === item.id ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    ) : item.type === "website" && item.website ? (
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
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setPreviewImage(item)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Open</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(item)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </button>
                      </div>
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

                    <div className="flex items-center gap-1">
                      {onRename && (
                        editingId === item.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              const title = editTitle.trim();
                              if (title) onRename(item, title);
                              setEditingId(null);
                            }}
                            aria-label={`Save name for ${item.title}`}
                            className="p-1 text-emerald-600 hover:text-emerald-700 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditTitle(item.title || "");
                            }}
                            aria-label={`Rename ${item.title}`}
                            className="p-1 text-zinc-400 hover:text-blue-500 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item)}
                        aria-label={`Delete ${item.title}`}
                        className="p-1 text-zinc-400 hover:text-red-500 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Image preview modal */}
      {previewImage && previewImage.dataUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={previewImage.title}
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              aria-label="Close preview"
              className="absolute -top-2 -right-2 sm:top-2 sm:right-2 z-10 p-2 rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewImage.dataUrl}
              alt={previewImage.title}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[78vh] rounded-2xl object-contain bg-zinc-950"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownload(previewImage)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-zinc-900 text-sm font-medium hover:bg-zinc-100 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
