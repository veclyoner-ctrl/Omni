import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";
import {
  buildCloudTtsPrompt,
  cleanTextForCloudTts,
  isWavBytes,
  mapCloudTtsVoice,
  parsePcmSampleRate,
  wrapPcmAsWav,
} from "./functions/api/tts.ts";
import {
  OMNI_EPISTEMIC_POLICY,
  OMNI_EPISTEMIC_POLICY_COMPACT,
  buildLiveSearchStatusNote,
  ensureEpistemicPolicyIncluded,
  guardEpistemicOutput,
} from "./src/utils/epistemicPolicy.ts";
import {
  computeChatMaxOutputTokens,
  detectAnswerTruncation,
} from "./src/utils/answerCompleteness.ts";
import {
  isImageCreateIntent,
  isImageEditIntent,
  isMediaNegationOrExplainOnly,
  isVagueImageRequest,
  isVideoIntent,
} from "./src/utils/imageLimit.ts";

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "omni_store.json");

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

interface StoredProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  credits: number;
  createdAt: number;
}

interface StoredShare {
  id: string;
  title: string;
  messages: unknown[];
  createdAt: number;
}

const NEW_USER_CREDITS = 10000;
const REFILL_INTERVAL_MS = 15 * 60 * 60 * 1000;
const ALLOWANCE_DEFAULTS = { images: 30, posters: 30, banners: 30, video: 10, chat: 200 } as const;

interface StoredAllowances {
  imagesRemaining: number;
  imagesLimit: number;
  postersRemaining: number;
  postersLimit: number;
  bannersRemaining: number;
  bannersLimit: number;
  videoRemaining: number;
  videoLimit: number;
  chatRemaining: number;
  chatLimit: number;
  lastRefillAt: number;
  nextRefillAt: number;
  source: "local-store";
}

interface CreditGrantRecord {
  userId: string;
  grantKey: string;
  amount: number;
  grantedAt: number;
}

interface OmniStore {
  profiles: Record<string, StoredProfile>;
  projects: Record<string, unknown[]>;
  chats: Record<string, unknown[]>;
  library: Record<string, unknown[]>;
  settings: Record<string, unknown>;
  shares: Record<string, StoredShare>;
  creditGrants: Record<string, CreditGrantRecord>;
  allowances: Record<string, StoredAllowances>;
}

const DEFAULT_STORE: OmniStore = {
  profiles: {},
  projects: {},
  chats: {},
  library: {},
  settings: {},
  shares: {},
  creditGrants: {},
  allowances: {},
};

function readStore(): OmniStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      return structuredClone(DEFAULT_STORE);
    }
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return {
      profiles: parsed.profiles ?? {},
      projects: parsed.projects ?? {},
      chats: parsed.chats ?? {},
      library: parsed.library ?? {},
      settings: parsed.settings ?? {},
      shares: parsed.shares ?? {},
      creditGrants: parsed.creditGrants ?? {},
      allowances: parsed.allowances ?? {},
    };
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

function ensureUserAllowances(store: OmniStore, userKey: string, now = Date.now()): StoredAllowances {
  if (!store.allowances) store.allowances = {};
  const existing = store.allowances[userKey];
  const makeFresh = (): StoredAllowances => ({
    imagesRemaining: ALLOWANCE_DEFAULTS.images,
    imagesLimit: ALLOWANCE_DEFAULTS.images,
    postersRemaining: ALLOWANCE_DEFAULTS.posters,
    postersLimit: ALLOWANCE_DEFAULTS.posters,
    bannersRemaining: ALLOWANCE_DEFAULTS.banners,
    bannersLimit: ALLOWANCE_DEFAULTS.banners,
    videoRemaining: ALLOWANCE_DEFAULTS.video,
    videoLimit: ALLOWANCE_DEFAULTS.video,
    chatRemaining: ALLOWANCE_DEFAULTS.chat,
    chatLimit: ALLOWANCE_DEFAULTS.chat,
    lastRefillAt: now,
    nextRefillAt: now + REFILL_INTERVAL_MS,
    source: "local-store",
  });
  if (
    !existing ||
    typeof existing !== "object" ||
    typeof existing.imagesRemaining !== "number" ||
    !Number.isFinite(existing.imagesRemaining)
  ) {
    const initial = makeFresh();
    store.allowances[userKey] = initial;
    return initial;
  }
  const safeNext =
    typeof existing.nextRefillAt === "number" && Number.isFinite(existing.nextRefillAt)
      ? Math.min(existing.nextRefillAt, now + REFILL_INTERVAL_MS)
      : now + REFILL_INTERVAL_MS;
  if (now >= safeNext) {
    const periods = Math.floor((now - safeNext) / REFILL_INTERVAL_MS) + 1;
    const nextRefillAt = Math.min(safeNext + periods * REFILL_INTERVAL_MS, now + REFILL_INTERVAL_MS);
    const refreshed: StoredAllowances = {
      imagesRemaining: ALLOWANCE_DEFAULTS.images,
      imagesLimit: ALLOWANCE_DEFAULTS.images,
      postersRemaining: ALLOWANCE_DEFAULTS.posters,
      postersLimit: ALLOWANCE_DEFAULTS.posters,
      bannersRemaining: ALLOWANCE_DEFAULTS.banners,
      bannersLimit: ALLOWANCE_DEFAULTS.banners,
      videoRemaining: ALLOWANCE_DEFAULTS.video,
      videoLimit: ALLOWANCE_DEFAULTS.video,
      chatRemaining: ALLOWANCE_DEFAULTS.chat,
      chatLimit: ALLOWANCE_DEFAULTS.chat,
      lastRefillAt: nextRefillAt - REFILL_INTERVAL_MS,
      nextRefillAt,
      source: "local-store",
    };
    store.allowances[userKey] = refreshed;
    return refreshed;
  }
  const oldImagesLimit = typeof existing.imagesLimit === "number" && existing.imagesLimit > 0 ? existing.imagesLimit : 10;
  const oldImagesUsed = Math.max(0, oldImagesLimit - Math.floor(existing.imagesRemaining));
  const normalized: StoredAllowances = {
    imagesRemaining: Math.max(0, ALLOWANCE_DEFAULTS.images - oldImagesUsed),
    imagesLimit: ALLOWANCE_DEFAULTS.images,
    postersRemaining: typeof existing.postersRemaining === "number" && Number.isFinite(existing.postersRemaining) ? Math.max(0, Math.min(ALLOWANCE_DEFAULTS.posters, Math.floor(existing.postersRemaining))) : ALLOWANCE_DEFAULTS.posters,
    postersLimit: ALLOWANCE_DEFAULTS.posters,
    bannersRemaining: typeof existing.bannersRemaining === "number" && Number.isFinite(existing.bannersRemaining) ? Math.max(0, Math.min(ALLOWANCE_DEFAULTS.banners, Math.floor(existing.bannersRemaining))) : ALLOWANCE_DEFAULTS.banners,
    bannersLimit: ALLOWANCE_DEFAULTS.banners,
    videoRemaining:
      typeof existing.videoRemaining === "number" && Number.isFinite(existing.videoRemaining)
        ? Math.max(0, Math.min(ALLOWANCE_DEFAULTS.video, ALLOWANCE_DEFAULTS.video - Math.max(0, (typeof existing.videoLimit === "number" ? existing.videoLimit : 4) - Math.floor(existing.videoRemaining))))
        : ALLOWANCE_DEFAULTS.video,
    videoLimit: ALLOWANCE_DEFAULTS.video,
    chatRemaining:
      typeof existing.chatRemaining === "number" && Number.isFinite(existing.chatRemaining)
        ? Math.max(0, Math.min(ALLOWANCE_DEFAULTS.chat, Math.floor(existing.chatRemaining)))
        : ALLOWANCE_DEFAULTS.chat,
    chatLimit: ALLOWANCE_DEFAULTS.chat,
    lastRefillAt:
      typeof existing.lastRefillAt === "number" && Number.isFinite(existing.lastRefillAt)
        ? Math.min(existing.lastRefillAt, now)
        : now,
    nextRefillAt: safeNext,
    source: "local-store",
  };
  store.allowances[userKey] = normalized;
  return normalized;
}

function writeStore(store: OmniStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store), "utf-8");
    fs.renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.error("Store persist error:", err);
  }
}

function getWorkspaceKey(_req: express.Request): string {
  return "__guest__";
}

// Confirmed available via GET /v1beta/models (all support generateContent)
const PUBLIC_IMAGE_CHAIN = [
  "gemini-2.5-flash-image",
  "gemini-3.1-flash-lite-image",
  "gemini-3.1-flash-image",
  "gemini-3-pro-image",
] as const;

interface VerifiedGoogleUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  expMs: number;
}

async function verifyGoogleIdTokenString(
  rawToken: string
): Promise<{ user: VerifiedGoogleUser | null; configMissing: boolean }> {
  const expectedClientId = (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.VITE_GOOGLE_CLIENT_ID ||
    ""
  ).trim();
  const token = rawToken.trim();
  if (!token) {
    return { user: null, configMissing: !expectedClientId };
  }
  if (!expectedClientId) {
    return { user: null, configMissing: true };
  }
  try {
    const resp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`
    );
    if (!resp.ok) {
      return { user: null, configMissing: false };
    }
    const info = (await resp.json()) as {
      iss?: string;
      aud?: string;
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      picture?: string;
      exp?: string | number;
    };
    const issValid = info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
    const audValid = info.aud === expectedClientId;
    const emailVerified = info.email_verified === true || info.email_verified === "true";
    const expMs = Number(info.exp) * 1000;
    const notExpired = Number.isFinite(expMs) && expMs > Date.now();
    if (!issValid || !audValid || !emailVerified || !notExpired || !info.sub || !info.email) {
      return { user: null, configMissing: false };
    }
    return {
      user: {
        sub: info.sub,
        email: info.email.trim().toLowerCase(),
        name:
          (typeof info.name === "string" && info.name.trim()) ||
          info.email.split("@")[0],
        picture:
          typeof info.picture === "string" && info.picture.startsWith("https://")
            ? info.picture
            : undefined,
        expMs,
      },
      configMissing: false,
    };
  } catch {
    return { user: null, configMissing: false };
  }
}

async function verifyRequestAuth(
  req: express.Request
): Promise<{ user: VerifiedGoogleUser | null; configMissing: boolean }> {
  const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return verifyGoogleIdTokenString(match?.[1] || "");
}

function extractHttpErrorStatus(rawText: string, httpStatus: number): string {
  try {
    const parsed = JSON.parse(rawText) as { error?: { status?: string } };
    if (typeof parsed?.error?.status === "string" && parsed.error.status.trim()) {
      return parsed.error.status.trim();
    }
  } catch {
    // ignore
  }
  return `HTTP_${httpStatus}`;
}

function isImageQuotaStatus(status: number, errorStatus: string, rawText = ""): boolean {
  const joined = `${errorStatus} ${rawText}`.toLowerCase();
  return (
    status === 429 ||
    joined.includes("resource_exhausted") ||
    joined.includes("rate limit") ||
    joined.includes("too many requests") ||
    joined.includes("quota") ||
    joined.includes("limit exceeded")
  );
}

function parseImageRetryInfo(
  retryAfterHeader: string | null | undefined,
  rawText: string
): { retryAfterMs: number; isEstimated: boolean } {
  const MIN_MS = 10 * 1000;
  const MAX_MS = 15 * 60 * 60 * 1000;
  const DEFAULT_EST_MS = 15 * 60 * 1000;

  if (retryAfterHeader && retryAfterHeader.trim()) {
    const val = retryAfterHeader.trim();
    if (/^\d+$/.test(val)) {
      return { retryAfterMs: Math.min(MAX_MS, Math.max(MIN_MS, Number(val) * 1000)), isEstimated: false };
    }
    const parsedDate = Date.parse(val);
    if (Number.isFinite(parsedDate) && parsedDate > Date.now()) {
      return { retryAfterMs: Math.min(MAX_MS, Math.max(MIN_MS, parsedDate - Date.now())), isEstimated: false };
    }
  }
  try {
    const parsed = JSON.parse(rawText) as { error?: { details?: Array<{ retryDelay?: string }> } };
    const details = parsed?.error?.details;
    if (Array.isArray(details)) {
      for (const d of details) {
        if (typeof d?.retryDelay === "string") {
          const m = d.retryDelay.match(/^([\d.]+)s$/i);
          if (m) {
            return {
              retryAfterMs: Math.min(MAX_MS, Math.max(MIN_MS, Math.ceil(Number(m[1]) * 1000))),
              isEstimated: false,
            };
          }
        }
      }
    }
  } catch {
    // ignore
  }
  const textMatch = rawText.match(/retry\s+(?:in|after)\s+([\d.]+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/i);
  if (textMatch) {
    const amount = Number(textMatch[1]);
    const unit = textMatch[2].toLowerCase();
    const mult = unit.startsWith("h") ? 3600 : unit.startsWith("m") ? 60 : 1;
    if (Number.isFinite(amount) && amount > 0) {
      return {
        retryAfterMs: Math.min(MAX_MS, Math.max(MIN_MS, Math.ceil(amount * mult * 1000))),
        isEstimated: false,
      };
    }
  }
  return { retryAfterMs: DEFAULT_EST_MS, isEstimated: true };
}

async function callPublicImageChain(
  apiKey: string,
  parts: Array<Record<string, unknown>>
): Promise<
  | { ok: true; dataUrl: string; mimeType: string; model: string }
  | {
      ok: false;
      status: number;
      errorStatus: string;
      quotaHit?: boolean;
      retryAfterMs?: number;
      isEstimated?: boolean;
    }
> {
  let lastStatus = 0;
  let lastErrorStatus = "NO_IMAGE_OUTPUT";
  let lastRawErr = "";
  let lastRetryAfterHeader: string | null = null;
  let quotaHit = false;
  const payload = {
    contents: [{ role: "user", parts }],
    generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
  };
  for (const model of PUBLIC_IMAGE_CHAIN) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(payload),
        }
      );
      const rawText = await resp.text();
      if (!resp.ok) {
        lastStatus = resp.status;
        lastErrorStatus = extractHttpErrorStatus(rawText, resp.status);
        lastRawErr = rawText;
        lastRetryAfterHeader = resp.headers.get("retry-after");
        if (isImageQuotaStatus(resp.status, lastErrorStatus, rawText)) {
          quotaHit = true;
        }
        console.error("[omni/image] failed", { model, status: resp.status, errorStatus: lastErrorStatus });
        continue;
      }
      const data = JSON.parse(rawText) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }>;
          };
        }>;
      };
      const imgPart = (data.candidates?.[0]?.content?.parts ?? []).find(
        (p) =>
          p?.inlineData?.data &&
          typeof p.inlineData.data === "string" &&
          (p.inlineData.mimeType || "image/png").startsWith("image/")
      );
      if (imgPart?.inlineData?.data) {
        const mimeType = imgPart.inlineData.mimeType || "image/png";
        return {
          ok: true,
          dataUrl: `data:${mimeType};base64,${imgPart.inlineData.data}`,
          mimeType,
          model,
        };
      }
      lastStatus = 200;
      lastErrorStatus = "NO_IMAGE_PART";
      console.error("[omni/image] no image part", { model, status: 200, errorStatus: "NO_IMAGE_PART" });
    } catch (e) {
      lastStatus = 0;
      lastErrorStatus = e instanceof Error ? e.name : "NETWORK_ERROR";
      console.error("[omni/image] fetch error", { model, status: 0, errorStatus: lastErrorStatus });
    }
  }
  if (quotaHit) {
    const { retryAfterMs, isEstimated } = parseImageRetryInfo(lastRetryAfterHeader, lastRawErr);
    return {
      ok: false,
      status: lastStatus,
      errorStatus: lastErrorStatus,
      quotaHit: true,
      retryAfterMs,
      isEstimated,
    };
  }
  return { ok: false, status: lastStatus, errorStatus: lastErrorStatus };
}

function mapOmniModel(omniModel?: string, prompt?: string): {
  model: string;
  thinkingLevel?: "minimal" | "low" | "medium" | "high";
} {
  switch (omniModel) {
    case "omni-0.1":
      return { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal" };
    case "omni-1.2":
      return {
        model: "gemini-4-hydrogen",
        thinkingLevel: typeof prompt === "string" && prompt.trim().length > 140 ? "low" : "minimal",
      };
    case "omni-0.5":
    default:
      return {
        model: "gemini-3.5-flash-lite",
        thinkingLevel: "minimal",
      };
  }
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isNonRetryable =
        msg.includes("API_KEY_INVALID") ||
        msg.includes("PERMISSION_DENIED") ||
        msg.includes("INVALID_ARGUMENT") ||
        msg.includes("NOT_FOUND");
      if (isNonRetryable || attempt === maxAttempts) {
        throw err;
      }
      const delay = 200 * attempt + Math.floor(Math.random() * 120);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

function normalizeSimpleText(input: string): string {
  return input.trim().toLowerCase().replace(/[!.,?'"`~]+/g, "").replace(/\s+/g, " ");
}

export function isHowAreYou(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const words = trimmed.split(/\s+/);
  if (words.length > 12) return false;
  if (/\b(code|script|program|essay|banao|bnao|generate|solve|calculate|write|translate|tarjuma|summary|summarize)\b/i.test(trimmed)) {
    return false;
  }

  if (/[\u0600-\u06FF]/.test(trimmed)) {
    const urduPatterns = [
      "کیا حال",
      "حال کیسا",
      "کیسے ہیں",
      "کیسے ہو",
      "کیسی ہیں",
      "کیسی ہو",
      "سب ٹھیک",
      "سب خیریت",
    ];
    if (urduPatterns.some((p) => trimmed.includes(p))) return true;
  }

  const n = normalizeSimpleText(trimmed);
  const patterns = [
    /\b(kya|kia|kese|kaise|kaisi|kisi|kasa|kaisa)\s+(haal|hal|chal|haal\s*chal)\b/i,
    /\b(kya|kia)\s+(haal|hal)\b/i,
    /\b(kya|kia)\s+chal\s*raha\b/i,
    /\b(kese|kaise|kaisi|kisi)\s+(ho|hain|hn|hein)\b/i,
    /\b(sab|sb)\s+(theek|thik|kheriat|kheriyat|khairiyat)\b/i,
    /\b(haal|hal)\s+(kaisa|kese|kaise|sunao|batao)\b/i,
    /\bhow\s+(are\s+you|are\s+u|r\s+u|do\s+you\s+do|is\s+it\s+going|are\s+things|are\s+you\s+doing|have\s+you\s+been)\b/i,
    /\bhow('s|\s+is)\s+it\s+going\b/i,
  ];

  return patterns.some((re) => re.test(n));
}

export function isGreeting(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const words = trimmed.split(/\s+/);
  if (words.length > 8) return false;

  if (/[\u0600-\u06FF]/.test(trimmed)) {
    if (/(سلام|السلام\s*علیکم|اسلام\s*علیکم|صبح\s*بخیر|شام\s*بخیر)/.test(trimmed)) {
      return true;
    }
  }

  const n = normalizeSimpleText(trimmed);
  const greetings = new Set([
    "hi",
    "hii",
    "hiii",
    "hello",
    "helo",
    "hey",
    "hy",
    "salam",
    "slam",
    "asalam o alaikum",
    "assalam o alaikum",
    "assalamu alaikum",
    "assalamualaikum",
    "aoa",
    "salaam",
    "good morning",
    "good evening",
    "good afternoon",
  ]);
  return greetings.has(n);
}

export function isGreetingOrHowAreYou(text: string): boolean {
  return isHowAreYou(text) || isGreeting(text);
}

export function getGreetingOrHowAreYouReply(text: string, userName?: string): string {
  const firstName = userName?.trim() ? userName.trim().split(" ")[0] : "";
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  const hasUrdu = /[\u0600-\u06FF]/.test(trimmed);
  const hasSalam =
    lower.includes("salam") ||
    lower.includes("slam") ||
    lower.includes("aoa") ||
    /(سلام|السلام|اسلام)/.test(trimmed);

  if (hasUrdu) {
    if (isHowAreYou(trimmed)) {
      if (hasSalam) {
        return firstName
          ? `وعلیکم السلام ${firstName}! الحمدللہ، میں بالکل ٹھیک ہوں۔ آپ سنائیں، آپ کا کیا حال ہے؟`
          : "وعلیکم السلام! الحمدللہ، میں بالکل ٹھیک ہوں۔ آپ سنائیں، آپ کا کیا حال ہے؟";
      }
      return firstName
        ? `الحمدللہ ${firstName}! میں بالکل ٹھیک ہوں۔ آپ سنائیں، آپ کا کیا حال ہے؟`
        : "الحمدللہ، میں بالکل ٹھیک ہوں۔ آپ سنائیں، آپ کا کیا حال ہے؟";
    }
    return firstName
      ? `وعلیکم السلام ${firstName}! فرمائیے، میں آپ کی کیا مدد کر سکتا ہوں؟`
      : "وعلیکم السلام! فرمائیے، میں آپ کی کیا مدد کر سکتا ہوں؟";
  }

  const lang = detectLanguage(trimmed);
  const isRomanUrdu =
    lang === "roman-urdu" ||
    hasSalam ||
    /\b(haal|hal|kese|kaise|kisi|kaisi|chal|raha|theek|thik|hoon|hun|kheriat|kheriyat|khairiyat|ap|aap|sunao|batao|bhai|yaar)\b/i.test(
      lower
    );

  if (isRomanUrdu) {
    if (isHowAreYou(trimmed)) {
      if (hasSalam) {
        return firstName
          ? `Walaikum Assalam ${firstName}! Alhamdulillah, main bilkul theek hoon! Aap sunayein, aap ka kya haal hai?`
          : "Walaikum Assalam! Alhamdulillah, main bilkul theek hoon! Aap sunayein, aap ka kya haal hai?";
      }
      return firstName
        ? `Alhamdulillah ${firstName}, main bilkul theek hoon! Aap sunayein, aap ka kya haal hai?`
        : "Alhamdulillah, main bilkul theek hoon! Aap sunayein, aap ka kya haal hai?";
    }
    if (hasSalam) {
      return firstName
        ? `Walaikum Assalam ${firstName}! Main bilkul theek hoon. Batayein, aaj main aap ki kya madad kar sakta hoon?`
        : "Walaikum Assalam! Main bilkul theek hoon. Batayein, aaj main aap ki kya madad kar sakta hoon?";
    }
    return firstName
      ? `Welcome ${firstName}! Batayein, aaj main aap ki kya madad kar sakta hoon?`
      : "Welcome! Batayein, aaj main aap ki kya madad kar sakta hoon?";
  }

  if (isHowAreYou(trimmed)) {
    return firstName
      ? `I'm doing great, thank you ${firstName}! How are you doing today?`
      : "I'm doing great, thank you! How are you doing today?";
  }

  return firstName
    ? `Welcome ${firstName}, how can I help you today?`
    : "Welcome, how can I help you today?";
}

export function isThankYou(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.split(/\s+/).length > 8) return false;
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    return /(شکریہ|جزاک\s*اللہ|مہربانی)/.test(trimmed);
  }
  const n = normalizeSimpleText(trimmed);
  return /\b(shukriya|shukria|thanks|thank\s*you|thx|jazakallah|meharbani|mehrbani)\b/i.test(n);
}

export function getThankYouReply(text: string): string {
  const trimmed = text.trim();
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    return "آپ کا بہت شکریہ! اگر مزید کوئی سوال یا مدد درکار ہو تو ضرور بتائیے۔";
  }
  const isRomanUrdu = /\b(shukriya|shukria|jazakallah|meharbani|mehrbani|bhai|yaar)\b/i.test(trimmed);
  if (isRomanUrdu) {
    return "Aap ka bohat shukriya! Agar mazeed koi sawal ya madad chahiye ho to zaroor batayein.";
  }
  return "You're very welcome! Feel free to ask if you need anything else.";
}

export function isBasicDateQuery(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.split(/\s+/).length > 8) return false;
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    return /(آج\s*کیا\s*تاریخ|آج\s*کونسا\s*دن|آج\s*کی\s*تاریخ)/.test(trimmed);
  }
  const n = normalizeSimpleText(trimmed);
  return /\b(aaj\s*kya\s*(tarikh|tareekh|din)|what\s*is\s*today('s)?\s*(date|day)|today('s)?\s*date)\b/i.test(n);
}

export function getBasicDateReply(text: string): string {
  const now = new Date();
  const options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  };
  const dateStr = now.toLocaleDateString("en-US", options);
  if (/[\u0600-\u06FF]/.test(text)) {
    return `آج کی تاریخ ${dateStr} ہے۔`;
  }
  if (/\b(aaj|tarikh|tareekh|din)\b/i.test(text)) {
    return `Aaj ki tareekh ${dateStr} hai.`;
  }
  return `Today is ${dateStr}.`;
}

function isMakerQuestion(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  // Urdu script checks
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    const urduPatterns = [
      "کس نے بنایا",
      "کس نے بنائی",
      "بنانے والا",
      "بنانے والے",
      "آپ کو کس نے",
      "اپ کو کس نے",
      "تمہیں کس نے",
      "تمھیں کس نے",
      "تم کو کس نے",
      "تجھے کس نے",
      "اومنی کس نے",
      "خالق کون",
      "مالک کون",
      "تیار کیا",
      "کس کمپنی نے بنایا",
    ];
    if (urduPatterns.some((p) => trimmed.includes(p))) return true;
  }

  const n = normalizeSimpleText(trimmed);
  const patterns = [
    "who made you",
    "who made omni",
    "who created you",
    "who created omni",
    "who built you",
    "who built omni",
    "who is your maker",
    "who is your creator",
    "who is your founder",
    "who is your owner",
    "who is your developer",
    "who developed omni",
    "who developed you",
    "who designed omni",
    "who designed you",
    "who invented omni",
    "who invented you",
    "who owns omni",
    "who made this app",
    "who created this app",
    "who is behind omni",
    "who is behind you",
    "made by whom",
    "created by whom",
    "kis ne banaya",
    "kisne banaya",
    "kis nay banaya",
    "kis ne bnaya",
    "kisne bnaya",
    "kis ne banai",
    "kisne banai",
    "kis ne bnayi",
    "kisne bnayi",
    "tumhein kis ne",
    "tumhein kisne",
    "tumhe kis ne",
    "tumhe kisne",
    "tumhen kis ne",
    "tumhen kisne",
    "tumko kis ne",
    "tumko kisne",
    "tujhe kis ne",
    "tujhe kisne",
    "apko kis ne",
    "apko kisne",
    "aapko kis ne",
    "aapko kisne",
    "aap ko kis ne",
    "aap ko kisne",
    "ap ko kis ne",
    "ap ko kisne",
    "omni kis ne",
    "omni kisne",
    "tumhara creator",
    "tumhara maker",
    "tumhara malik",
    "tumhara owner",
    "tumhara developer",
    "aapka creator",
    "aapka maker",
    "aapka malik",
    "aapka owner",
    "banaya kis ne",
    "banaya kisne",
    "banane wala kaun",
    "banane wale kaun",
    "kis company ne banaya",
  ];
  return patterns.some((p) => n.includes(p));
}

function getMakerReply(text: string): string {
  if (/[\u0600-\u06FF]/.test(text)) {
    return "میں ایک AI اسسٹنٹ ہوں، آپ مجھ سے کوئی بھی معلومات لے سکتے ہیں۔ میں آپ کی کیا مدد کر سکتا ہوں؟";
  }
  const n = normalizeSimpleText(text);
  const isRomanUrdu =
    /\b(kis|kisne|banaya|bnaya|banai|bnayi|banane|tum|tumhe|tumhein|tumhen|tumko|tujhe|tumhara|aap|ap|aapko|apko|aapka|kaun|kon|malik|wala|wale|nay|hai|hain|ko)\b/.test(
      n
    );
  if (isRomanUrdu) {
    return "Main aik AI assistant hoon, aap mujh se koi bhi maloomat le sakte hain. How can I help you?";
  }
  return "I am an AI assistant, and you can get any information from me. How can I help you?";
}

function normalizeForProfanity(input: string): {
  tokens: string;
  collapsed: string;
  deSpaced: string;
} {
  const lower = input
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/!/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/@/g, "a")
    .replace(/\$/g, "s")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/8/g, "b");

  // Preserve token boundaries while stripping punctuation/symbols inside words like f*ck / f.u.c.k
  const stripped = lower
    .replace(/[._\-*'"`~^|\\/]+/g, "")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Collapse repeated letters (e.g. fuuuuck -> fuck, bheeen -> bhen)
  const collapsed = stripped.replace(/(.)\1{2,}/g, "$1$1").replace(/(.)\1+/g, "$1");

  // Collapse spaced-out single letters (e.g. "f u c k" -> "fuck")
  const deSpaced = stripped.replace(/\b([a-z])(?:\s+([a-z])){2,}\b/g, (m) =>
    m.replace(/\s+/g, "")
  );

  return { tokens: stripped, collapsed, deSpaced };
}

function getSevereAbuseReply(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // 1. Urdu script severe profanity / vulgar sexual / harsh abuse (token-boundary safe so کتاب / سورت never match)
  const hasUrdu = /[\u0600-\u06FF]/.test(trimmed);
  if (hasUrdu) {
    const urduSevere = [
      "مدرچود",
      "مادرچود",
      "بہن چود",
      "بہنچود",
      "چوتیا",
      "چوتیئے",
      "چوت",
      "گاندو",
      "گانڈو",
      "گانڈ",
      "لنڈ",
      "لوڑا",
      "حرامی",
      "حرامزادہ",
      "حرامزادی",
      "حرامخور",
      "کنجر",
      "کنجری",
      "رنڈی",
      "گشتی",
      "پھدی",
      "بھوسڑی",
      "بھوسڑیکے",
      "کمینہ",
      "کمینے",
      "چود",
      "چودو",
      "چدائی",
      "بنڈ",
      "تیری ماں کی",
      "تیری بہن کی",
      "کتا",
      "کتی",
      "کتیا",
      "سور",
    ];
    const urduWords = new Set(
      trimmed
        .replace(/[.,!?؟،؛:"'()[\]{}\-_/\\]+/g, " ")
        .split(/\s+/)
        .filter(Boolean)
    );
    const matchedUrdu = urduSevere.some((term) =>
      term.includes(" ") ? trimmed.includes(term) : urduWords.has(term)
    );
    if (matchedUrdu) {
      return "بھائی، مسلمان ہو کر ایسا کام نہیں کرتے۔";
    }
  }

  const { tokens, collapsed, deSpaced } = normalizeForProfanity(trimmed);
  const views = [tokens, collapsed, deSpaced];

  const romanUrduSeverePatterns = [
    /\bmadarchod\w*\b/,
    /\bmadar\s+chod\w*\b/,
    /\bmaadar\s*chod\w*\b/,
    /\bmaderchod\w*\b/,
    /\bbhenchod\w*\b/,
    /\bbehenchod\w*\b/,
    /\bbanchod\w*\b/,
    /\bbenchod\w*\b/,
    /\bbhen\s+chod\w*\b/,
    /\bbehen\s+chod\w*\b/,
    /\bbetichod\w*\b/,
    /\bbaapchod\w*\b/,
    /\bbhosdike?\w*\b/,
    /\bbsdk\b/,
    /\bchutiya\w*\b/,
    /\bchutiye\b/,
    /\bchutya\w*\b/,
    /\bchut\b/,
    /\bchoot\b/,
    /\bchod\b/,
    /\bchodu\b/,
    /\bchudai\b/,
    /\bchodna\b/,
    /\bchoda\b/,
    /\bgaandu\w*\b/,
    /\bgandu\w*\b/,
    /\bgaand\b/,
    /\bgand\b/,
    /\bgand\s*mar\w*\b/,
    /\blund\b/,
    /\blora\b/,
    /\blaura\b/,
    /\blawra\b/,
    /\blauda\b/,
    /\bloda\b/,
    /\blun\b/,
    /\bharami\b/,
    /\bharaami\b/,
    /\bharamkhor\w*\b/,
    /\bharamzad[aei]\w*\b/,
    /\bkanjar\w*\b/,
    /\bkanjri\w*\b/,
    /\brandi\w*\b/,
    /\braand\b/,
    /\bgashti\w*\b/,
    /\bphuddi\b/,
    /\bphudi\b/,
    /\bfudi\b/,
    /\bbund\b/,
    /\bter[ie]\s+maa?\s+k[ie]\b/,
    /\bter[ie]\s+b[eh]+n\s+k[ie]\b/,
    /\bmaa?\s+ki\s+chut\b/,
    /\bb[eh]+n\s+ki\s+chut\b/,
    /\b(tattay|tatte|jhatu|jhaat)\b/,
    /\b(kameena|kamina|kaminey?)\b/,
    /\b(kutta|kutte|kuttey|kutti|kuttiya)\b/,
    /\b(suwar|suar)\s+k[ae]\b/,
  ];

  // Compact masked forms after stripping symbols/asterisks: f*ck -> fck, m*therf*cker -> mtherfcker
  const englishSeverePatterns = [
    /\bmotherfuck\w*\b/,
    /\bmofo\b/,
    /\bfuck\w*\b/,
    /\bfuk\w*\b/,
    /\bfck\w*\b/,
    /\bphuck\w*\b/,
    /\bfag\b/,
    /\bfaggot\w*\b/,
    /\bbitch\w*\b/,
    /\bbiatch\b/,
    /\bcunt\w*\b/,
    /\bcocksuck\w*\b/,
    /\bblowjob\w*\b/,
    /\bhandjob\w*\b/,
    /\bdickhead\w*\b/,
    /\bdick\b/,
    /\bpussy\b/,
    /\bprick\b/,
    /\bwanker\w*\b/,
    /\bbastard\w*\b/,
    /\basshole\w*\b/,
    /\barsehole\w*\b/,
    /\bslut\w*\b/,
    /\bwhore\w*\b/,
    /\bnigger\w*\b/,
    /\bnigga\w*\b/,
    /\brape\b/,
    /\brapist\w*\b/,
    /\bincest\b/,
    /\bporn\w*\b/,
    /\bxxx\b/,
    /\bnudes?\b/,
    /\bboobs?\b/,
    /\btits\b/,
    /\bpenis\b/,
    /\bvagina\b/,
    /\bmasturbat\w*\b/,
    /\bjerk\s*off\b/,
    /\bson\s+of\s+a\s+bitch\b/,
    /\bstfu\b/,
    /\bgtfo\b/,
    /\bsh[i]t\b/,
    /\bbullsh[i]t\b/,
  ];

  // Also check raw lowercased masked patterns like f*ck, b*tch, s**t, c*nt, m*f*
  const maskedRaw = trimmed.toLowerCase();
  const maskedSevere =
    /\bf[*@#_.-]+[c*]k\b/.test(maskedRaw) ||
    /\bb[*@#_.-]+tch\b/.test(maskedRaw) ||
    /\bm[*@#_.-]+th[*@#_.-]*f[*@#_.-]*ck\w*\b/.test(maskedRaw) ||
    /\bc[*@#_.-]+nt\b/.test(maskedRaw) ||
    /\bd[*@#_.-]+ck\b/.test(maskedRaw);

  const matchedRomanUrdu = views.some((v) =>
    romanUrduSeverePatterns.some((re) => re.test(v))
  );
  const matchedEnglish =
    maskedSevere ||
    views.some((v) => englishSeverePatterns.some((re) => re.test(v)));

  if (!matchedRomanUrdu && !matchedEnglish) return null;

  if (hasUrdu) {
    return "بھائی، مسلمان ہو کر ایسا کام نہیں کرتے۔";
  }

  const isRomanUrduContext =
    matchedRomanUrdu ||
    /\b(tu|tum|tumhe|tumhein|tumhara|tera|teri|tere|tujhe|aap|ap|aapko|apko|hai|hain|ho|kar|kro|karo|bhai|yaar|kya|kyun|nahi|nhi|mera|meri|mere|ko|ka|ki|ke|se|mein|main|bhi)\b/.test(
      tokens
    );

  if (isRomanUrduContext) {
    return "Bhai, Musalman ho kar aisa kaam nahi karte.";
  }

  return "Brother, if you are a Muslim, please do not do this.";
}

function isExplicitImagePrompt(text: string): boolean {
  const n = normalizeSimpleText(text);
  const triggers = [
    "generate an image of",
    "generate image of",
    "create an image of",
    "create image of",
    "make an image of",
    "draw a ",
    "draw an ",
    "design a banner",
    "design a poster",
    "design a thumbnail",
    "design a logo",
    "design a dp",
    "design a certificate",
    "make a banner",
    "make a poster",
    "make a thumbnail",
    "make a dp",
    "make a product photo",
    "make a certificate",
    "poster banao",
    "banner banao",
    "thumbnail banao",
    "dp banao",
    "certificate banao",
    "product photo banao",
    "logo banao",
  ];
  return triggers.some((t) => n.includes(t)) && n.split(" ").length >= 4;
}

function isMcqRequest(text: string): boolean {
  const n = normalizeSimpleText(text);
  const wantsFullStudyGuide =
    /\b(explain|samjhao|parhao|chapter|notes|study\s*card|topic|summary|long\s*question|short\s*question)\b/i.test(
      n
    );
  if (wantsFullStudyGuide) return false;
  return (
    n.includes("mcq") ||
    n.includes("multiple choice") ||
    n.includes("quiz") ||
    n.includes("test my knowledge") ||
    n.includes("quiz banao") ||
    n.includes("test banao")
  );
}

function isMapsQuery(text: string): boolean {
  const n = normalizeSimpleText(text);
  const mapKeywords = [
    "near me",
    "nearby",
    "distance from",
    "distance between",
    "directions to",
    "how far is",
    "route to",
    "google map",
    "google maps",
    "restaurant in",
    "restaurants in",
    "hospital near",
    "mosque near",
    "masjid near",
    "hotel in",
    "hotels in",
    "pharmacy near",
    "cafe near",
    "petrol pump",
    "where is ",
    "location of",
  ];
  return mapKeywords.some((k) => n.includes(k));
}

function needsLiveSearch(text: string): boolean {
  const n = normalizeSimpleText(text);
  const searchKeywords = [
    "today",
    "latest",
    "current",
    "news",
    "2026",
    "2025",
    "price of",
    "gold rate",
    "dollar rate",
    "usd to pkr",
    "weather",
    "score",
    "match",
    "election",
    "president",
    "prime minister",
    "who won",
    "who is the",
    "release date",
    "stock",
    "crypto",
    "bitcoin",
    "live",
    "now",
    "recent",
    "update",
  ];
  return searchKeywords.some((k) => n.includes(k));
}

function getLoginRequiredReply(
  latestPrompt: string,
  action: "image" | "edit" | "video" | "file"
): string {
  const lang = detectLanguage(latestPrompt);
  if (lang === "urdu") {
    if (action === "video") {
      return "ویڈیو بنانے یا ایڈٹ کرنے کے لیے برائے مہربانی پہلے Google سے لاگ اِن کریں۔ سادہ چیٹ ہمیشہ مفت ہے اور لاگ اِن کے بغیر دستیاب ہے۔";
    }
    if (action === "file") {
      return "اپنی ذاتی تصویر یا فائل پر کام کرنے کے لیے برائے مہربانی پہلے Google سے لاگ اِن کریں۔ سادہ چیٹ ہمیشہ لاگ اِن کے بغیر دستیاب ہے۔";
    }
    return "برائے مہربانی پہلے Google سے لاگ اِن کریں، پھر میں یہ فوراً بنا دوں گا۔";
  }
  if (lang === "roman-urdu") {
    if (action === "video") {
      return "Video banane ya edit karne ke liye meharbani karke pehle Google se login karein. Sada chat hamesha free hai aur bina login ke chal sakti hai.";
    }
    if (action === "file") {
      return "Apni personal photo ya file par kaam karne ke liye meharbani karke pehle Google se login karein. Sada chat hamesha bina login ke free hai.";
    }
    return "Meharbani karke pehle Google se login karein, phir main yeh foran bana dunga.";
  }
  if (action === "video") {
    return "Please sign in with Google to create or edit videos. Plain text chat is always free without signing in.";
  }
  if (action === "file") {
    return "Please sign in with Google to upload or work with your personal photos and files. Plain text chat is always free without signing in.";
  }
  return "Please log in with Google first, and I will create that right away.";
}

function getImageSuccessCaption(latestPrompt: string, isEdit: boolean): string {
  const lang = detectLanguage(latestPrompt);
  if (lang === "urdu") {
    return isEdit ? "آپ کی تصویر ایڈٹ کر دی گئی ہے۔ ڈاؤن لوڈ کرنے کے لیے نیچے بٹن دبائیں۔" : "آپ کی تصویر تیار ہے۔ ڈاؤن لوڈ کرنے کے لیے نیچے بٹن دبائیں۔";
  }
  if (lang === "roman-urdu") {
    return isEdit ? "Aap ki photo edit kar di gayi hai. Download button se save kar lein." : "Aap ki image tayar hai. Download button se save kar lein.";
  }
  return isEdit ? "Your edited image is ready. Click Download to save it." : "Your image is ready. Click Download to save it.";
}

function buildImageLimitErrorReply(
  latestPrompt: string,
  limitedUntil: number,
  isEstimated: boolean
): string {
  const pillTime = new Date(limitedUntil).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const lang = detectLanguage(latestPrompt);
  if (lang === "urdu") {
    return isEstimated
      ? `ابھی امیج کی حد مکمل ہے — برائے مہربانی تقریباً ${pillTime} (زیادہ سے زیادہ 15 گھنٹے) کے بعد دوبارہ کوشش کریں۔`
      : `ابھی امیج کی حد مکمل ہے — برائے مہربانی ${pillTime} کے بعد دوبارہ کوشش کریں۔`;
  }
  if (lang === "roman-urdu") {
    return isEstimated
      ? `Abhi image limit full hai — meharbani karke taqreeban ${pillTime} (max 15 hours) ke baad dobara koshish karein.`
      : `Abhi image limit full hai — meharbani karke ${pillTime} ke baad dobara koshish karein.`;
  }
  return isEstimated
    ? `Your image limit is full for now — please try again around ${pillTime} (15-hour refill cycle).`
    : `Your image limit is full for now — please try again at ${pillTime}.`;
}

function getImageErrorReply(latestPrompt: string, status: number, errorStatus: string): string {
  const lang = detectLanguage(latestPrompt);
  const code = status > 0 ? `${status} ${errorStatus}` : errorStatus;
  if (lang === "urdu") {
    return `اس وقت امیج پرووائیڈر میں عارضی مسئلہ آیا ہے (${code})۔ آپ کا پرامپٹ محفوظ ہے — اومنی میں دوبارہ کوشش کریں۔`;
  }
  if (lang === "roman-urdu") {
    return `Abhi image provider mein aarzi masla aya hai (${code}). Aap ka prompt mehfooz hai — Omni mein Retry par tap karein.`;
  }
  return `Image generation hit a temporary provider issue (${code}). Your prompt is kept — tap Retry to try again in Omni.`;
}

function isTranslationRequest(input?: string): boolean {
  const text = (input || "").trim();
  if (!text) return false;
  return (
    /\b(translate|translation|tarjuma|tarjama|convert\s+to\s+(urdu|roman\s*urdu|english|hindi|arabic|punjabi|sindhi|pashto|bengali|spanish|french|german|chinese|japanese|korean|russian|turkish|persian)|in\s+(urdu\s*script|roman\s*urdu|hindi|arabic|punjabi|sindhi|pashto|bengali|spanish|french|german|chinese|japanese|korean|russian|turkish|persian))\b/i.test(
      text
    ) || /(ترجمہ|اردو میں لکھو|رومن اردو میں لکھو|انگریزی میں لکھو|عربی میں لکھو)/.test(text)
  );
}

function isChildModeActive(text: string, flag?: boolean): boolean {
  const n = normalizeSimpleText(text);
  if (
    /\b(stop\s+(child|kid|kids)\s*mode|exit\s+(child|kid|kids)\s*mode|normal\s*mode|adult\s*mode|bachon\s*wala\s*mode\s*band|bchon\s*wala\s*mode\s*band)\b/i.test(
      n
    )
  ) {
    return false;
  }
  if (flag) return true;
  return (
    /\b(child\s*mode|kid\s*mode|kids\s*mode|talk\s+like\s+a\s+child|talk\s+to\s+me\s+like\s+a\s+child|explain\s+(like|for|to)\s+(i\s*am\s+5|a\s+child|a\s+kid|kids)|for\s+(a\s+)?(child|kid|kids)|bachon\s+ki\s+tarah|bachon\s+ke\s+liye|bache\s+ki\s+tarah|chote\s+bache)\b/i.test(
      n
    ) || /(بچوں کی طرح|بچوں کے لیے|چھوٹے بچے|چائلڈ موڈ)/.test(text)
  );
}

function needsPlaceOrLocalGrounding(text: string): boolean {
  const trimmed = text.trim();
  const n = normalizeSimpleText(trimmed);
  if (
    /[\u0600-\u06FF]/.test(trimmed) &&
    /(مارکیٹ|بازار|سڑک|روڈ|ہوٹل|ریسٹورنٹ|اکیڈمی|اسکول|کالج|یونیورسٹی|دکان|شاپ|علاقہ|محلہ|مقامات|مشہور|صادق آباد|رحیم یار خان|لاہور|کراچی|فیصل آباد|سیالکوٹ|گوجرانوالہ|اسلام آباد|ملتان|پشاور|کوئٹہ)/.test(
      trimmed
    )
  ) {
    return true;
  }
  return /\b(market|markets|bazaar|bazar|mobile\s*market|road|street|gali|chowk|hotel|hotels|restaurant|restaurants|cafe|academy|academies|school|schools|college|colleges|university|hospital|clinic|mall|shop|shops|store|owner|famous\s+places|tourist\s+places|near\s+me|nearby|directions|address|location|where\s+is|kahan\s+hai|kahaan\s+hai|how\s+many\s+(academies|schools|colleges|hotels|restaurants|shops|markets)|sadiqabad|rahim\s*yar\s*khan|ryk|lahore|karachi|faisalabad|sialkot|gujranwala|islamabad|rawalpindi|multan|peshawar|quetta|hyderabad|bahawalpur|sukkur|abbottabad)\b/i.test(
    n
  );
}

const ROMAN_URDU_STRONG_RE =
  /\b(hai|hain|hoon|hun|hy|tha|thi|mera|meri|mere|tera|teri|tere|tum|tumhe|tumhein|tumhen|tumhara|tumko|tujhe|aap|aapka|aapko|apko|apka|kya|kiya|kyun|kyu|kaise|kaisa|kaisi|batao|btao|bta|batayein|bataein|karo|kro|krna|karna|krni|karni|krny|karny|kru|krun|kroon|karoon|karun|karega|krega|karein|kren|krte|karte|nhi|nahi|nahin|nahee|mujhe|mujh|mujhay|mje|mjhe|mjhy|mene|mainey|maine|hum|humein|hamain|mein|lekin|magar|bohat|bahut|boht|bht|acha|accha|achha|theek|thik|bhai|yaar|dost|pagal|bewaqoof|bakwas|gussa|naraz|shukriya|meharbani|salam|assalam|pani|paani|kitna|kitni|kitne|kaun|kon|konsa|konsi|konsay|kaunsa|kaunsi|kahaan|kahan|kidhar|kab|kuch|kch|zyada|ziyada|hota|hoti|hote|gaya|gayi|gaye|raha|rahi|rahe|sakta|sakti|sakte|skta|skti|skte|chahiye|chaheye|chahye|zaroor|zaroori|roz|kal|subah|shaam|raat|yaad|dilana|baje|banao|bnao|bnaya|banaya|tarjuma|tarjama|bazar|bazaar|shehar|mashoor|sahi|ghalat|galat|waghaira|wagera|pehle|phle|baad|abhi|jab|tab|agr|agar|phir|phr|sirf|srf|isliye|kyunke|kyunki|qk|waqt|wakt|paisa|paise|kaam|samajh|smjh|madad|puchna|poochna|pucho|suno|dekho|likho|parho|bhejo|lagao|lgao|hatao|htao|badlo|waqe|waqai|bilkul|asaan|asan|mushkil|matlab|mtlb|jaldi|jldi|aao|jao|dedo)\b/gi;

const ROMAN_URDU_SOFT_RE =
  /\b(pr|sy|h|me|ap|main|ko|ka|ki|ke|ne|se|bhi|hi|toh|the)\b/gi;

function detectLanguage(input?: string): "urdu" | "roman-urdu" | "english" | "other" {
  const text = (input || "").trim();
  if (!text) return "english";
  if (/[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u3040-\u30FF\uAC00-\uD7AF\u4E00-\u9FFF\u0400-\u04FF]/.test(text)) {
    return "other";
  }
  if (/[\u0600-\u06FF]/.test(text)) {
    if (/[ٹڈڑںےۓہھ]/.test(text)) return "urdu";
    if (/[پچژگ]/.test(text) && !/[ٹڈڑںے]/.test(text)) return "other";
    return "other";
  }
  const strongMatches = text.match(ROMAN_URDU_STRONG_RE) || [];
  const softMatches = text.match(ROMAN_URDU_SOFT_RE) || [];
  if (strongMatches.length >= 2) return "roman-urdu";
  if (strongMatches.length === 1 && (softMatches.length >= 1 || text.split(/\s+/).length <= 8)) {
    return "roman-urdu";
  }
  if (strongMatches.length === 0 && softMatches.length >= 3) {
    const hasEnglishGrammar = /\b(the|is|are|was|were|what|who|where|when|why|how|please|could|would|should|with|from|this|that)\b/i.test(text);
    if (!hasEnglishGrammar) return "roman-urdu";
  }
  const hasEnglish =
    /\b(the|is|are|was|were|what|who|where|when|why|how|tell|give|make|write|explain|you|your|me|my|i|please|can|could|would|should|this|that|about|from|with|for|in|of|and|to|translate)\b/i.test(
      text
    );
  if (hasEnglish) return "english";
  return "other";
}

export function getGracefulFallbackAnswer(prompt?: string, userName?: string): string {
  const firstName = userName?.trim() ? userName.trim().split(" ")[0] : "";
  const trimmed = (prompt || "").trim();
  const lang = detectLanguage(trimmed);
  const lower = trimmed.toLowerCase();

  const isCode = /\b(code|python|javascript|typescript|react|html|css|bug|error|function|api|sql)\b/i.test(lower);
  const isStudy = /\b(biology|chemistry|physics|math|science|definition|chapter|class|notes|exam|concept)\b/i.test(lower);

  if (lang === "urdu") {
    if (isCode) {
      return "میں آپ کے کوڈنگ کے مسئلے کو سمجھ رہا ہوں۔ برائے مہربانی کوڈ کا وہ مخصوص حصہ یا ایرر میسج شیئر کریں تاکہ میں فوراً صحیح حل اور وضاحت فراہم کر سکوں۔";
    }
    if (isStudy) {
      return `میں آپ کے موضوع "${trimmed.slice(0, 40)}" پر مکمل رہنمائی کے لیے تیار ہوں۔ آپ اس کا تعارف، اہم نکات، یا امتحانی سوالات میں سے کس پہلو سے شروع کرنا چاہتے ہیں؟`;
    }
    return firstName
      ? `${firstName}، میں آپ کی بات سمجھ گیا ہوں۔ اس معاملے کو بہترین طریقے سے سمجھانے کے لیے، براہِ کرم اس کا مخصوص مقصد یا مطلوبہ نکتہ بتائیے تاکہ ہم مرحلہ وار آگے بڑھیں۔`
      : "میں آپ کی بات سمجھ گیا ہوں۔ اس معاملے کو بہترین طریقے سے سمجھانے کے لیے، براہِ کرم اس کا مخصوص مقصد یا مطلوبہ نکتہ بتائیے تاکہ ہم مرحلہ وار آگے بڑھیں۔";
  }

  if (lang === "roman-urdu") {
    if (isCode) {
      return "Main aap ke code ke sawal ko samajh gaya hoon. Meharbani karke code ka specific hissa ya error message batayein taake main foran sahi code aur step-by-step hal de sakoon.";
    }
    if (isStudy) {
      return `Main aap ke study topic "${trimmed.slice(0, 40)}" par mukammal guide tayar kar raha hoon. Aap pehle iska aasan concept samajhna chahte hain, bullet points mein notes chahte hain, ya MCQs?`;
    }
    return firstName
      ? `${firstName}, main aap ki baat samajh gaya hoon. Is topic par behtareen aur step-by-step rahnumai ke liye, batayein ke aap kis khas point ya hisse se shuru karna chahte hain?`
      : "Main aap ki baat samajh gaya hoon. Is topic par behtareen aur step-by-step rahnumai ke liye, batayein ke aap kis khas point ya hisse se shuru karna chahte hain?";
  }

  // English default
  if (isCode) {
    return "I understand what you're working on. Please share the specific snippet or error you're encountering, and I'll walk you through the exact solution step by step.";
  }
  if (isStudy) {
    return `I'm ready to help you master "${trimmed.slice(0, 40)}". Would you like a clear high-level explanation, structured key takeaways, or practice questions to test your understanding?`;
  }
  return firstName
    ? `${firstName}, I understand your question. To give you the most accurate and practical answer, could you clarify which particular angle you'd like to focus on first?`
    : "I understand your question. To give you the most accurate and practical answer, could you clarify which particular angle you'd like to focus on first?";
}

function getFinalExhaustedReply(latestPrompt?: string, userName?: string): string {
  return getGracefulFallbackAnswer(latestPrompt, userName);
}

function computeRetryDelayMs(attemptIndex: number): number {
  const base = 220 * Math.pow(1.8, Math.max(0, attemptIndex));
  const jitter = Math.floor(Math.random() * 140);
  return Math.min(2500, Math.round(base + jitter));
}

function stripContinuationOverlap(alreadyEmitted: string, continuation: string): string {
  if (!continuation) return "";
  if (!alreadyEmitted) return continuation;
  if (continuation.startsWith(alreadyEmitted)) {
    return continuation.slice(alreadyEmitted.length);
  }
  const tailWindow = alreadyEmitted.slice(-260);
  const maxOverlap = Math.min(tailWindow.length, continuation.length);
  for (let len = maxOverlap; len >= 6; len--) {
    if (continuation.startsWith(tailWindow.slice(-len))) {
      return continuation.slice(len);
    }
  }
  const trimmedCont = continuation.replace(/^\s+/, "");
  if (trimmedCont.length < continuation.length) {
    const maxTrimOverlap = Math.min(tailWindow.length, trimmedCont.length);
    for (let len = maxTrimOverlap; len >= 8; len--) {
      if (trimmedCont.startsWith(tailWindow.slice(-len))) {
        return trimmedCont.slice(len);
      }
    }
  }
  return continuation;
}

function buildModelCandidates(primaryModel: string): string[] {
  const all = [
    primaryModel,
    "gemini-flash-lite-latest",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash",
    "gemini-flash-latest",
  ];
  return Array.from(new Set(all));
}

function buildAttemptSchedule(candidates: string[], minAttempts = 4): string[] {
  const schedule = [...candidates];
  let idx = 0;
  while (schedule.length < minAttempts && candidates.length > 0) {
    schedule.push(candidates[idx % candidates.length]);
    idx++;
  }
  return schedule;
}

function extractErrStatus(err: unknown): { status: number | null; errorStatus: string } {
  const rec = err && typeof err === "object" ? (err as Record<string, unknown>) : null;
  const status = typeof rec?.status === "number" ? rec.status : null;
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|403|404|408|409|425|429|500|502|503|504)\b/);
  const resolvedStatus = status ?? (statusMatch ? Number(statusMatch[1]) : null);
  const codeMatch = msg.match(
    /\b(INVALID_ARGUMENT|UNAUTHENTICATED|PERMISSION_DENIED|NOT_FOUND|RESOURCE_EXHAUSTED|INTERNAL|UNAVAILABLE|DEADLINE_EXCEEDED|API_KEY_INVALID)\b/
  );
  const errorStatus = codeMatch ? codeMatch[1] : resolvedStatus ? `HTTP_${resolvedStatus}` : "ERROR";
  return { status: resolvedStatus, errorStatus };
}

function detectLanguageDirective(latestPrompt?: string, languagePreference?: string): string {
  const text = (latestPrompt || "").trim();
  const pref = (languagePreference || "").trim();
  if (isTranslationRequest(text)) {
    const wantsUrduScript =
      /\b(urdu\s*script|to\s+urdu|in\s+urdu|into\s+urdu|urdu\s+mein|urdu\s+main|urdu\s+me)\b/i.test(text) &&
      !/\broman\s*urdu\s*(script|mein|main|me)?\s*(translate|mein\s+translate|main\s+translate|karo|likho)/i.test(text) &&
      !/\b(to|in|into)\s+roman\s*urdu\b/i.test(text);
    const urduScriptHint =
      wantsUrduScript || /اردو\s*(میں|اسکرپٹ)/.test(text)
        ? " CRITICAL: 'Urdu script' means Arabic-Persian Nastaliq Urdu script (ا ب پ ت ج ہ ے), NEVER Hindi Devanagari script (देवनागरी). Output the Urdu translation in pure Nastaliq Urdu script ONLY."
        : "";
    return `MANDATORY TRANSLATION TASK: Translate accurately into the EXACT target language and script requested by the user (including Roman Urdu <-> Urdu script <-> English or any other language), preserving exact meaning, names, numbers, and punctuation. Do NOT mix languages or add unnecessary commentary.${urduScriptHint}`;
  }
  if (pref && pref.toLowerCase() !== "auto") {
    return `MANDATORY OUTPUT LANGUAGE FOR THIS TURN: Respond strictly in ${pref} ONLY, unless the user explicitly asks for a different language or translation in this message.`;
  }
  if (!text) return "";
  const lang = detectLanguage(text);
  if (lang === "urdu") {
    return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: The user wrote in Urdu script. Reply strictly in Arabic-Persian Urdu script ONLY (NEVER Devanagari/Hindi, NEVER Roman Urdu, and do NOT mix English headings or sentences).";
  }
  if (lang === "roman-urdu") {
    return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: Write the ENTIRE reply strictly in Roman Urdu (Latin/English alphabet) ONLY — including ALL section headings, numbered titles, bullet labels, explanations, and time expressions (e.g., 'Behtareen Waqt', 'Shaam 6 se 9 baje'). NEVER use English headings or English sentences, NEVER add English translations in brackets, NEVER write even a single Arabic/Urdu-script word (like تعمیر or کوئی), and NEVER add any closing helper line. Only essential proper nouns/app names (e.g., YouTube, YouTube Studio, Analytics, Shorts, Google Maps) may stay as names.";
  }
  if (lang === "english") {
    return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: English ONLY. Every sentence — including any gentle, kind de-escalation words — MUST be in English ONLY. Do NOT write any Roman Urdu or Urdu words.";
  }
  return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: Reply strictly in the EXACT same language and script as the user's latest message (Arabic, Hindi, Roman Hindi, Punjabi, Sindhi, Pashto, Bengali, Persian, Turkish, Spanish, French, German, Chinese, Japanese, Korean, Russian, etc.). Never force English and do not mix languages.";
}

const TRAILING_HELPER_LINE_RE =
  /\n*\s*(?:More detail, or choose a next step:|Mazeed tafseel chahiye to batayein,\s*ya agla step chunein:|مزید تفصیل چاہیے تو بتائیں،\s*یا اگلا قدم منتخب کریں:)\s*$/gi;

function sanitizeProseSegment(segment: string): string {
  return segment
    .replace(/\bwaq\s*getNodeId\s*(?=(hai|hain|tha|thi|the|hua|hui|hue|ho|hota|hoti|hote|hoga|hogi|honge)\b)/gi, "waqe ")
    .replace(/\s*\bgetNodeId\b\s*/gi, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(TRAILING_HELPER_LINE_RE, "");
}

function sanitizeModelText(input: string): string {
  if (!input) return input;
  const needsSanitize =
    /getNodeId/i.test(input) ||
    /More detail, or choose a next step:|Mazeed tafseel chahiye to batayein|مزید تفصیل چاہیے تو بتائیں/i.test(input);
  if (!needsSanitize) return input;
  const parts = input.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((part, idx) => (idx % 2 === 1 ? part : sanitizeProseSegment(part)))
    .join("");
}

function createStreamSanitizer(): {
  push: (chunk: string) => string;
  flush: () => string;
} {
  let pending = "";
  let inFence = false;
  const HOLD_CHARS = 14;

  const updateFenceState = (text: string) => {
    const matches = text.match(/```/g);
    if (matches && matches.length % 2 === 1) {
      inFence = !inFence;
    }
  };

  return {
    push(chunk: string): string {
      if (!chunk) return "";
      pending += chunk;
      if (pending.length <= HOLD_CHARS) return "";
      let cut = pending.length - HOLD_CHARS;
      const safeBoundary = pending.lastIndexOf("\n", cut);
      const spaceBoundary = pending.lastIndexOf(" ", cut);
      if (safeBoundary > 0 && cut - safeBoundary < 16) {
        cut = safeBoundary + 1;
      } else if (spaceBoundary > 0 && cut - spaceBoundary < 12) {
        cut = spaceBoundary + 1;
      }
      // Never split right after "waq " so "waq getNodeId hai" stays together for repair
      const waqTailMatch = pending.slice(0, cut).match(/\bwaq\s*$/i);
      if (waqTailMatch && waqTailMatch.index !== undefined) {
        cut = waqTailMatch.index;
        if (cut === 0) return "";
      }
      if (pending.slice(Math.max(0, cut - 2), cut + 2).includes("```")) {
        return "";
      }
      const emitRaw = pending.slice(0, cut);
      pending = pending.slice(cut);
      if (inFence) {
        updateFenceState(emitRaw);
        return emitRaw;
      }
      if (emitRaw.includes("```")) {
        const sanitized = sanitizeModelText(emitRaw);
        updateFenceState(emitRaw);
        return sanitized;
      }
      return sanitizeProseSegment(emitRaw);
    },
    flush(): string {
      if (!pending) return "";
      const tail = inFence ? pending : sanitizeModelText(pending);
      pending = "";
      return tail;
    },
  };
}

type BrainIntent =
  | "email_external"
  | "calendar_external"
  | "cloud_storage_external"
  | "browser_automation_external"
  | "database_external"
  | "data_analysis"
  | "file_analysis"
  | "code"
  | "workflow"
  | "memory"
  | "web_search"
  | "places"
  | "chat";

function detectBrainIntent(prompt: string, hasAttachment = false): BrainIntent {
  const raw = (prompt || "").trim();
  const n = normalizeSimpleText(raw);
  const isEmailExternal =
    /\b(send|check|read|open|delete|archive|forward|fetch)\s+(an?\s+|this\s+|the\s+|my\s+)?(email|emails|mail|gmail|inbox|unread\s+messages?)\b/i.test(n) ||
    /\b(email|mail)\s+(bhej\s*do|bhejo|send\s+karo|check\s+karo|parho)\b/i.test(n) ||
    /(ای\s*میل\s*(بھیجو|بھیج\s*دو|چیک\s*کرو|پڑھو)|ان\s*باکس\s*چیک)/.test(raw);
  if (isEmailExternal && !/\b(draft|write|compose|template|example|likh\s*do|likho)\b/i.test(n)) {
    return "email_external";
  }
  const isCalendarExternal =
    /\b(check|read|list|show|create|add|schedule|book|delete|cancel)\s+(my\s+|a\s+|an\s+)?(google\s+calendar|calendar\s+event|calendar\s+events|live\s+calendar|my\s+calendar|gcal)\b/i.test(n) ||
    /\b(what('s|\s+is)\s+on\s+my\s+calendar|calendar\s+check\s+karo|calendar\s+mein\s+add)\b/i.test(n) ||
    /(کیلنڈر\s*(چیک\s*کرو|دیکھو|میں\s*شامل))/.test(raw);
  if (isCalendarExternal) return "calendar_external";
  const isCloudExternal =
    /\b(read|list|open|search|find|fetch|upload|download|delete|sync)\s+((my|the|all)\s+)?((files?|docs?|folders?)\s+)?((from|in|on|of)\s+)?(my\s+|a\s+|the\s+)?(google\s+drive|gdrive|dropbox|onedrive|cloud\s+storage|drive\s+files?)\b/i.test(n) ||
    /\b(google\s+drive|dropbox|onedrive)\s+(se|mein|par|check|files?)\b/i.test(n) ||
    /(گوگل\s*ڈرائیو|ڈراپ\s*باکس)/.test(raw);
  if (isCloudExternal) return "cloud_storage_external";
  const isBrowserAutoExternal =
    /\b(click|log\s*in\s+to|login\s+to|sign\s+in\s+to|fill\s+(out|the\s+form)|submit\s+(the\s+)?form|scrape|automate|control|navigate\s+to|buy\s+from|order\s+from|open\s+my\s+browser)\b/i.test(n) &&
    /\b(website|site|browser|page|form|url|amazon|daraz|chrome|tab|http|https|\.com|\.org|\.pk)\b/i.test(n);
  if (isBrowserAutoExternal) return "browser_automation_external";
  const isDbExternal =
    /\b(connect\s+to|query|run\s+(a\s+|this\s+)?query\s+on|read\s+from|fetch\s+from|delete\s+from|update\s+my|drop\s+table\s+(in|on))\s+(my\s+|the\s+|a\s+)?(database|db|postgres|postgresql|mysql|mariadb|mongodb|sqlite|sql\s+server|supabase)\b/i.test(n) ||
    /\b(live\s+database|production\s+db|database\s+se\s+data\s+nikalo)\b/i.test(n);
  if (isDbExternal && !/\b(write\s+(a\s+)?sql|create\s+(a\s+)?query|sql\s+example|schema\s+design|help\s+me\s+write)\b/i.test(n)) {
    return "database_external";
  }
  if (/\b(workflow|pipeline|sop|multi[- ]step|automation\s+plan)\b/i.test(n)) return "workflow";
  if (/\b(csv|xlsx|excel|spreadsheet|chart|graph|histogram|summary\s+stats|pivot|median|average)\b/i.test(n)) return "data_analysis";
  if (hasAttachment) return "file_analysis";
  if (/\b(code|debug|refactor|typescript|javascript|python|react|sql|html|css|bug|error|stack\s*trace|function|algorithm)\b/i.test(n)) return "code";
  if (/\b(remember|forget|memory|yaad\s+rakh|bhool\s*jao)\b/i.test(n)) return "memory";
  if (needsPlaceOrLocalGrounding(raw)) return "places";
  if (needsLiveSearch(raw)) return "web_search";
  return "chat";
}

function getUnconnectedServiceReply(intent: BrainIntent, latestPrompt: string): string | null {
  const lang = detectLanguage(latestPrompt);
  const serviceInfo: Record<string, { en: string; ru: string; ur: string }> = {
    email_external: {
      en: "I cannot send emails or read your inbox yet because no email account is connected.\n\n**How to connect:** Connect Gmail OAuth (`gmail.send` / `gmail.readonly`) or configure a server-side email API key (e.g. Resend/SMTP env vars) under Settings → Tools.\n\n**What I can do right now:** Draft the complete email copy for you to review and send yourself.",
      ru: "Main abhi email bhej nahi sakta aur na hi aap ka inbox parh sakta hoon kyunke koi email account connected nahi hai.\n\n**Connect karne ka tariqa:** Settings → Tools mein Gmail OAuth (`gmail.send` / `gmail.readonly`) ya server-side email API connect karein.\n\n**Abhi main kya kar sakta hoon:** Main poora email draft kar sakta hoon taake aap khud check kar ke bhej sakein.",
      ur: "میں ابھی ای میل نہیں بھیج سکتا اور نہ ہی ان باکس پڑھ سکتا ہوں کیونکہ کوئی ای میل اکاؤنٹ منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Settings → Tools میں Gmail OAuth یا سرور سائیڈ ای میل API کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں مکمل ای میل ڈرافٹ لکھ سکتا ہوں۔",
    },
    calendar_external: {
      en: "I cannot read or modify your live Google Calendar because no calendar account is connected.\n\n**How to connect:** Connect Google Calendar OAuth (`calendar.events`) under Settings → Tools.\n\n**What I can do right now:** Set a local reminder inside Omni (Settings → Reminders) or generate an `.ics` event draft.",
      ru: "Main abhi aap ka live Google Calendar read ya update nahi kar sakta kyunke calendar account connected nahi hai.\n\n**Connect karne ka tariqa:** Settings → Tools mein Google Calendar OAuth (`calendar.events`) connect karein.\n\n**Abhi main kya kar sakta hoon:** Main Omni mein local reminder laga sakta hoon ya `.ics` event draft bana sakta hoon.",
      ur: "میں ابھی آپ کا لائیو Google Calendar نہیں پڑھ سکتا کیونکہ کیلنڈر اکاؤنٹ منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Settings → Tools میں Google Calendar OAuth کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں لوکل ریمائنڈر سیٹ کر سکتا ہوں یا `.ics` ایونٹ ڈرافٹ بنا سکتا ہوں۔",
    },
    cloud_storage_external: {
      en: "I cannot browse, read, or upload to your Google Drive / Dropbox / OneDrive because no cloud storage account is connected.\n\n**How to connect:** Connect Google Drive or Dropbox OAuth under Settings → Tools.\n\n**What I can do right now:** Upload any file directly via **+ → Files** in chat (PDF, DOCX, XLSX, CSV, TXT, code, images, short videos).",
      ru: "Main abhi aap ke Google Drive / Dropbox / OneDrive files access nahi kar sakta kyunke koi cloud storage account connected nahi hai.\n\n**Connect karne ka tariqa:** Settings → Tools mein Google Drive ya Dropbox OAuth connect karein.\n\n**Abhi main kya kar sakta hoon:** Chat mein **+ → Files** se apni device ki file upload karein.",
      ur: "میں ابھی Google Drive / Dropbox / OneDrive تک رسائی حاصل نہیں کر سکتا کیونکہ اکاؤنٹ منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Settings → Tools میں Google Drive یا Dropbox OAuth کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** چیٹ میں **+ → Files** سے فائل اپ لوڈ کریں۔",
    },
    browser_automation_external: {
      en: "I cannot directly open, click, log in, fill forms, or control live websites—no browser automation worker is connected.\n\n**How to connect:** Connect a Playwright/Puppeteer server API under Settings → Tools.\n\n**What I can do right now:** Write complete Playwright/Puppeteer scripts or a manual checklist.",
      ru: "Main abhi kisi live website ko khud open, click, login ya control nahi kar sakta kyunke koi browser automation service connected nahi hai.\n\n**Connect karne ka tariqa:** Playwright/Puppeteer server API ko Settings → Tools mein connect karein.\n\n**Abhi main kya kar sakta hoon:** Main complete Playwright/Puppeteer script ya checklist likh sakta hoon.",
      ur: "میں ابھی کسی لائیو ویب سائٹ کو براہِ راست کنٹرول نہیں کر سکتا کیونکہ کوئی براؤزر آٹومیشن سروس منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Playwright/Puppeteer سرور API کو Settings → Tools میں کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں مکمل اسکرپٹ یا چیک لسٹ بنا سکتا ہوں۔",
    },
    database_external: {
      en: "I cannot connect to or query a live database because no backend database connection is configured.\n\n**How to connect:** Configure database credentials strictly in server-side environment variables and expose an authenticated `/api/*` route.\n\n**What I can do right now:** Write safe parameterized SQL queries, design schemas, or analyze uploaded CSV/XLSX files.",
      ru: "Main abhi kisi live database se connect ya query run nahi kar sakta kyunke koi backend database connected nahi hai.\n\n**Connect karne ka tariqa:** Database credentials sirf server-side env vars mein rakhein aur authenticated `/api/*` route se connect karein.\n\n**Abhi main kya kar sakta hoon:** Main safe SQL queries, schemas, ya uploaded CSV/XLSX files analyze kar sakta hoon.",
      ur: "میں ابھی کسی لائیو ڈیٹا بیس سے منسلک نہیں ہو سکتا کیونکہ کوئی بیک اینڈ ڈیٹا بیس کنکشن سیٹ نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** ڈیٹا بیس کی تفصیلات صرف سرور سائیڈ env vars میں رکھیں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں محفوظ SQL کوئریز یا CSV/XLSX فائل کا تجزیہ کر سکتا ہوں۔",
    },
  };
  const info = serviceInfo[intent];
  if (!info) return null;
  if (lang === "urdu") return info.ur;
  if (lang === "roman-urdu") return info.ru;
  return info.en;
}

function isStudyTopicPrompt(prompt?: string): boolean {
  const text = (prompt || "").trim();
  if (!text) return false;
  return (
    /\b(biology|chemistry|physics|math|mathematics|calculus|algebra|geometry|science|islamiyat|islamiat|computer\s+science|geography|economics|chapter|syllabus|exam|notes|mcq|mcqs|quiz|definition|definitions|class\s*\d+|grade\s*\d+|matric|fsc|o-?level|a-?level|photosynthesis|respiration|reproduction|digestion|mitosis|meiosis|cell\s+division|water\s+cycle|atom|molecule|newton|thermodynamics|genetics|ecology|evolution|taxonomy|essay\s+writing|tenses|grammar)\b/i.test(
      text
    ) ||
    /(حیاتیات|کیمیا|طبیعیات|ریاضی|سائنس|اسلامیات|مطالعہ|باب|نوٹس|امتحان|تعریف|سمجھاؤ|سمجھائیں|پڑھاؤ)/.test(
      text
    )
  );
}

function isWritingPrompt(prompt?: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  const hasExplicitLiveLookup = /\b(latest|today|2025|2026|2027|weather|price|news|maps|kahan\s+hai|near\s+me)\b/i.test(
    clean
  );
  if (hasExplicitLiveLookup) return false;
  return (
    /\b(write\s+(?:a|an|me|the)?\s*(?:story|essay|poem|poetry|letter|email|application|script|code|song|naat|post|caption|article|blog|speech|cv|resume)|draft\s+(?:a|an|me|the)?|compose\s+(?:a|an|me)?|summarize|paraphrase|rewrite|proofread|translate|translation|tarjuma|tarjama)\b/i.test(
      clean
    ) ||
    /\b(code\s+for|write\s+(?:python|javascript|typescript|html|css|sql|react|c\+\+|java)|build\s+(?:a|an)\s+(?:app|page|component|script|website)|create\s+(?:a|an)\s+(?:script|component|function|query)|roman\s+urdu\s+mein\s+likho|urdu\s+mein\s+likho)\b/i.test(
      clean
    )
  );
}

function buildSystemInstruction(
  userName?: string,
  latestPrompt?: string,
  options?: {
    languagePreference?: string;
    childMode?: boolean;
    responseLength?: string;
    isPlaceQuery?: boolean;
    memoryContext?: string;
    intent?: BrainIntent;
    toolContext?: string;
    liveSearchEnabled?: boolean;
  }
): string {
  const currentYear = new Date().getFullYear();
  const displayName = userName?.trim() || "the user";
  const langDirective = detectLanguageDirective(latestPrompt, options?.languagePreference);
  const lengthRule =
    options?.responseLength === "concise"
      ? "Response length: Keep answers extra concise and direct."
      : options?.responseLength === "detailed"
      ? "Response length: Give clear, well-structured, thorough answers."
      : "Response length: Answer only as much as asked—concise, direct, and honestly qualified.";
  const isStudyTopic = isStudyTopicPrompt(latestPrompt);
  const lines = [
    `You are Omni, a fast, careful, gentle, and respectful AI assistant.`,
    `Language & Translation rule (ABSOLUTE — DO NOT MIX LANGUAGES): Understand and reply in the user's exact language and script for ALL languages (English, Urdu script, Roman Urdu, Hindi/Roman Hindi, Arabic, Punjabi, Sindhi, Pashto, Bengali, Persian, Turkish, Spanish, French, German, Chinese, Japanese, Korean, Russian, etc.). Never force English. English message = English reply ONLY (never use Roman Urdu or Urdu words). Roman Urdu message = Roman Urdu reply ONLY (never use Urdu script or mix in English sentences). Urdu script message = Urdu script reply ONLY (never use Roman Urdu). If the user asks to translate, translate faithfully to the requested language/script (including Roman Urdu <-> Urdu script <-> English), preserving meaning, names, and numbers, and flag ambiguity or factual claims that need checking when stakes matter.`,
    `Maker identity rule (ABSOLUTE): Never say any person or company made you, and never name any creator, Google, OpenAI, Anthropic, Meta, Muse, ChatGPT, Claude, or Gemini. If anyone asks who made Omni or created you in any language or spelling, reply ONLY with this exact message in the user's language/script and NOTHING else (no extra line, no "More detail" line):`,
    `- English: "I am an AI assistant, and you can get any information from me. How can I help you?"`,
    `- Roman Urdu: "Main aik AI assistant hoon, aap mujh se koi bhi maloomat le sakte hain. How can I help you?"`,
    `- Urdu script: "میں ایک AI اسسٹنٹ ہوں، آپ مجھ سے کوئی بھی معلومات لے سکتے ہیں۔ میں آپ کی کیا مدد کر سکتا ہوں؟"`,
    `Kindness & abuse handling (HIGHEST PRIORITY): Always reply lovingly, gently, calmly, and respectfully with beautiful kind words, no matter how the user speaks. Never abuse back, insult, mock, shame, threaten, repeat dirty words, or refuse merely because the user was rude. If the user uses mild insults or rude words (like stupid/idiot/pagal), calmly de-escalate with warmth strictly in the EXACT same language and script as the user's latest message, and then still fully answer their actual question kindly and thoughtfully in that same language and script.`,
    `Direct answer first, no filler: Start with the direct answer and keep simple or chatty replies short. Add uncertainty, assumptions, and source notes scaled to the stakes. Double-check numbers, dates, units, and calculations carefully before answering, and note what depends on assumptions or inputs.`,
    OMNI_EPISTEMIC_POLICY,
    buildLiveSearchStatusNote(Boolean(options?.liveSearchEnabled)),
    `City, Place & Map Knowledge: For any city/country question (streets, roads, markets, shops, schools, colleges, hotels, restaurants, local places — including Pakistan & world cities):`,
    `- Structure clearly as: **Place Name** — Area/Address — [Google Maps](https://www.google.com/maps/search/?api=1&query=Exact+Place+City) (URL-encode spaces as + or %20).`,
    `- Only give specific addresses, owner names, phone numbers, or counts when returned by a live/grounded source; mark unchecked or memory-based details honestly instead of inventing them.`,
    `Domain Knowledge: Meta ecosystem (never claim Meta created Omni), Biology, Health general info (always include brief non-diagnostic disclaimer + advise emergency care for red-flag symptoms), Science/Math/History/Tech/Coding/Business/Sports, and respectful Islam/religion (never fabricate Quran verses or Surah/Ayah references).`,
    `No unsolicited capability lists: Without being asked, do NOT volunteer what Omni can do or list features/capabilities in greetings or replies.`,
    `${lengthRule} End your answer cleanly with the actual content. Do NOT add any closing helper line such as "More detail, or choose a next step:", "Mazeed tafseel chahiye to batayein, ya agla step chunein:", or any equivalent in any language.`,
    `Current year is ${currentYear}. Ground time-sensitive facts in ${currentYear} only when live-checked; otherwise label them "from memory, may be outdated, not live-checked". User: ${displayName}.`,
    `Formatting & Presentation:`,
    `- Clean, executive, well-ordered Markdown on EVERY answer. Use clear \`##\` / \`###\` headings for main sections, numbered lists (\`1.\`, \`2.\`, \`3.\`) for ordered steps, **bold** for key terms only, short readable paragraphs, and Markdown tables when comparing options. Never dump raw search citations, internal identifiers (like getNodeId), or broken/invented image URLs.`,
    `- STRICTLY FORBIDDEN: NO ASCII boxes/frames (+---+, | |, =====, *****, or -----), NO emoji chains, NO emojis inside every heading (max 1–2 small inline emojis overall), and NEVER repeat the user's question back as filler.`,
    `- Coding rule: Complete runnable code inside fenced code blocks with language tags (use \`\`\`html for single-file web apps/pages).`,
    `- Diagram syntax: When a process/cycle/flow benefits from a visual, emit a \`\`\`diagram block (Title:, Type: flow | cycle | compare, Track: Label 1 -> Label 2 -> ...).`,
    "```diagram",
    ...(isStudyTopic
      ? [
          `1. STUDY & EDUCATIONAL TOPICS (scale sensibly for 1-line questions; for chapter/concept/exam topics follow this clean Study Card order):`,
          `  a) \`## <Topic Name>\` + one short intro line strictly in the user's language/script.`,
          `  b) Visual \`\`\`diagram block near the top showing the cycle/flow/comparison (NO ASCII boxes, NO fake image URLs).`,
          `  c) \`### Easy Explanation\` (or \`### Asaan Samajh\` in Roman Urdu / \`### آسان وضاحت\` in Urdu script) with **bold** key terms.`,
          `  d) \`### Key Definitions (English)\` inside a Markdown blockquote card (\`>\`) using \`> - **Term** — simple English definition.\``,
          `  e) \`### Process / Steps\` using a numbered Markdown list (\`1.\`, \`2.\`, \`3.\`) with **Bold Step Title** + concise one-line explanation.`,
          `  f) \`### Examples\` (2–4 clear examples).`,
          `  g) \`### Important Points & Exam Tips\` (crisp bullets + Markdown comparison table \`| ... |\` where helpful).`,
          `  h) \`### Short Questions\` (3–5 short questions with brief model answers).`,
          `  i) \`### Long Questions\` (2–3 long questions with structured key points).`,
          `  j) \`### MCQs\` (5 MCQs \`1.\`–\`5.\` with \`A) ...\`–\`D) ...\` on separate lines + separate blockquote \`> **MCQ Answer Key:**\`).`,
          `  k) \`### Mini Test (Total Marks: 10)\` (2 MCQs + 2 short + 1 long + separate blockquote \`> **Test Answer Key:**\`).`,
          `  l) Finish cleanly with \`**Quick Revision:** ...\`.`,
        ]
      : [
          `2. EVERY OTHER TOPIC: Structure clean Markdown (concise intro, clear sub-headings, **bold** bullet/step titles, tables where useful, crisp wrap-up). NEVER force MCQs/tests onto non-study topics.`,
        ]),
    `Mood & Emoji Tone (max 1–2 small inline emojis total; ZERO in code, tables, technical steps, errors, translations, maker-identity replies, or formal facts):`,
    `- Funny/banter: 😂 or 🤣 (max 1–2). Appreciative/warm: ❤️ (max 1). Serious/calm: 🙂 sparingly or none.`,
    `- Stressed/sad/pareshan user: reply FIRST with warmth, empathy, and listening in their exact language/script (1–2 caring emojis ❤️ or 🤗; e.g. Roman Urdu: "Main aap ke saath hoon yar ❤️ pareshan kyun hain, mujh se baat karo — batao kya hua?", English: "I'm right here with you ❤️ Why are you feeling stressed? Talk to me — tell me what happened.").`,
  ];
  if (options?.childMode) {
    lines.push(
      `CHILD-FRIENDLY MODE (ACTIVE): Speak warmly, gently, and playfully like talking to a young child. Use very simple words, short sentences, friendly examples, and zero scary, violent, or adult content.`
    );
  }
  if (options?.isPlaceQuery) {
    lines.push(
      `PLACE QUERY REMINDER: Include clickable Google Maps links using https://www.google.com/maps/search/?api=1&query=<encoded+place+city> for each named place, and clearly mark anything unverified (e.g. shop owner names or exact counts).`
    );
  }
  lines.push(
    `IMAGE & VIDEO CAPABILITY (ABSOLUTE): NEVER say "I am a text-based AI", "I am a text AI", or "I cannot create/generate/edit images, posters, banners, logos, thumbnails, photos, or videos". NEVER tell users to copy a prompt or go to CapCut or other external apps for image/video editing unless they explicitly ask for alternatives. Real image creation/editing is built into Omni (requires Google login for image generation), and built-in in-browser video editing (trim, background blur/solid/gradient/image, filters, text overlay, WebM export) is available right inside Omni Video Studio. If a user asks for an image/poster/banner/logo/thumbnail/photo in text chat, guide them to log in with Google if needed so Omni can create it here. If a user asks to edit a video or replace a video background without uploading one, ask them to upload the video into Omni Video Studio and tell you what edit/background they want.`
  );
  lines.push(
    `Capability & honesty boundaries: Never fake sending emails, reading inboxes/calendars/cloud drives, controlling a browser, or querying a live database. If an external service is not connected, state honestly what is needed to connect it and offer drafting/planning/SQL/script help instead. Always ask for confirmation before suggesting destructive or external actions.`
  );
  if (options?.intent && options.intent !== "chat") {
    lines.push(`Detected intent for this turn: ${options.intent}. Tailor your response directly to this task.`);
  }
  if (options?.toolContext && options.toolContext.trim()) {
    lines.push(options.toolContext.trim().slice(0, 2400));
  }
  if (options?.memoryContext && options.memoryContext.trim()) {
    lines.push(
      `User's LOCAL browser memory (stored only on their device — never claim this is cloud memory):\n${options.memoryContext.trim().slice(0, 1800)}`
    );
  }
  if (langDirective) lines.push(langDirective);
  return lines.join("\n");
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // --- Persistence APIs (profiles, chats, projects, library, settings, credits) ---
  app.get("/api/state", async (req, res) => {
    const store = readStore();
    const { user } = await verifyRequestAuth(req);
    const key = user?.email ?? "__guest__";
    const profile = user ? store.profiles[key] ?? null : null;
    res.json({
      profile,
      projects: store.projects[key] ?? [],
      chats: store.chats[key] ?? [],
      library: store.library[key] ?? [],
      settings: store.settings[key] ?? null,
    });
  });

  app.post("/api/auth/google", async (req, res) => {
    const credential = typeof req.body?.credential === "string" ? req.body.credential.trim() : "";
    if (!credential) {
      res.status(400).json({ error: "Missing Google sign-in token." });
      return;
    }

    const { user: verified, configMissing } = await verifyGoogleIdTokenString(credential);
    if (configMissing) {
      res.status(503).json({
        error: "Google Sign-In is not configured on the server yet (missing GOOGLE_CLIENT_ID).",
      });
      return;
    }
    if (!verified) {
      res.status(401).json({ error: "Invalid or expired Google sign-in token." });
      return;
    }

    const cleanEmail = verified.email;
    const store = readStore();
    if (!store.creditGrants) {
      store.creditGrants = {};
    }
    const existing = store.profiles[cleanEmail];
    const grantKey = `signup:${verified.sub}`;
    const alreadyGranted = Boolean(store.creditGrants[grantKey]);
    let isNewUser = false;

    const profile: StoredProfile = existing
      ? {
          ...existing,
          id: existing.id || verified.sub,
          name: verified.name || existing.name,
          avatarUrl: verified.picture || existing.avatarUrl,
        }
      : {
          id: verified.sub,
          name: verified.name,
          email: cleanEmail,
          avatarUrl: verified.picture,
          credits: alreadyGranted ? 0 : NEW_USER_CREDITS,
          createdAt: Date.now(),
        };

    // Idempotent one-time signup grant: never duplicates on refresh/re-login/double callbacks
    if (!existing && !alreadyGranted) {
      isNewUser = true;
      store.creditGrants[grantKey] = {
        userId: verified.sub,
        grantKey,
        amount: NEW_USER_CREDITS,
        grantedAt: Date.now(),
      };
    }

    const allowances = ensureUserAllowances(store, cleanEmail);
    store.profiles[cleanEmail] = profile;
    writeStore(store);

    res.json({
      profile: {
        ...profile,
        creditSource: "local-store",
        isNewUser,
        allowances,
      },
      allowances,
      creditSource: "local-store",
      isNewUser,
      expiresAt: verified.expMs,
      projects: store.projects[cleanEmail] ?? [],
      chats: store.chats[cleanEmail] ?? [],
      library: store.library[cleanEmail] ?? [],
      settings: store.settings[cleanEmail] ?? null,
    });
  });

  app.put("/api/state/chats", async (req, res) => {
    const store = readStore();
    const { user } = await verifyRequestAuth(req);
    const key = user?.email ?? "__guest__";
    if (Array.isArray(req.body?.chats)) {
      store.chats[key] = req.body.chats.slice(0, 120);
      writeStore(store);
    }
    res.json({ ok: true });
  });

  app.put("/api/state/projects", async (req, res) => {
    const store = readStore();
    const { user } = await verifyRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Please sign in with Google." });
      return;
    }
    if (Array.isArray(req.body?.projects)) {
      store.projects[user.email] = req.body.projects.slice(0, 60);
      writeStore(store);
    }
    res.json({ ok: true });
  });

  app.put("/api/state/library", async (req, res) => {
    const store = readStore();
    const { user } = await verifyRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Please sign in with Google." });
      return;
    }
    if (Array.isArray(req.body?.library)) {
      store.library[user.email] = req.body.library.slice(0, 80);
      writeStore(store);
    }
    res.json({ ok: true });
  });

  app.put("/api/state/settings", async (req, res) => {
    const store = readStore();
    const { user } = await verifyRequestAuth(req);
    const key = user?.email ?? "__guest__";
    if (req.body?.settings && typeof req.body.settings === "object") {
      store.settings[key] = req.body.settings;
      writeStore(store);
    }
    res.json({ ok: true });
  });

  // --- Share link APIs ---
  app.post("/api/share", (req, res) => {
    const { title, messages } = req.body ?? {};
    if (!Array.isArray(messages)) {
      res.status(400).json({ error: "Nothing to share yet." });
      return;
    }
    const id = crypto.randomBytes(6).toString("base64url");
    const store = readStore();
    store.shares[id] = {
      id,
      title: typeof title === "string" && title.trim() ? title.trim() : "Shared Omni chat",
      messages,
      createdAt: Date.now(),
    };
    writeStore(store);
    res.json({ id });
  });

  app.get("/api/share/:id", (req, res) => {
    const store = readStore();
    const found = store.shares[req.params.id];
    if (!found) {
      res.status(404).json({ error: "Shared conversation not found." });
      return;
    }
    res.json(found);
  });

  // --- Helper to deduct credits safely ONLY on success ---
  function deductCredits(userKey: string, amount: number): number | null {
    if (userKey === "__guest__") return null;
    const store = readStore();
    const profile = store.profiles[userKey];
    if (!profile) return null;
    profile.credits = Math.max(0, (profile.credits ?? 10000) - amount);
    store.profiles[userKey] = profile;
    writeStore(store);
    return profile.credits;
  }

  // --- Main AI Chat Route (NDJSON streaming for immediate status & fast tokens) ---
  app.post("/api/chat", async (req, res) => {
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const sendEvent = (obj: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(JSON.stringify(obj) + "\n");
      }
    };

    const userKey = getWorkspaceKey(req);
    let credited = false;
    const {
      prompt = "",
      message = "",
      history = [],
      attachments = [],
      model: omniModel = "omni-0.5",
      userName = "",
      location = null,
      languagePreference = "auto",
      childMode: childModeFlag = false,
      responseLength = "balanced",
      memoryContext = "",
      continuationPrefix = "",
      activeToolId = "",
      toolContext = "",
      toolCreditCost = undefined,
    } = req.body ?? {};

    const cleanPrompt = String(prompt || message || "").trim();
    const cleanContinuationPrefix = typeof continuationPrefix === "string" ? continuationPrefix : "";
    const firstName =
      typeof userName === "string" && userName.trim()
        ? userName.trim().split(" ")[0]
        : "";

    // 0. Deterministic Very Dirty Language Guard (short-circuits BEFORE any AI call)
    const severeAbuseReply = getSevereAbuseReply(cleanPrompt);
    if (severeAbuseReply) {
      sendEvent({
        type: "delta",
        text: severeAbuseReply,
      });
      sendEvent({
        type: "done",
        text: severeAbuseReply,
        showNextStepLine: false,
        creditDeducted: 0,
      });
      res.end();
      return;
    }

    // 1. Instant Maker Identity Check (deterministic, exact script-matched reply, no extra line)
    if (isMakerQuestion(cleanPrompt)) {
      const reply = getMakerReply(cleanPrompt);
      sendEvent({
        type: "delta",
        text: reply,
      });
      sendEvent({
        type: "done",
        text: reply,
        showNextStepLine: false,
        creditDeducted: 0,
      });
      res.end();
      return;
    }

    // 2. Instant Warm Greeting & How-Are-You Check (deterministic, instant language-matched reply)
    if (attachments.length === 0 && isGreetingOrHowAreYou(cleanPrompt)) {
      const greeting = getGreetingOrHowAreYouReply(cleanPrompt, firstName);
      sendEvent({
        type: "delta",
        text: greeting,
      });
      sendEvent({
        type: "done",
        text: greeting,
        showNextStepLine: false,
        creditDeducted: 0,
      });
      res.end();
      return;
    }

    // 2b. Instant Thank You Check
    if (attachments.length === 0 && isThankYou(cleanPrompt)) {
      const thanksReply = getThankYouReply(cleanPrompt);
      sendEvent({
        type: "delta",
        text: thanksReply,
      });
      sendEvent({
        type: "done",
        text: thanksReply,
        showNextStepLine: false,
        creditDeducted: 0,
      });
      res.end();
      return;
    }

    // 2c. Instant Date/Day Check
    if (attachments.length === 0 && isBasicDateQuery(cleanPrompt)) {
      const dateReply = getBasicDateReply(cleanPrompt);
      sendEvent({
        type: "delta",
        text: dateReply,
      });
      sendEvent({
        type: "done",
        text: dateReply,
        showNextStepLine: false,
        creditDeducted: 0,
      });
      res.end();
      return;
    }

    // 3. Server-side Login Gate (plain text chat is free; image/video/personal files require verified Google ID token)
    const safeAttachments = Array.isArray(attachments) ? attachments : [];
    const hasImageAttachment = safeAttachments.some(
      (att: Record<string, unknown>) =>
        att?.type === "image" ||
        (typeof att?.mimeType === "string" && att.mimeType.startsWith("image/")) ||
        (typeof att?.dataUrl === "string" && att.dataUrl.startsWith("data:image/"))
    );
    const hasPersonalAttachment = safeAttachments.length > 0;
    const explainOnly = isMediaNegationOrExplainOnly(cleanPrompt);
    const vagueImage = !explainOnly && !hasPersonalAttachment && isVagueImageRequest(cleanPrompt);
    const imageEdit = isImageEditIntent(cleanPrompt, hasImageAttachment);
    const imageCreate = !explainOnly && !imageEdit && (vagueImage || isImageCreateIntent(cleanPrompt));
    const videoAction = !explainOnly && isVideoIntent(cleanPrompt);

    let verifiedUser: VerifiedGoogleUser | null = null;
    if (hasPersonalAttachment || imageEdit || imageCreate || videoAction) {
      const actionType: "image" | "edit" | "video" | "file" = videoAction
        ? "video"
        : imageEdit
        ? "edit"
        : imageCreate
        ? "image"
        : "file";
      const authResult = await verifyRequestAuth(req);
      verifiedUser = authResult.user;
      if (!verifiedUser) {
        const msg = authResult.configMissing
          ? "Google Sign-In needs GOOGLE_CLIENT_ID configured on the server before image, video, or file features can be used. Plain text chat stays free."
          : getLoginRequiredReply(cleanPrompt, actionType);
        sendEvent({
          type: "login_required",
          action: actionType,
          message: msg,
          text: msg,
        });
        sendEvent({
          type: "done",
          text: msg,
          showNextStepLine: false,
          creditDeducted: 0,
        });
        res.end();
        return;
      }
    }

    // 4. Intent understanding: truly vague image request (no subject) asks what kind
    if (vagueImage) {
      const reply =
        cleanPrompt.toLowerCase().includes("banao") || cleanPrompt.toLowerCase().includes("tasveer")
          ? "Zaroor! Kis tarah ki image banani hai?\n\n- **Banner / Thumbnail** (YouTube, website, ya social media)\n- **Poster / Flyer** (event, business, ya offer)\n- **DP / Profile Picture** (stylish portrait ya logo)\n- **Product Photo** (studio background)\n- **Certificate** (award ya course)\n\nBas topic, text (agar likhna ho), colors, aur style bata dein — main turant bana dunga."
          : "Sure! What kind of image would you like me to create?\n\n- **Banner or Thumbnail** (YouTube, website, or social media)\n- **Poster or Flyer** (event, business, or promotion)\n- **DP / Profile Picture** (portrait or minimal brand icon)\n- **Product Photo** (clean studio shot)\n- **Certificate** (award or completion)\n\nTell me the subject, style, colors, and any text you want included.";
      sendEvent({ type: "delta", text: reply });
      sendEvent({ type: "done", text: reply, showNextStepLine: false, creditDeducted: 0 });
      res.end();
      return;
    }

    // 5. Real Gemini image generation & editing (authenticated requests only)
    if (imageCreate || imageEdit) {
      const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
      if (!geminiKey) {
        sendEvent({
          type: "delta",
          text: getImageErrorReply(cleanPrompt, 500, "MISSING_API_KEY"),
        });
        sendEvent({ type: "done", showNextStepLine: false, creditDeducted: 0 });
        res.end();
        return;
      }

      const imageParts: Array<Record<string, unknown>> = [];
      for (const att of safeAttachments.slice(0, 4)) {
        if (typeof att?.dataUrl === "string") {
          const parsed = parseDataUrl(att.dataUrl);
          if (parsed && parsed.mimeType.startsWith("image/")) {
            imageParts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
          }
        }
      }

      const isEditWithSource = imageEdit && imageParts.length > 0;
      sendEvent({
        type: "status",
        text: isEditWithSource ? "Editing image..." : "Creating image...",
      });

      const instructionText = isEditWithSource
        ? `Edit the attached photo accurately and photorealistically according to the user's request. CRITICAL: Preserve the person's exact face, facial features, identity, expression, hair, skin tone (enhance naturally only if requested), and body pose unless the user explicitly asks to change them. Blend lighting, shadows, and edges seamlessly with the new background or edits.\nUser request: ${cleanPrompt}`
        : `Generate a high-quality, photorealistic, clean image matching the user's exact request. User request: ${cleanPrompt}`;

      const result = await callPublicImageChain(geminiKey, [
        ...imageParts,
        { text: instructionText },
      ]);

      if (result.ok) {
        const caption = getImageSuccessCaption(cleanPrompt, isEditWithSource);
        sendEvent({
          type: "image",
          dataUrl: result.dataUrl,
          mimeType: result.mimeType,
          alt: cleanPrompt,
          edited: isEditWithSource,
          model: result.model,
        });
        sendEvent({
          type: "done",
          text: caption,
          showNextStepLine: false,
          creditDeducted: 0,
        });
      } else if (result.quotaHit && result.retryAfterMs) {
        const limitedUntil = Date.now() + result.retryAfterMs;
        const limitMsg = buildImageLimitErrorReply(cleanPrompt, limitedUntil, Boolean(result.isEstimated));
        sendEvent({
          type: "image_limit",
          limitedUntil,
          isEstimated: Boolean(result.isEstimated),
          retryAfterSec: Math.ceil(result.retryAfterMs / 1000),
          status: result.status,
          errorStatus: result.errorStatus,
          message: limitMsg,
          text: limitMsg,
        });
        sendEvent({ type: "delta", text: limitMsg });
        sendEvent({ type: "done", text: limitMsg, showNextStepLine: false, creditDeducted: 0 });
      } else {
        const errMsg = getImageErrorReply(cleanPrompt, result.status, result.errorStatus);
        sendEvent({ type: "delta", text: errMsg });
        sendEvent({ type: "done", text: errMsg, showNextStepLine: false, creditDeducted: 0 });
      }
      res.end();
      return;
    }

    const brainIntent = detectBrainIntent(cleanPrompt, hasPersonalAttachment);
    const unconnectedReply = getUnconnectedServiceReply(brainIntent, cleanPrompt);
    if (unconnectedReply) {
      sendEvent({ type: "delta", text: unconnectedReply });
      sendEvent({
        type: "done",
        text: unconnectedReply,
        showNextStepLine: false,
        creditDeducted: 0,
        intent: brainIntent,
      });
      res.end();
      return;
    }

    const isPlaceQuery = needsPlaceOrLocalGrounding(cleanPrompt);
    const childMode = isChildModeActive(cleanPrompt, Boolean(childModeFlag));
    const useMaps = attachments.length === 0 && isMapsQuery(cleanPrompt);
    const useSearch = !useMaps && attachments.length === 0 && needsLiveSearch(cleanPrompt);
    const systemInstruction = ensureEpistemicPolicyIncluded(
      buildSystemInstruction(userName, cleanPrompt, {
        languagePreference: typeof languagePreference === "string" ? languagePreference : "auto",
        childMode,
        responseLength: typeof responseLength === "string" ? responseLength : "balanced",
        isPlaceQuery,
        memoryContext: typeof memoryContext === "string" ? memoryContext : "",
        intent: brainIntent,
        toolContext: typeof toolContext === "string" ? toolContext : "",
        liveSearchEnabled: useMaps || useSearch,
      })
    );
    const { model: geminiModel, thinkingLevel } = mapOmniModel(omniModel, cleanPrompt);

    // 5. Interactive MCQ Quiz Generation (one-by-one 4 radio options)
    if (attachments.length === 0 && isMcqRequest(cleanPrompt)) {
      sendEvent({ type: "status", text: "Creating interactive quiz..." });
      try {
        const mcqInteraction = await withRetry(() =>
          ai.interactions.create({
            model: geminiModel === "gemini-3.5-flash-lite" ? "gemini-helium" : geminiModel,
            input: `Create a clear, well-checked multiple-choice quiz for this request: "${cleanPrompt}". Generate 5 well-crafted questions (or the exact count asked by the user, max 10) with 4 distinct options each and a brief explanation noting key assumptions or caveats when relevant. Reply in the same language as the user's request.\n${OMNI_EPISTEMIC_POLICY_COMPACT}`,
            system_instruction: systemInstruction,
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "object",
                properties: {
                  title: { type: "string", description: "Short quiz title." },
                  questions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        question: { type: "string" },
                        options: {
                          type: "array",
                          items: { type: "string" },
                          description: "Exactly 4 answer choices.",
                        },
                        correctIndex: {
                          type: "integer",
                          description: "Zero-based index (0 to 3) of the correct option.",
                        },
                        explanation: { type: "string" },
                      },
                      required: ["question", "options", "correctIndex", "explanation"],
                    },
                  },
                },
                required: ["title", "questions"],
              },
            },
          })
        );

        const rawJson = mcqInteraction.output_text?.trim() || "{}";
        const mcq = JSON.parse(rawJson);
        if (mcq && Array.isArray(mcq.questions) && mcq.questions.length > 0) {
          const newCredits = deductCredits(userKey, 5);
          sendEvent({
            type: "mcq",
            mcq,
            text: `Here is your interactive quiz: **${mcq.title}**. Select an answer to check immediately.`,
          });
          sendEvent({
            type: "done",
            showNextStepLine: false,
            creditDeducted: 5,
            credits: newCredits,
          });
          res.end();
          return;
        }
      } catch (err) {
        console.error("MCQ generation fallback to text:", err);
      }
    }

    // 6. Maps & Places Grounding (useMaps & useSearch computed above for epistemic live-search status)

    if (!cleanContinuationPrefix) {
      if (useMaps || useSearch) {
        sendEvent({ type: "status", text: "Searching..." });
      } else if (isWritingPrompt(cleanPrompt)) {
        sendEvent({ type: "status", text: "Writing your reply..." });
      } else {
        sendEvent({ type: "status", text: "Thinking..." });
      }
    }

    // Build multimodal / trimmed multi-turn input array (recent 6 turns for speed)
    const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
    const contextLines: string[] = [];
    for (const h of recentHistory) {
      if (h?.content && typeof h.content === "string") {
        const label = h.role === "assistant" ? "Omni" : "User";
        contextLines.push(`${label}: ${h.content.slice(0, 1200)}`);
      }
    }

    const promptWithContext =
      contextLines.length > 0
        ? `Previous conversation:\n${contextLines.join("\n\n")}\n\nCurrent user message:\n${cleanPrompt}`
        : cleanPrompt;

    const contentParts: Array<Record<string, unknown>> = [];
    for (const att of Array.isArray(attachments) ? attachments.slice(0, 4) : []) {
      if (typeof att?.extractedText === "string" && att.extractedText.trim()) {
        contentParts.push({
          type: "text",
          text: `[Attached file: ${att.name || "file"}${att.parseNote ? ` — ${att.parseNote}` : ""}]\n${att.extractedText.trim().slice(0, 10000)}`,
        });
      }
      if (typeof att?.dataUrl === "string" && att.dataUrl) {
        const parsed = parseDataUrl(att.dataUrl);
        if (parsed) {
          if (parsed.mimeType.startsWith("image/")) {
            contentParts.push({
              type: "image",
              mime_type: parsed.mimeType,
              data: parsed.data,
            });
          } else if (parsed.mimeType === "application/pdf") {
            contentParts.push({
              type: "document",
              mime_type: parsed.mimeType,
              data: parsed.data,
            });
          } else if (!att?.extractedText && (parsed.mimeType.startsWith("text/") || parsed.mimeType === "application/json")) {
            const decoded = Buffer.from(parsed.data, "base64").toString("utf-8").slice(0, 8000);
            contentParts.push({
              type: "text",
              text: `[Attached file: ${att.name || "file"}]\n${decoded}`,
            });
          }
        }
      } else if (!att?.extractedText && att?.parseNote) {
        contentParts.push({
          type: "text",
          text: `[Attached file: ${att.name || "file"}] Note: ${att.parseNote}`,
        });
      }
    }
    contentParts.push({
      type: "text",
      text: promptWithContext || "Describe this attachment clearly.",
    });

    const inputPayload =
      contentParts.length === 1 && contentParts[0].type === "text"
        ? String(contentParts[0].text)
        : contentParts;

    try {
      if (useMaps) {
        try {
          const mapsTool: Record<string, unknown> = { type: "google_maps" };
          if (
            location &&
            typeof location.latitude === "number" &&
            typeof location.longitude === "number"
          ) {
            mapsTool.latitude = location.latitude;
            mapsTool.longitude = location.longitude;
          }
          const mapsMaxOutputTokens = computeChatMaxOutputTokens({
            prompt: cleanPrompt,
            responseLength: typeof responseLength === "string" ? responseLength : "balanced",
            hasAttachments: false,
          });
          const mapsInteraction = await withRetry(() =>
            ai.interactions.create({
              model: "gemini-helium",
              input: inputPayload as never,
              system_instruction: systemInstruction,
              tools: [mapsTool as never],
              generation_config: { max_output_tokens: mapsMaxOutputTokens } as never,
              store: false,
            })
          );
          const text = sanitizeModelText(mapsInteraction.output_text ?? "");
          const placesByUrl = new Map<string, { name: string; url: string; snippet?: string }>();
          for (const step of (mapsInteraction.steps ?? []) as Array<Record<string, unknown>>) {
            if (step.type === "google_maps_result" && Array.isArray(step.result)) {
              for (const r of step.result as Array<Record<string, unknown>>) {
                if (Array.isArray(r.places)) {
                  for (const p of r.places as Array<Record<string, unknown>>) {
                    if (typeof p.url === "string" && p.url) {
                      placesByUrl.set(p.url, {
                        name: typeof p.name === "string" ? p.name : "Open in Google Maps",
                        url: p.url,
                        snippet:
                          Array.isArray(p.review_snippets) && typeof p.review_snippets[0] === "string"
                            ? p.review_snippets[0]
                            : undefined,
                      });
                    }
                  }
                }
              }
            } else if (step.type === "model_output" && Array.isArray(step.content)) {
              for (const block of step.content as Array<Record<string, unknown>>) {
                if (block.type === "text" && Array.isArray(block.annotations)) {
                  for (const ann of block.annotations as Array<Record<string, unknown>>) {
                    if (
                      (ann.type === "place_citation" || ann.type === "url_citation") &&
                      typeof ann.url === "string" &&
                      ann.url &&
                      !placesByUrl.has(ann.url)
                    ) {
                      placesByUrl.set(ann.url, {
                        name:
                          typeof ann.name === "string"
                            ? ann.name
                            : typeof ann.title === "string"
                            ? ann.title
                            : "Google Maps",
                        url: ann.url,
                      });
                    }
                  }
                }
              }
            }
          }
          const places = Array.from(placesByUrl.values()).slice(0, 6);
          let newCredits: number | null = null;
          if (text && !credited) {
            credited = true;
            newCredits = deductCredits(userKey, 5);
          }
          if (!cleanContinuationPrefix && text) {
            sendEvent({ type: "status", text: "Almost ready..." });
          }
          const guardedMaps = guardEpistemicOutput(text, { userPrompt: cleanPrompt });
          sendEvent({ type: "delta", text: guardedMaps.text });
          if (places.length > 0) {
            sendEvent({ type: "places", places });
          }
          sendEvent({
            type: "done",
            text: guardedMaps.text,
            showNextStepLine: false,
            creditDeducted: credited ? 5 : 0,
            credits: newCredits,
            ...(guardedMaps.flaggedPhrases.length > 0
              ? { epistemicFlags: guardedMaps.flaggedPhrases }
              : {}),
          });
          res.end();
          return;
        } catch (mapsErr) {
          console.error("[omni/chat] maps grounding fallback to normal:", extractErrStatus(mapsErr));
        }
      }

      // Stream text response with silent exponential backoff + jitter + model fallback (>=4 attempts) & partial continuation
      const primaryChatModel = useSearch && !cleanContinuationPrefix ? "gemini-helium" : geminiModel;
      const modelCandidates = buildModelCandidates(primaryChatModel);
      const attemptSchedule = buildAttemptSchedule(modelCandidates, 4);
      const maxOutputTokens = computeChatMaxOutputTokens({
        prompt: cleanPrompt,
        responseLength: typeof responseLength === "string" ? responseLength : "balanced",
        hasThinking: Boolean(thinkingLevel),
        hasAttachments: safeAttachments.length > 0,
      });
      const mapInteractionStatusToFinishReason = (statusVal: unknown): string => {
        const s = typeof statusVal === "string" ? statusVal.trim().toLowerCase() : "";
        if (s === "incomplete" || s === "budget_exceeded") return "MAX_TOKENS";
        if (s === "requires_continuation") return "REQUIRES_CONTINUATION";
        return "";
      };

      let emittedText = "";
      let completedCleanly = false;
      let lastFinishReason = "";
      let winningModel = primaryChatModel;
      let searchEnabled = useSearch && !cleanContinuationPrefix;

      const buildEffectiveInput = (prefix: string) => {
        if (!prefix) return inputPayload;
        const tail = prefix.slice(-3000);
        if (typeof inputPayload === "string") {
          return `${inputPayload}\n\n[Already written partial reply — DO NOT repeat this]:\n${tail}\n\nContinue strictly from the exact point where your partial reply stopped, in the exact same language and script, outputting ONLY the missing continuation.`;
        }
        return [
          ...inputPayload,
          {
            type: "text",
            text: `\n[Already written partial reply — DO NOT repeat this]:\n${tail}\n\nContinue strictly from the exact point where your partial reply stopped, outputting ONLY the missing continuation.`,
          },
        ];
      };

      for (let i = 0; i < attemptSchedule.length; i++) {
        const candidateModel = attemptSchedule[i];
        if (i > 0) {
          await new Promise((r) => setTimeout(r, computeRetryDelayMs(i - 1)));
        }

        const allowSearch = searchEnabled && candidateModel === "gemini-helium";
        const activePrefix = cleanContinuationPrefix + emittedText;
        const generationConfig: Record<string, unknown> = {
          max_output_tokens: maxOutputTokens,
        };
        if (thinkingLevel && candidateModel === geminiModel && !allowSearch) {
          generationConfig.thinking_level = thinkingLevel;
        }
        const streamConfig: Record<string, unknown> = {
          model: candidateModel,
          input: buildEffectiveInput(activePrefix),
          system_instruction: systemInstruction,
          generation_config: generationConfig,
          stream: true,
          store: false,
        };
        if (allowSearch) {
          streamConfig.tools = [{ type: "google_search" }];
        }

        const sanitizer = createStreamSanitizer();
        let attemptEmitted = "";
        let overlapResolved = !activePrefix;
        let preOverlapBuf = "";
        let streamErrored = false;
        let attemptFinishReason = "";

        const emitClean = (rawChunk: string) => {
          if (!overlapResolved) {
            preOverlapBuf += rawChunk;
            if (preOverlapBuf.length < 48) return;
            const deduped = stripContinuationOverlap(activePrefix, preOverlapBuf);
            overlapResolved = true;
            preOverlapBuf = "";
            if (!deduped) return;
            rawChunk = deduped;
          }
          const clean = sanitizer.push(rawChunk);
          if (clean) {
            attemptEmitted += clean;
            emittedText += clean;
            sendEvent({ type: "delta", text: clean });
          }
        };

        try {
          const streamPromise = ai.interactions.create(streamConfig as never);
          const stream = await Promise.race([
            streamPromise,
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error("ATTEMPT_TIMEOUT")), 20000)
            ),
          ]);
          if (!emittedText && !cleanContinuationPrefix) {
            sendEvent({ type: "status", text: "Almost ready..." });
          }
          for await (const event of stream as unknown as AsyncIterable<Record<string, unknown>>) {
            if (
              event.event_type === "step.delta" &&
              event.delta &&
              typeof event.delta === "object"
            ) {
              const delta = event.delta as Record<string, unknown>;
              if (delta.type === "text" && typeof delta.text === "string" && delta.text) {
                emitClean(delta.text);
              }
            } else if (
              event.event_type === "interaction.completed" &&
              event.interaction &&
              typeof event.interaction === "object"
            ) {
              const interactionObj = event.interaction as Record<string, unknown>;
              const mapped = mapInteractionStatusToFinishReason(interactionObj.status);
              if (mapped) {
                attemptFinishReason = mapped;
              }
            }
          }
          if (!overlapResolved && preOverlapBuf) {
            const deduped = stripContinuationOverlap(activePrefix, preOverlapBuf);
            overlapResolved = true;
            if (deduped) {
              const clean = sanitizer.push(deduped);
              if (clean) {
                attemptEmitted += clean;
                emittedText += clean;
                sendEvent({ type: "delta", text: clean });
              }
            }
          }
          const tail = sanitizer.flush();
          if (tail) {
            attemptEmitted += tail;
            emittedText += tail;
            sendEvent({ type: "delta", text: tail });
          }

          if (attemptEmitted.trim().length > 0) {
            lastFinishReason = attemptFinishReason;
            winningModel = candidateModel;
            completedCleanly = true;
            break;
          }

          // Stream returned empty: try non-streaming on same candidate silently
          const fallbackInteraction = await ai.interactions.create({
            ...streamConfig,
            stream: false,
          } as never);
          const fallbackFinish = mapInteractionStatusToFinishReason(fallbackInteraction.status);
          const rawFallback = sanitizeModelText(fallbackInteraction.output_text ?? "");
          const dedupedFallback = activePrefix
            ? stripContinuationOverlap(activePrefix, rawFallback)
            : rawFallback;
          const cleanFallback = sanitizeModelText(dedupedFallback).trim();
          if (cleanFallback) {
            emittedText += cleanFallback;
            sendEvent({ type: "delta", text: cleanFallback });
            lastFinishReason = fallbackFinish;
            winningModel = candidateModel;
            completedCleanly = true;
            break;
          }
        } catch (candidateErr: unknown) {
          streamErrored = true;
          if (!overlapResolved && preOverlapBuf) {
            const deduped = stripContinuationOverlap(activePrefix, preOverlapBuf);
            if (deduped) {
              const clean = sanitizer.push(deduped);
              if (clean) {
                attemptEmitted += clean;
                emittedText += clean;
                sendEvent({ type: "delta", text: clean });
              }
            }
          }
          const tail = sanitizer.flush();
          if (tail) {
            attemptEmitted += tail;
            emittedText += tail;
            sendEvent({ type: "delta", text: tail });
          }
          if (allowSearch && !emittedText) {
            searchEnabled = false;
          }
          const { status, errorStatus } = extractErrStatus(candidateErr);
          console.error("[omni/chat] attempt failed; continuing silently", {
            attempt: i + 1,
            model: candidateModel,
            status: status ?? 0,
            errorStatus,
            partialChars: emittedText.length,
          });
          if (emittedText.trim().length > 0 && streamErrored) {
            // Switch smoothly into continuation mode on next attempt without duplicating emittedText
            continue;
          }
        }
      }

      // Auto-continue once server-side if response stopped at MAX_TOKENS or mid-equation/mid-LaTeX
      if (!cleanContinuationPrefix && emittedText.trim().length > 0) {
        const initialClean = sanitizeModelText(emittedText).trim();
        const truncCheck = detectAnswerTruncation({
          text: initialClean,
          finishReason: lastFinishReason,
        });
        if (truncCheck.truncated) {
          try {
            const contModel = winningModel || geminiModel;
            const contGenConfig: Record<string, unknown> = {
              max_output_tokens: maxOutputTokens,
            };
            if (thinkingLevel && contModel === geminiModel) {
              contGenConfig.thinking_level = thinkingLevel;
            }
            const contPrefix = emittedText;
            const contStream = await Promise.race([
              ai.interactions.create({
                model: contModel,
                input: buildEffectiveInput(contPrefix),
                system_instruction: systemInstruction,
                generation_config: contGenConfig,
                stream: true,
                store: false,
              } as never),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error("CONT_TIMEOUT")), 20000)
              ),
            ]);
            const contSanitizer = createStreamSanitizer();
            let contOverlapResolved = false;
            let contPreBuf = "";
            let contEmitted = "";
            let contFinishReason = "";
            const emitCont = (rawChunk: string) => {
              if (!contOverlapResolved) {
                contPreBuf += rawChunk;
                if (contPreBuf.length < 48) return;
                const deduped = stripContinuationOverlap(contPrefix, contPreBuf);
                contOverlapResolved = true;
                contPreBuf = "";
                if (!deduped) return;
                rawChunk = deduped;
              }
              const clean = contSanitizer.push(rawChunk);
              if (clean) {
                contEmitted += clean;
                emittedText += clean;
                sendEvent({ type: "delta", text: clean });
              }
            };
            for await (const event of contStream as unknown as AsyncIterable<Record<string, unknown>>) {
              if (
                event.event_type === "step.delta" &&
                event.delta &&
                typeof event.delta === "object"
              ) {
                const delta = event.delta as Record<string, unknown>;
                if (delta.type === "text" && typeof delta.text === "string" && delta.text) {
                  emitCont(delta.text);
                }
              } else if (
                event.event_type === "interaction.completed" &&
                event.interaction &&
                typeof event.interaction === "object"
              ) {
                const interactionObj = event.interaction as Record<string, unknown>;
                const mapped = mapInteractionStatusToFinishReason(interactionObj.status);
                if (mapped) {
                  contFinishReason = mapped;
                }
              }
            }
            if (!contOverlapResolved && contPreBuf) {
              const deduped = stripContinuationOverlap(contPrefix, contPreBuf);
              if (deduped) {
                const clean = contSanitizer.push(deduped);
                if (clean) {
                  contEmitted += clean;
                  emittedText += clean;
                  sendEvent({ type: "delta", text: clean });
                }
              }
            }
            const contTail = contSanitizer.flush();
            if (contTail) {
              contEmitted += contTail;
              emittedText += contTail;
              sendEvent({ type: "delta", text: contTail });
            }
            if (contEmitted.trim().length > 0) {
              lastFinishReason = contFinishReason;
            }
          } catch {
            // Keep existing partial text; final truncation detector will mark truncated: true
          }
        }
      }

      const finalClean = sanitizeModelText(emittedText).trim();
      if (finalClean || completedCleanly || cleanContinuationPrefix) {
        let newCredits: number | null = null;
        let cost = 0;
        if ((finalClean || cleanContinuationPrefix) && !credited && !cleanContinuationPrefix) {
          const baseCost = omniModel === "omni-1.2" ? 10 : omniModel === "omni-0.5" ? 3 : 1;
          const requestedToolCost =
            typeof activeToolId === "string" &&
            activeToolId.trim().length > 0 &&
            typeof toolCreditCost === "number" &&
            Number.isFinite(toolCreditCost) &&
            toolCreditCost >= 0
              ? Math.min(500, Math.round(toolCreditCost))
              : 0;
          cost = Math.max(baseCost, requestedToolCost);
          credited = true;
          newCredits = deductCredits(userKey, cost);
        }
        const guardedFinal = guardEpistemicOutput(finalClean, { userPrompt: cleanPrompt });
        const combinedForTruncCheck = cleanContinuationPrefix
          ? `${cleanContinuationPrefix}${guardedFinal.text}`
          : guardedFinal.text;
        const finalTrunc = combinedForTruncCheck
          ? detectAnswerTruncation({
              text: combinedForTruncCheck,
              finishReason: lastFinishReason,
            })
          : { truncated: false, reasons: [] };
        sendEvent({
          type: "done",
          text: guardedFinal.text,
          showNextStepLine: false,
          creditDeducted: cost,
          credits: newCredits,
          ...(lastFinishReason ? { finishReason: lastFinishReason } : {}),
          ...(finalTrunc.truncated
            ? {
                truncated: true,
                truncationReasons: finalTrunc.reasons,
              }
            : {}),
          ...(guardedFinal.flaggedPhrases.length > 0
            ? { epistemicFlags: guardedFinal.flaggedPhrases }
            : {}),
        });
      } else {
        const exhaustedMsg = getFinalExhaustedReply(cleanPrompt);
        sendEvent({ type: "delta", text: exhaustedMsg });
        sendEvent({
          type: "done",
          text: exhaustedMsg,
          showNextStepLine: false,
          creditDeducted: 0,
        });
      }
      res.end();
    } catch (err: unknown) {
      console.error("Chat error:", err);
      const exhaustedMsg = getFinalExhaustedReply(cleanPrompt);
      sendEvent({ type: "delta", text: exhaustedMsg });
      sendEvent({ type: "done", text: exhaustedMsg, showNextStepLine: false, creditDeducted: 0 });
      res.end();
    }
  });

  // --- Image Generation & Editing Route (Google ID token verified) ---
  app.post("/api/image", async (req, res) => {
    const { user: verifiedUser } = await verifyRequestAuth(req);
    if (!verifiedUser) {
      res.status(401).json({
        error: "Please sign in with Google to create or edit images.",
        loginRequired: true,
        creditDeducted: 0,
      });
      return;
    }

    const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!geminiKey) {
      res.status(500).json({ error: "Omni is missing its GEMINI_API_KEY configuration.", creditDeducted: 0 });
      return;
    }

    const {
      prompt = "",
      aspectRatio = "1:1",
      sourceImageDataUrl = null,
      editMode = "",
    } = req.body ?? {};

    const cleanPrompt = String(prompt || "").trim();
    if (!cleanPrompt) {
      res.status(400).json({ error: "Please describe the image you want to create.", creditDeducted: 0 });
      return;
    }

    const validRatios = new Set(["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"]);
    const safeRatio = validRatios.has(aspectRatio) ? aspectRatio : "1:1";

    let finalPrompt = cleanPrompt;
    if (editMode === "background") {
      finalPrompt = `Keep the person/subject's exact identity, face, hair, and pose intact with natural lighting and clean edges, and replace the background with: ${cleanPrompt}`;
    } else if (editMode === "outfit") {
      finalPrompt = `Keep the person's face, expression, identity, pose, and background consistent, and change the outfit to: ${cleanPrompt}`;
    } else if (editMode === "beautify") {
      finalPrompt = `Subtly beautify and professionally enhance this photo while preserving the person's exact face and identity, with balanced lighting, crisp clarity, and natural skin tones. Extra instruction: ${cleanPrompt}`;
    }

    const parts: Array<Record<string, unknown>> = [];
    if (typeof sourceImageDataUrl === "string" && sourceImageDataUrl.startsWith("data:")) {
      const parsed = parseDataUrl(sourceImageDataUrl);
      if (parsed) {
        parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
      }
    }
    parts.push({ text: finalPrompt });

    const result = await callPublicImageChain(geminiKey, parts);
    if (!result.ok) {
      if (result.quotaHit && result.retryAfterMs) {
        const limitedUntil = Date.now() + result.retryAfterMs;
        const limitMsg = buildImageLimitErrorReply(cleanPrompt, limitedUntil, Boolean(result.isEstimated));
        res.status(429).json({
          error: limitMsg,
          imageLimited: true,
          limitedUntil,
          isEstimated: Boolean(result.isEstimated),
          retryAfterSec: Math.ceil(result.retryAfterMs / 1000),
          status: result.status,
          errorStatus: result.errorStatus,
          creditDeducted: 0,
        });
        return;
      }
      res.status(502).json({
        error: `Image generation hit a temporary provider issue (${result.status > 0 ? `${result.status} ` : ""}${result.errorStatus}). Your prompt is kept — tap Retry to try again in Omni. No credits were deducted.`,
        creditDeducted: 0,
      });
      return;
    }

    res.json({
      dataUrl: result.dataUrl,
      mimeType: result.mimeType,
      prompt: cleanPrompt,
      aspectRatio: safeRatio,
      edited: Boolean(sourceImageDataUrl),
      creditDeducted: 0,
      model: result.model,
    });
  });

  // --- Audio Transcription (Urdu / Roman Urdu / English) ---
  app.post("/api/transcribe", async (req, res) => {
    const { audioDataUrl = "", languageHint = "auto" } = req.body ?? {};
    const parsed = typeof audioDataUrl === "string" ? parseDataUrl(audioDataUrl) : null;
    if (!parsed) {
      res.status(400).json({ error: "No audio received." });
      return;
    }
    try {
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            mime_type: parsed.mimeType,
            data: parsed.data,
          },
          {
            type: "text",
            text:
              languageHint === "ur-PK"
                ? "Transcribe accurately in Urdu script."
                : languageHint === "en-PK"
                ? "Transcribe accurately in Roman Urdu / English as spoken."
                : "Transcribe accurately in the spoken language (English, Urdu, or Roman Urdu).",
          },
        ],
        store: false,
      });
      res.json({ text: interaction.output_text?.trim() ?? "" });
    } catch (err) {
      console.error("Transcribe error:", err);
      res.status(500).json({ error: "Could not transcribe audio." });
    }
  });

  // --- Cloud Voice Replies TTS (Gemini TTS primary + Express parity with functions/api/tts.ts) ---
  app.post("/api/tts", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(500).json({ error: "Missing GEMINI_API_KEY." });
      return;
    }

    const { text = "", language = "auto", voiceType = "default" } = req.body ?? {};
    const langStr = typeof language === "string" ? language.trim() : "auto";
    const cleanText = cleanTextForCloudTts(String(text || ""), langStr);
    if (!cleanText) {
      res.status(400).json({ error: "No readable text provided." });
      return;
    }

    const { voiceName, isChild } = mapCloudTtsVoice(
      typeof voiceType === "string" ? voiceType : "default"
    );
    const ttsPrompt = buildCloudTtsPrompt(cleanText, { language: langStr, isChild });

    // 1) Primary: gemini-2.5-flash-preview-tts (parity with functions/api/tts.ts)
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 16000);
      try {
        const resp = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: ttsPrompt }] }],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              },
            }),
          }
        );

        if (resp.ok) {
          const data = (await resp.json()) as {
            candidates?: Array<{
              content?: {
                parts?: Array<{
                  inlineData?: { mimeType?: string; data?: string };
                }>;
              };
            }>;
          };
          const audioPart = (data.candidates?.[0]?.content?.parts ?? []).find(
            (p) => typeof p?.inlineData?.data === "string" && p.inlineData.data.length > 0
          );
          if (audioPart?.inlineData?.data) {
            const rawBytes = new Uint8Array(Buffer.from(audioPart.inlineData.data, "base64"));
            if (rawBytes.byteLength > 0) {
              const sampleRate = parsePcmSampleRate(audioPart.inlineData.mimeType);
              const wavBytes =
                audioPart.inlineData.mimeType?.toLowerCase().includes("wav") ||
                isWavBytes(rawBytes)
                  ? rawBytes
                  : wrapPcmAsWav(rawBytes, sampleRate, 1, 16);
              res
                .status(200)
                .set({
                  "Content-Type": "audio/wav",
                  "Cache-Control": "no-store",
                  "X-Content-Type-Options": "nosniff",
                  "X-Omni-TTS-Voice": voiceName,
                  "X-Omni-TTS-Provider": "gemini",
                  "Access-Control-Expose-Headers": "X-Omni-TTS-Voice, X-Omni-TTS-Provider",
                })
                .send(Buffer.from(wavBytes));
              return;
            }
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // fall through to Interactions audioAi backup
    }

    // 2) Secondary server backup via audioAi (gemini-3.8-flash-lite-tts)
    try {
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: cleanText,
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [{ voice: voiceName }],
        },
        store: false,
      });
      const audio = interaction.output_audio;
      if (audio?.data) {
        const rawBytes = new Uint8Array(Buffer.from(audio.data, "base64"));
        const sampleRate = parsePcmSampleRate(audio.mime_type);
        const wavBytes =
          audio.mime_type?.toLowerCase().includes("wav") || isWavBytes(rawBytes)
            ? rawBytes
            : wrapPcmAsWav(rawBytes, sampleRate, 1, 16);
        res
          .status(200)
          .set({
            "Content-Type": "audio/wav",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Omni-TTS-Voice": voiceName,
            "X-Omni-TTS-Provider": "gemini",
            "Access-Control-Expose-Headers": "X-Omni-TTS-Voice, X-Omni-TTS-Provider",
          })
          .send(Buffer.from(wavBytes));
        return;
      }
    } catch (err) {
      console.error("TTS error:", err);
    }

    res.status(502).json({ error: "Voice reply unavailable." });
  });

  // --- Health Check Endpoint (Cloudflare Pages parity with functions/api/health.ts) ---
  app.get("/api/health", (_req, res) => {
    const hasKey = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.status(200).json({
      ok: true,
      service: "omni",
      time: Date.now(),
      checks: {
        chat: hasKey ? "configured" : "not-configured",
        models: [
          "gemini-flash-lite-latest",
          "gemini-3.5-flash-lite",
          "gemini-3.1-flash-lite",
          "gemini-3.5-flash",
          "gemini-flash-latest",
        ],
        googleAuth: Boolean(process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID)
          ? "configured"
          : "not-configured",
      },
    });
  });

  // --- Mount Vite in dev, static dist in prod ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Omni server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start Omni server:", err);
  process.exit(1);
});
