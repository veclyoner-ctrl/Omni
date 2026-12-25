import type { MemoryItem } from "../types";

export const MEMORY_STORAGE_KEY = "omni_memory_v1";
const MAX_MEMORIES = 50;

export function loadMemories(): MemoryItem[] {
  try {
    const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMemories(items: MemoryItem[]): void {
  try {
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_MEMORIES)));
  } catch {
    // ignore storage quota errors
  }
}

function makeId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function isRecallMemoryRequest(input: string): boolean {
  const n = input.trim().toLowerCase();
  if (!n) return false;
  return (
    /\b(what\s+do\s+you\s+remember|show\s+(my\s+)?memor(y|ies)|list\s+(my\s+)?memor(y|ies)|what\s+have\s+i\s+told\s+you\s+to\s+remember|my\s+saved\s+preferences)\b/.test(
      n
    ) ||
    /\b(kya\s+yaad\s+hai|meri\s+memory\s*(dikhao|batao)|mujhe\s+kya\s+yaad\s+rakha)\b/.test(n) ||
    /(کیا\s*یاد\s*ہے|میری\s*میموری\s*دکھاؤ)/.test(input)
  );
}

export function isClearAllMemoryRequest(input: string): boolean {
  const n = input.trim().toLowerCase();
  return (
    /\b(forget\s+everything|clear\s+(all\s+)?(my\s+)?memor(y|ies)|delete\s+(all\s+)?(my\s+)?memor(y|ies)|wipe\s+memory)\b/.test(
      n
    ) ||
    /\b(sab\s+bhool\s*jao|saari\s+memory\s+delete|memory\s+saaf\s+karo)\b/.test(n) ||
    /(سب\s*بھول\s*جاؤ|میموری\s*صاف\s*کرو)/.test(input)
  );
}

export function parseRememberRequest(input: string): MemoryItem | null {
  const raw = input.trim();
  if (!raw) return null;
  // Don't hijack reminders ("remember to drink water at 5pm" / "yaad dilana")
  if (
    /\b(yaad\s+dila|yad\s+dila|remind\s+me|reminder|\d{1,2}\s*(a\.?m\.?|p\.?m\.?|baje|bje))\b/i.test(raw)
  ) {
    return null;
  }

  const patterns: RegExp[] = [
    /^(?:please\s+)?remember\s+(?:that\s+)?(.+)$/i,
    /^(?:please\s+)?save\s+to\s+memory:?\s*(.+)$/i,
    /^(?:please\s+)?keep\s+in\s+mind\s+(?:that\s+)?(.+)$/i,
    /^(?:yaad|yad)\s+rakh(?:na|o|en|ein)\s*(?:ke|k|:)?\s*(.+)$/i,
    /^(?:yeh|ye)\s+(?:yaad|yad)\s+rakh(?:na|o|en|ein)\s*(?:ke|k|:)?\s*(.+)$/i,
    /^یاد\s*رکھیں?\s*(?:کہ|:)?\s*(.+)$/,
  ];

  for (const re of patterns) {
    const m = raw.match(re);
    if (m && m[1]) {
      const text = m[1].trim().replace(/[.!]+$/, "").trim();
      if (text.length < 2 || text.length > 300) return null;
      const lower = text.toLowerCase();
      const category: MemoryItem["category"] =
        /\b(prefer|like|love|hate|always|never|style|tone|language|use|pasand|chahiye)\b/.test(lower)
          ? "preference"
          : /\b(goal|plan|want to|learning|preparing|exam|maqsad)\b/.test(lower)
          ? "goal"
          : "fact";
      const now = Date.now();
      return { id: makeId(), text, category, createdAt: now, updatedAt: now };
    }
  }
  return null;
}

export function parseForgetRequest(input: string): string | null {
  const raw = input.trim();
  if (!raw || isClearAllMemoryRequest(raw)) return null;
  const patterns: RegExp[] = [
    /^(?:please\s+)?forget\s+(?:that\s+|about\s+)?(.+)$/i,
    /^(?:please\s+)?remove\s+from\s+memory:?\s*(.+)$/i,
    /^(?:bhool|bhul)\s*jao\s*(?:ke|k|:)?\s*(.+)$/i,
    /^بھول\s*جاؤ\s*(?:کہ|:)?\s*(.+)$/,
  ];
  for (const re of patterns) {
    const m = raw.match(re);
    if (m && m[1]) {
      const needle = m[1].trim().replace(/[.!]+$/, "").trim();
      if (needle.length >= 2) return needle;
    }
  }
  return null;
}

export function removeMatchingMemories(
  items: MemoryItem[],
  query: string
): { remaining: MemoryItem[]; removed: MemoryItem[] } {
  const needle = query.toLowerCase();
  const removed: MemoryItem[] = [];
  const remaining: MemoryItem[] = [];
  for (const item of items) {
    if (item.text.toLowerCase().includes(needle)) {
      removed.push(item);
    } else {
      remaining.push(item);
    }
  }
  return { remaining, removed };
}

export function formatMemoriesForPrompt(items: MemoryItem[]): string {
  if (!items.length) return "";
  return items
    .slice(0, 20)
    .map((m) => `- [${m.category}] ${m.text}`)
    .join("\n");
}

export function formatMemoriesReply(items: MemoryItem[], originalPrompt: string): string {
  const isUrdu = /[\u0600-\u06FF]/.test(originalPrompt);
  const isRomanUrdu = /\b(kya|yaad|hai|meri|batao|dikhao|mein)\b/i.test(originalPrompt);
  if (items.length === 0) {
    if (isUrdu) {
      return "اس براؤزر کی لوکل میموری میں فی الحال کچھ محفوظ نہیں ہے۔ آپ \"یاد رکھو ...\" لکھ کر کوئی بھی بات محفوظ کر سکتے ہیں (یہ صرف اس ڈیوائس پر رہتی ہے، کلاؤڈ پر نہیں)۔";
    }
    if (isRomanUrdu) {
      return "Is browser ki local memory mein abhi kuch save nahi hai. Aap \"yaad rakhna ...\" likh kar koi bhi baat ya pasand save kar sakte hain (yeh sirf is device par rehti hai, cloud memory nahi hai).";
    }
    return "Nothing is saved in local browser memory yet. Say \"remember ...\" to store a fact or preference locally (saved only in this browser, not in the cloud).";
  }
  const list = items.map((m) => `- ${m.text} *(${m.category})*`).join("\n");
  if (isUrdu) {
    return `لوکل براؤزر میموری میں محفوظ باتیں (صرف اس ڈیوائس پر):\n\n${list}\n\nSettings → Memory میں انہیں ایڈٹ یا حذف کیا جا سکتا ہے۔`;
  }
  if (isRomanUrdu) {
    return `Local browser memory mein save cheezein (sirf is device par):\n\n${list}\n\nInhein Settings → Memory mein edit ya delete kar sakte hain.`;
  }
  return `Saved in local browser memory (this device only, not cloud):\n\n${list}\n\nYou can edit, forget, or clear them anytime in Settings → Memory.`;
}
