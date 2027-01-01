import type { ChatThread, LibraryItem } from "../types";

const IDB_NAME = "omni_library_db_v1";
const IDB_STORE = "items";
const IDB_VERSION = 1;

const MAX_LOCAL_CHATS = 120;
const MAX_LOCAL_LIBRARY = 300; export function cleanLibraryTitle(raw: string): string { const t = (raw || "").trim(); const h = t.match(/heading[:\s]+([^,]+)/i); if (h && /poster/i.test(t)) return h[1].trim() + " poster"; return t.replace(/^(poster banao|ek tasveer banao|tasveer banao)[:,]?\s*/i, "").slice(0, 60) || t.slice(0, 60); }

/**
 * Deduplicate chat threads by `id`, keeping the copy with the newest `updatedAt`
 * (or the longer message list if timestamps match), sorted newest first.
 */
export function deduplicateChats(chats: readonly ChatThread[], clearStaleStatus = false): ChatThread[] {
  const byId = new Map<string, ChatThread>();
  for (const chat of chats) {
    if (!chat || typeof chat.id !== "string" || !chat.id.trim()) continue;
    const id = chat.id.trim();
    const normalized: ChatThread = {
      ...chat,
      id,
      title: typeof chat.title === "string" && chat.title.trim() ? chat.title : "New chat",
      messages: Array.isArray(chat.messages) ? chat.messages.map((m) => m && m.statusText && !m.image && (clearStaleStatus || (Number.isFinite(m.timestamp) && Date.now() - m.timestamp > 180_000)) ? { ...m, statusText: undefined, isRetryingImage: false, content: m.content && m.content.trim() && m.content.trim() !== m.statusText.trim() ? m.content : "Jawab ruk gaya tha. Dobara try karein." } : m) : [],
      createdAt: Number.isFinite(chat.createdAt) ? chat.createdAt : 0,
      updatedAt: Number.isFinite(chat.updatedAt) ? chat.updatedAt : chat.createdAt || 0,
    };
    const existing = byId.get(id);
    if (!existing) {
      byId.set(id, normalized);
      continue;
    }
    const mergedMessages = [...existing.messages]; for (const m of normalized.messages) { const i = mergedMessages.findIndex((x) => x.id === m.id); if (i < 0) mergedMessages.push(m); else { const prev = mergedMessages[i]; const image = m.image || prev.image; mergedMessages[i] = { ...prev, ...m, image, content: m.content && m.content.trim() ? m.content : prev.content, statusText: image ? undefined : m.statusText }; } } mergedMessages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)); const normTs = normalized.updatedAt || 0;
    const existTs = existing.updatedAt || 0;
    if (
      normTs > existTs ||
      (normTs === existTs && normalized.messages.length > existing.messages.length)
    ) {
      byId.set(id, {
        ...existing,
        ...normalized,
        messages: mergedMessages,
        createdAt: Math.min(existing.createdAt || normTs, normalized.createdAt || normTs),
      });
    } else if (
      normalized.messages.length > existing.messages.length &&
      existTs - normTs < 5_000
    ) {
      // Same save window, keep richer message history
      byId.set(id, {
        ...existing,
        messages: mergedMessages,
        updatedAt: Math.max(existTs, normTs),
      });
    } else {
      byId.set(id, { ...existing, messages: mergedMessages });
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
    .slice(0, MAX_LOCAL_CHATS);
}

/**
 * Merge local and remote chat arrays without duplicates, newest first.
 */
export function mergeChats(
  local: readonly ChatThread[],
  remote: readonly ChatThread[]
): ChatThread[] {
  return deduplicateChats([...remote, ...local], false);
}

function getLibraryItemDedupKey(item: LibraryItem): string {
  if (item.type === "website" && item.website?.id) {
    return `website:${item.website.id}`;
  }
  if (item.type === "chat") {
    return `chat:${item.chatId || item.id}`;
  }
  return `${item.type}:${item.id}`;
}

function normalizeLibraryItem(item: LibraryItem): LibraryItem | null {
  if (
    !item ||
    typeof item !== "object" ||
    typeof item.id !== "string" ||
    !item.id.trim() ||
    !["chat", "image", "website", "note", "code"].includes(item.type)
  ) {
    return null;
  }
  return {
    ...item,
    id: item.id.trim(),
    title:
      typeof item.title === "string" && item.title.trim()
        ? item.title.trim()
        : typeof item.prompt === "string" && item.prompt.trim()
        ? item.prompt.trim().slice(0, 80)
        : `Saved ${item.type}`,
    createdAt: Number.isFinite(item.createdAt) ? item.createdAt : 0,
    updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : undefined,
  };
}

/**
 * Deduplicate and merge local + remote library items without duplicates, newest first.
 * Also collapses exact duplicate image dataUrls within the same prompt so auto-saved
 * images aren't duplicated on retry or sign-in merge.
 */
export function mergeLibraryItems(
  local: readonly LibraryItem[],
  remote: readonly LibraryItem[]
): LibraryItem[] {
  const byKey = new Map<string, LibraryItem>();
  const seenImageKeys = new Set<string>();

  const candidates = [...remote, ...local];
  for (const candidate of candidates) {
    const item = normalizeLibraryItem(candidate);
    if (!item) continue;
    const key = getLibraryItemDedupKey(item);
    const existing = byKey.get(key);
    const itemTs = item.updatedAt || item.createdAt || 0;

    if (!existing) {
      if (item.type === "image" && item.dataUrl) {
        const imgSig = `${item.dataUrl.length}:${item.dataUrl.slice(0, 80)}:${item.dataUrl.slice(-40)}`;
        if (seenImageKeys.has(imgSig)) continue;
        seenImageKeys.add(imgSig);
      }
      byKey.set(key, item);
      continue;
    }

    const existTs = existing.updatedAt || existing.createdAt || 0;
    const itemHasMoreData =
      (Boolean(item.dataUrl) && !existing.dataUrl) ||
      (Boolean(item.website?.html) && !existing.website?.html) ||
      (Boolean(item.content) && !existing.content);

    if (itemTs > existTs || itemHasMoreData) {
      byKey.set(key, {
        ...existing,
        ...item,
        dataUrl: item.dataUrl || existing.dataUrl,
        website: item.website || existing.website,
        content: item.content || existing.content,
        createdAt: Math.min(existing.createdAt || itemTs, item.createdAt || itemTs),
        updatedAt: Math.max(existTs, itemTs),
      });
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
    .slice(0, MAX_LOCAL_LIBRARY);
}

/**
 * Idempotently insert or update a single library item at the top.
 */
export function upsertLibraryItem(
  items: readonly LibraryItem[],
  newItem: LibraryItem
): LibraryItem[] {
  return mergeLibraryItems([newItem], items);
}

export function renameLibraryItem(
  items: readonly LibraryItem[],
  id: string,
  title: string,
  now = Date.now()
): LibraryItem[] {
  const cleanTitle = title.trim();
  if (!cleanTitle) return [...items];
  return items.map((item) =>
    item.id === id ? { ...item, title: cleanTitle, updatedAt: now } : item
  );
}

/**
 * Convert a ChatThread into a lightweight LibraryItem projection so every chat
 * appears in the Library without duplicating message arrays in localStorage.
 */
export function buildChatLibraryEntry(chat: ChatThread): LibraryItem {
  const firstUserMsg = chat.messages.find((m) => m.role === "user" && m.content?.trim());
  const lastAssistantMsg = [...chat.messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.content?.trim());
  const snippet = (lastAssistantMsg?.content || firstUserMsg?.content || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);

  return {
    id: `chat-${chat.id}`,
    chatId: chat.id,
    type: "chat",
    title: cleanLibraryTitle(chat.title || firstUserMsg?.content || "New chat"),
    prompt: firstUserMsg?.content?.slice(0, 140),
    content: snippet,
    messageCount: chat.messages.length,
    createdAt: chat.createdAt || chat.updatedAt || Date.now(),
    updatedAt: chat.updatedAt || chat.createdAt || Date.now(),
  };
}

/**
 * Build the combined Library feed (chats + images + websites + notes/code),
 * deduplicated and sorted newest first.
 */
export function buildCombinedLibraryEntries(
  libraryItems: readonly LibraryItem[],
  chats: readonly ChatThread[]
): LibraryItem[] {
  const dedupedChats = deduplicateChats(chats).filter((c) => c.messages.length > 0);
  const chatEntries = dedupedChats.map(buildChatLibraryEntry);
  const seenImg = new Set<string>(); const nonChatItems = libraryItems.filter((it) => it.type !== "chat").filter((it) => { const k = it.dataUrl || it.id; if (seenImg.has(k)) return false; seenImg.add(k); return true; }).map((it) => ({ ...it, title: cleanLibraryTitle(it.title || it.prompt || "Omni image") }));
  return mergeLibraryItems(chatEntries, nonChatItems);
}

/**
 * Check whether merging `local` into `remote` introduced items missing on the server.
 */
export function hasUnsyncedItems<T extends { id: string; updatedAt?: number; createdAt?: number }>(
  merged: readonly T[],
  remote: readonly T[]
): boolean {
  if (merged.length > remote.length) return true;
  const remoteMap = new Map(remote.map((item) => [item.id, item]));
  for (const item of merged) {
    const r = remoteMap.get(item.id);
    if (!r) return true;
    const mTs = item.updatedAt || item.createdAt || 0;
    const rTs = r.updatedAt || r.createdAt || 0;
    if (mTs > rTs) return true;
  }
  return false;
}

function openLibraryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadLibraryFromIndexedDb(): Promise<LibraryItem[]> {
  const db = await openLibraryDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as LibraryItem[]) : [];
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    } finally {
      try {
        db.close();
      } catch {
        // ignore
      }
    }
  });
}

export async function saveLibraryToIndexedDb(items: readonly LibraryItem[]): Promise<void> {
  const db = await openLibraryDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      
      for (const item of items.slice(0, MAX_LOCAL_LIBRARY)) {
        if (item.type === "chat") continue;
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      try {
        db.close();
      } catch {
        // ignore
      }
    }
  });
}

export async function deleteLibraryFromIndexedDb(id: string): Promise<void> {
  const db = await openLibraryDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      try {
        db.close();
      } catch {
        // ignore
      }
    }
  });
}
