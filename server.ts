import express from "express";import { guardApiRequest, isGuardedApiPath } from "./functions/api/_shared/guard.ts";import { createShare, getShare, deleteShare, validateSharePayload, createShareId } from "./functions/api/_shared/shareStore.ts";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import {
  DETERMINISTIC_TEMPLATE_MODEL,
  DETERMINISTIC_TEMPLATE_PROVIDER,
  GEMINI_TRANSCRIBE_MODELS,
  GEMINI_TTS_MODELS,
  GEMINI_VIDEO_MODEL,
  IMAGE_FALLBACK_ORDER,
  OMNI_TIER_CHAT_MODELS,
  POLLINATIONS_BACKGROUND_MODELS,
  POLLINATIONS_BACKGROUND_PROVIDER,
  POLLINATIONS_IMAGE_BASE_URL,
  POLLINATIONS_ORIGIN,
  PUBLIC_CHAT_MODELS,
  WORKERS_AI_CHAT_MODEL,
  WORKERS_AI_WHISPER_MODEL,
  buildGeminiGenerateContentEndpoint,
} from "./src/utils/modelConfig.ts";
import { loadOmniRuntimeModelConfig } from "./functions/api/_shared/modelConfigLoader.ts";
import {
  buildImageHealthReport,
  generateOmniImage,
  generatePollinationsFluxBackground,
  IMAGE_EDIT_FALLBACK_MODELS,
  IMAGE_FALLBACK_MODELS,
  IMAGE_FALLBACK_PROVIDER,
  PUBLIC_IMAGE_MODELS,
} from "./functions/api/_shared/geminiImage.ts";
import { resolvePosterDimensions } from "./src/utils/freePosterCatalog.ts";
import {
  buildFriendlyImageFailureMessage,
  executeOmniImageRequest,
} from "./functions/api/_shared/imageRoute.ts";
import { getGeminiKeySlots } from "./functions/api/_shared/geminiKeyRotation.ts";
import { CHAT_MODELS } from "./functions/api/_shared/modelConfig.ts";
import {
  buildDeterministicPosterDataUrl,
  extractPosterTextPlan,
  POSTER_BACKGROUND_MARKER,
  POSTER_CANVAS_HEIGHT,
  POSTER_CANVAS_WIDTH,
} from "./src/utils/posterTextOverlay.ts";
import { handleGeminiVideoRequest } from "./functions/api/_shared/geminiVideo.ts";
import {
  clearOmniSessionCookieHeader,
  createOmniSessionCookieHeader,
  verifyOmniSessionCookie,
} from "./functions/api/_shared/google.ts";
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
  ensureEpistemicPolicyIncluded,
  guardEpistemicOutput,
} from "./src/utils/epistemicPolicy.ts";
import {
  buildMcqQuizInput,
  buildSystemInstruction,
  createStreamSanitizer,
  detectBrainIntent,
  detectLanguage,
  getGracefulFallbackAnswer,
  getUnconnectedServiceReply,
  isChildModeActive,
  isWritingPrompt,
  needsLiveSearch,
  needsPlaceOrLocalGrounding,
  normalizeSimpleText,
  sanitizeGreetingName,
  sanitizeModelText,
  stripContinuationOverlap,
} from "./src/utils/systemPrompt.ts"; import { buildCurrentDateTimePromptContext, getCurrentDateTimeReply, isCurrentDateTimeQuery, resolveCurrentDateTime, type CurrentDateTimeContext } from "./src/utils/currentDateTime.ts";
import {
  buildSelectedPluginsPromptAddon,
  getActiveBuiltInPluginFlags,
  getPluginById,
} from "./src/utils/plugins.ts";
import {
  buildPluginStatusResponse,
  disconnectUserPluginConnection,
  loadUserPluginConnections,
} from "./functions/api/_shared/pluginOAuth.ts";
import {
  gatherLivePluginData, isPureWeatherQuery,
  looksLikeDisconnectedSearchRefusal,
} from "./functions/api/_shared/livePluginData.ts"; import { gatherAccountPluginContext, isAccountPluginId, sanitizeAccountPluginCredentials, verifyAccountPlugin } from "./functions/api/_shared/accountPlugins.ts";
import {
  isLegitimateWebsiteRefinement,
  isSameOriginRequest,
  resolveThinkingForModel,
  sanitizeSelectedPluginsForUser,
  validateModelId,
  wrapUntrustedContext,
} from "./functions/api/_shared/security.ts";
import {
  computeChatMaxOutputTokens,
  detectAnswerTruncation,
} from "./src/utils/answerCompleteness.ts";
import {
  buildUnderspecifiedVisualReply,
  inferImageAspectRatio,
  isImageCreateIntent,
  isImageEditIntent,
  isMediaNegationOrExplainOnly,
  isUnderspecifiedVisualRequest,
  isVideoIntent,
  resolveVisualFollowUpPrompt,
} from "./src/utils/imageLimit.ts";
import { buildEnrichedImagePrompt } from "./src/utils/imagePromptEnricher.ts";
import {
  OMNI_CANONICAL_MANIFEST_JSON,
  OMNI_MANIFEST_HEADERS,
} from "./src/utils/pwaManifest.ts";
import {
  reserveOmniAllowance,
  refundOmniAllowance,
  type OmniAllowanceReservation,
} from "./functions/api/_shared/allowances.ts";
import {
  readOmniWorkspaceState,
  writeOmniWorkspacePart,
} from "./functions/api/_shared/workspace.ts";
import {
  generateWebsiteStageWithGemini,
  researchIncomeProjectWithGenAiSdk,
  researchIncomeProjectWithGemini,
} from "./functions/api/_shared/websiteBuilderBackend.ts";
import { inferCategoryFromPrompt } from "./src/utils/websiteBuilder.ts";
import {
  consumeWebsiteQuotaSlot,
  getWebsiteQuotaSnapshot,
  normalizeStoredWebsiteQuota,
  type StoredWebsiteQuotaRecord,
} from "./src/utils/websiteQuota.ts";
import type {
  WebsiteCategoryId,
  WebsiteIncomeResearch,
  WebsitePhaseId,
  WebsiteProject,
  WebsiteWizardAnswers,
} from "./src/types.ts";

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
  identityProvider?: "google";
  providerSubject?: string;
  emailVerified?: boolean;
  profileSource?: "supabase" | "local-store";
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
const REFILL_INTERVAL_MS = 10 * 60 * 60 * 1000;
const ALLOWANCE_DEFAULTS = { images: 30, video: 4, chat: 200 } as const;

interface StoredAllowances {
  imagesRemaining: number;
  imagesLimit: number;
  videoRemaining: number;
  videoLimit: number;
  chatRemaining: number;
  chatLimit: number;
  lastRefillAt: number;
  nextRefillAt: number;
  source: "local-store" | "supabase";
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
  websiteQuotas: Record<string, StoredWebsiteQuotaRecord>;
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
  websiteQuotas: {},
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
      websiteQuotas: parsed.websiteQuotas ?? {},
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
  const normalized: StoredAllowances = {
    imagesRemaining: Math.max(
      0,
      Math.min(
        ALLOWANCE_DEFAULTS.images,
        Math.floor(existing.imagesRemaining) +
          Math.max(0, ALLOWANCE_DEFAULTS.images - (existing.imagesLimit || 10))
      )
    ),
    imagesLimit: ALLOWANCE_DEFAULTS.images,
    videoRemaining:
      typeof existing.videoRemaining === "number" && Number.isFinite(existing.videoRemaining)
        ? Math.max(0, Math.min(ALLOWANCE_DEFAULTS.video, Math.floor(existing.videoRemaining)))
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

function getExpressAuthEnv() {
  return {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    VITE_GOOGLE_CLIENT_ID: process.env.VITE_GOOGLE_CLIENT_ID,
    SESSION_SECRET: process.env.SESSION_SECRET,
    WEBSITE_QUOTA_SECRET: process.env.WEBSITE_QUOTA_SECRET,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
}

function isExpressHttps(req: express.Request): boolean {
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  return req.secure || proto === "https";
}

async function verifyRequestAuth(
  req: express.Request
): Promise<{ user: VerifiedGoogleUser | null; configMissing: boolean }> {
  const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization.trim() : "";
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]?.trim()) {
      return { user: null, configMissing: false };
    }
    const bearerRes = await verifyGoogleIdTokenString(match[1].trim());
    if (bearerRes.user) return bearerRes;
  }
  const cookieUser = await verifyOmniSessionCookie(req.headers.cookie, getExpressAuthEnv());
  if (cookieUser) {
    return {
      user: {
        sub: cookieUser.sub,
        email: cookieUser.email,
        name: cookieUser.name || cookieUser.email || "Omni User",
        picture: cookieUser.picture,
        expMs: cookieUser.expMs ?? Date.now() + 24 * 60 * 60 * 1000,
      },
      configMissing: false,
    };
  }
  const configMissing = !String(process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || "").trim();
  return { user: null, configMissing };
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
  parts: Array<Record<string, unknown>>,
  aspectRatio = "1:1",
  options?: {
    onProgress?: (statusText: string) => void;
    isEdit?: boolean;
    posterMode?: boolean;
  }
): Promise<
  | {
      ok: true;
      dataUrl: string;
      mimeType: string;
      model: string;
      fallbackUsed?: boolean;
      provider?: string;
      keySlot?: number;
      width?: number;
      height?: number;
    }
  | { ok: false; status: number; errorStatus: string; quotaHit?: boolean; retryAfterMs?: number; isEstimated?: boolean; posterFallbackDisabled?: boolean }
> {
  const keySlots = getGeminiKeySlots(process.env);
  const runtimeModels = await loadOmniRuntimeModelConfig(process.env);
  const result = await generateOmniImage(apiKey, parts, aspectRatio, {
    onProgress: options?.onProgress,
    isEdit: options?.isEdit,
    posterMode: options?.posterMode,
    keySlots,
    cloudflareAccountId: (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim() || undefined,
    cloudflareApiToken: (process.env.CLOUDFLARE_API_TOKEN || "").trim() || undefined,
    aiHordeApiKey: (process.env.AI_HORDE_API_KEY || "").trim() || undefined,
    pollinationsApiKey: (process.env.POLLINATIONS_API_KEY || "").trim() || undefined,
    pollinationsEndpoint: runtimeModels.pollinationsEndpoint,
    pollinationsModels: runtimeModels.pollinationsModels,
    imageModels: runtimeModels.imageModels,
    imageEndpoint: runtimeModels.imageEndpoint,
  });
  if (result.ok) return result;
  if (result.quotaHit) {
    const { retryAfterMs, isEstimated } = parseImageRetryInfo(result.retryAfterHeader, result.rawText);
    return {
      ok: false,
      status: result.status,
      errorStatus: result.errorStatus,
      quotaHit: true,
      retryAfterMs,
      isEstimated,
    };
  }
  return { ok: false, status: result.status, errorStatus: result.errorStatus };
}

function mapOmniModel(
  omniModel?: string,
  _prompt?: string,
  rawThinking?: unknown,
  rawThinkingLevel?: unknown
): {
  model: string;
  thinkingLevel?: "minimal" | "low" | "medium" | "high";
  temperature: number;
} {
  const safeId = validateModelId(omniModel);
  const resolvedThinking = resolveThinkingForModel(safeId, rawThinking, rawThinkingLevel);
  switch (safeId) {
    case "omni-0.1":
      return {
        model: OMNI_TIER_CHAT_MODELS["omni-0.1"],
        thinkingLevel: undefined,
        temperature: 0.15,
      };
    case "omni-1.2":
      return {
        model: OMNI_TIER_CHAT_MODELS["omni-1.2-server"],
        thinkingLevel: resolvedThinking.enabled ? resolvedThinking.level ?? "high" : "low",
        temperature: 0.4,
      };
    case "omni-0.5":
    default:
      return {
        model: OMNI_TIER_CHAT_MODELS["omni-0.5"],
        thinkingLevel: resolvedThinking.enabled ? resolvedThinking.level ?? "medium" : undefined,
        temperature: 0.3,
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
  const firstName = sanitizeGreetingName(userName);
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
      ? `❤️ وعلیکم السلام ورحمۃ اللہ وبرکاتہ ${firstName}!
😊 کیسے ہیں آپ؟
✨ بتائیں، آج کیا کام کرنا ہے؟ میں حاضر ہوں!`
      : `❤️ وعلیکم السلام ورحمۃ اللہ وبرکاتہ!
😊 کیسے ہیں آپ؟
✨ بتائیں، آج کیا کام کرنا ہے؟ میں حاضر ہوں!`;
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
        ? `❤️ Walaikum Assalam ${firstName}!
😊 Kaise hain aap?
✨ Batayein, aaj kya kaam karna hai? Main hazir hoon!`
        : `❤️ Walaikum Assalam!
😊 Kaise hain aap?
✨ Batayein, aaj kya kaam karna hai? Main hazir hoon!`;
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
    ? `😊 Hello ${firstName}!
✨ How are you today?
💬 Tell me, what shall we do today?`
    : `😊 Hello!
✨ How are you today?
💬 Tell me, what shall we do today?`;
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

export function isBasicDateQuery(text: string): boolean { return isCurrentDateTimeQuery(text); /*
  const trimmed = text.trim();
  if (trimmed.split(/\s+/).length > 8) return false;
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    return /(آج\s*کیا\s*تاریخ|آج\s*کونسا\s*دن|آج\s*کی\s*تاریخ)/.test(trimmed);
  }
  const n = normalizeSimpleText(trimmed);
  return /\b(aaj\s*kya\s*(tarikh|tareekh|din)|what\s*is\s*today('s)?\s*(date|day)|today('s)?\s*date)\b/i.test(n);
}

*/ } export function getBasicDateReply(text: string, ctx: CurrentDateTimeContext = resolveCurrentDateTime()): string { return getCurrentDateTimeReply(text, ctx); /*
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

*/ } function isMakerQuestion(text: string): boolean {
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
    "creator of omni",
    "maker of omni",
    "omni creator",
    "omni maker",
  ];
  return patterns.some((p) => n.includes(p));
}

function getMakerReply(text: string): string {
  if (/[\u0600-\u06FF]/.test(text)) {
    return "Omni کو M King نے بنایا ہے۔";
  }
  const n = normalizeSimpleText(text);
  const isRomanUrdu =
    /\b(kis|kisne|banaya|bnaya|banai|bnayi|banane|tum|tumhe|tumhein|tumhen|tumko|tujhe|tumhara|aap|ap|aapko|apko|aapka|kaun|kon|malik|wala|wale|nay|hai|hain|ko)\b/.test(
      n
    );
  if (isRomanUrdu) {
    return "Omni ko M King ne banaya hai.";
  }
  return "Omni was created by M King.";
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
  _limitedUntil?: number,
  _isEstimated?: boolean,
  isEdit = false
): string {
  return buildFriendlyImageFailureMessage(latestPrompt, isEdit);
}

function getImageErrorReply(latestPrompt: string, _status: number, _errorStatus: string, isEdit = false): string {
  return buildImageLimitErrorReply(latestPrompt, undefined, undefined, isEdit);
}

export { getGracefulFallbackAnswer };

function getFinalExhaustedReply(latestPrompt?: string, userName?: string): string {
  return getGracefulFallbackAnswer(latestPrompt, userName);
}

function computeRetryDelayMs(attemptIndex: number): number {
  const base = 220 * Math.pow(1.8, Math.max(0, attemptIndex));
  const jitter = Math.floor(Math.random() * 140);
  return Math.min(2500, Math.round(base + jitter));
}

function buildModelCandidates(primaryModel: string): string[] {
  return Array.from(new Set([primaryModel, ...PUBLIC_CHAT_MODELS]));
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

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return { mimeType: match[1].trim(), data: match[2].replace(/\s+/g, "") };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));   app.use(async (req, res, next) => { if (req.method === "POST" && isGuardedApiPath(req.path)) { const origin = typeof req.headers.origin === "string" ? req.headers.origin : null; const host = req.headers.host; let same = false; try { same = Boolean(origin && host && new URL(origin).host === host); } catch {} if (!same) return res.status(403).json({ ok:false, error:"Origin required" }); const { user } = await verifyRequestAuth(req).catch(() => ({ user:null })); const len = Number(req.headers["content-length"] || ""); const rejection = guardApiRequest({ path:req.path, method:req.method, origin, contentLength:Number.isFinite(len)?len:null, userId:user?.sub || null, ip:req.ip || "unknown" }); if (rejection) return res.status(rejection.status).json({ ok:false, error:rejection.error }); } return next(); });

  // Same-origin CSRF guard on mutating /api/* routes (mirrors Cloudflare Functions parity)
  app.use("/api", (req, res, next) => {
    if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH" || req.method === "DELETE") {
      const fullUrl = `${req.protocol}://${req.get("host") || "localhost"}${req.originalUrl}`;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string") headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(", "));
      }
      const webReq = new Request(fullUrl, { method: req.method, headers });
      if (!isSameOriginRequest(webReq)) {
        res.status(403).json({ error: "Cross-origin request blocked." });
        return;
      }
    }
    next();
  });

  // --- Persistence APIs (profiles, chats, projects, library, settings, credits) ---
  app.get("/api/state", async (req, res) => {
    const store = readStore();
    const { user } = await verifyRequestAuth(req);
    const key = user?.sub ?? "__guest__";
    const profile = user ? store.profiles[key] ?? null : null;
    const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

    if (user && (supabaseUrl || serviceRoleKey)) {
      if (!supabaseUrl || !serviceRoleKey) {
        res.status(503).json({ error: "Omni workspace storage is misconfigured." });
        return;
      }
      const workspace = await readOmniWorkspaceState(process.env, user.sub);
      if (!workspace.ok) {
        res.status(503).json({ error: "Omni workspace storage is temporarily unavailable." });
        return;
      }

      let workspaceState = workspace.data;
      if (!workspaceState.updated_at) {
        const legacy = {
          chats: (store.chats[key] ?? []).slice(0, 120),
          projects: (store.projects[key] ?? []).slice(0, 60),
          library: (store.library[key] ?? []).slice(0, 80),
          settings: store.settings[key] ?? {},
        };
        const hasLegacyData =
          legacy.chats.length > 0 ||
          legacy.projects.length > 0 ||
          legacy.library.length > 0 ||
          Object.keys(legacy.settings).length > 0;
        if (hasLegacyData) {
          const writes = await Promise.all([
            writeOmniWorkspacePart(process.env, user.sub, "chats", legacy.chats),
            writeOmniWorkspacePart(process.env, user.sub, "projects", legacy.projects),
            writeOmniWorkspacePart(process.env, user.sub, "library", legacy.library),
            writeOmniWorkspacePart(process.env, user.sub, "settings", legacy.settings),
          ]);
          if (writes.some((result) => !result.ok)) {
            res.status(503).json({ error: "Your existing workspace could not be migrated. Please try again shortly." });
            return;
          }
          const refreshed = await readOmniWorkspaceState(process.env, user.sub);
          if (!refreshed.ok) {
            res.status(503).json({ error: "Your migrated workspace could not be loaded. Please try again shortly." });
            return;
          }
          workspaceState = refreshed.data;
        }
      }

      res.json({
        profile,
        ...workspaceState,
        workspaceSource: "supabase",
        workspaceEmpty: !workspaceState.updated_at,
      });
      return;
    }

    res.json({
      profile,
      projects: store.projects[key] ?? [],
      chats: store.chats[key] ?? [],
      library: store.library[key] ?? [],
      settings: store.settings[key] ?? null,
      workspaceSource: "local-store",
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
    const userKey = verified.sub;
    const store = readStore();
    if (!store.creditGrants) store.creditGrants = {};

    // Migrate legacy email-keyed data only when its stored profile proves the same
    // Google subject. Never merge accounts on email equality alone.
    const hasCanonicalProfile = Boolean(store.profiles[userKey]);
    const legacyProfile = store.profiles[cleanEmail];
    const existing =
      store.profiles[userKey] ??
      (legacyProfile?.id === userKey ? legacyProfile : undefined);
    const previousEmailKey = existing?.email ?? cleanEmail;
    if (existing && previousEmailKey !== userKey) {
      for (const bucket of ["projects", "chats", "library", "settings", "allowances"] as const) {
        const records = store[bucket] as Record<string, unknown>;
        if (records[userKey] === undefined && records[previousEmailKey] !== undefined) {
          records[userKey] = records[previousEmailKey];
        }
        delete records[previousEmailKey];
      }
      if (!hasCanonicalProfile && legacyProfile?.id === userKey) {
        delete store.profiles[cleanEmail];
      }
    }

    const grantKey = `signup:${verified.sub}`;
    const alreadyGranted = Boolean(store.creditGrants[grantKey]);
    let isNewUser = false;

    const profile: StoredProfile = existing
      ? {
          ...existing,
          id: userKey,
          identityProvider: "google",
          providerSubject: userKey,
          emailVerified: true,
          profileSource: "local-store",
          name: verified.name || existing.name,
          email: cleanEmail,
          avatarUrl: verified.picture || existing.avatarUrl,
        }
      : {
          id: userKey,
          identityProvider: "google",
          providerSubject: userKey,
          emailVerified: true,
          profileSource: "local-store",
          name: verified.name,
          email: cleanEmail,
          avatarUrl: verified.picture,
          credits: alreadyGranted ? 0 : NEW_USER_CREDITS,
          createdAt: Date.now(),
        };

    if (!existing && !alreadyGranted) {
      isNewUser = true;
      store.creditGrants[grantKey] = {
        userId: userKey,
        grantKey,
        amount: NEW_USER_CREDITS,
        grantedAt: Date.now(),
      };
    }

    const supabaseEnv = {
      SUPABASE_URL: process.env.SUPABASE_URL,
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    };
    const supabaseConfigured = Boolean(
      (supabaseEnv.SUPABASE_URL || supabaseEnv.VITE_SUPABASE_URL || "").trim() &&
        (supabaseEnv.SUPABASE_SERVICE_ROLE_KEY || supabaseEnv.SUPABASE_SECRET_KEY || "").trim()
    );
    let allowances: StoredAllowances;
    let profileSyncPending = false;
    let profileSyncStatus = "skipped_not_configured";

    if (supabaseConfigured) {
      const supaUrl = (supabaseEnv.SUPABASE_URL || supabaseEnv.VITE_SUPABASE_URL || "")
        .trim()
        .replace(/\/+$/, "")
        .replace(/\/rest\/v1$/i, "");
      const serviceRoleKey = (
        supabaseEnv.SUPABASE_SERVICE_ROLE_KEY ||
        supabaseEnv.SUPABASE_SECRET_KEY ||
        ""
      ).trim();
      let synced = false;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const syncResponse = await fetch(`${supaUrl}/rest/v1/rpc/ensure_new_user_allowances`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: serviceRoleKey,
              Authorization: `Bearer ${serviceRoleKey}`,
            },
            body: JSON.stringify({
              p_user_id: userKey,
              p_email: cleanEmail,
              p_name: profile.name,
              p_avatar_url: profile.avatarUrl || null,
            }),
            signal: controller.signal,
          });
          if (syncResponse.ok) {
            const raw = (await syncResponse.json().catch(() => null)) as
              | Array<{ is_new_user?: boolean; created_at?: string }>
              | { is_new_user?: boolean; created_at?: string }
              | null;
            const row = Array.isArray(raw) ? raw[0] : raw;
            if (row?.is_new_user) isNewUser = true;
            if (row?.created_at) {
              const createdAt = Date.parse(row.created_at);
              if (Number.isFinite(createdAt)) profile.createdAt = createdAt;
            }
            profile.profileSource = "supabase";
            synced = true;
            profileSyncStatus = "synced";
          } else {
            console.warn("[omni/auth] Supabase RPC sync non-ok, falling back to upsert", {
              status: syncResponse.status,
            });
          }
        } finally {
          clearTimeout(timer);
        }
      } catch (error) {
        console.warn("[omni/auth] Supabase RPC sync error, falling back to upsert", {
          error: error instanceof Error ? error.name : "NETWORK_ERROR",
        });
      }

      if (!synced) {
        try {
          const upsertResp = await fetch(`${supaUrl}/rest/v1/omni_profiles?on_conflict=user_id`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: serviceRoleKey,
              Authorization: `Bearer ${serviceRoleKey}`,
              Prefer: "resolution=merge-duplicates,return=minimal",
            },
            body: JSON.stringify({
              user_id: userKey,
              email: cleanEmail,
              name: profile.name,
              avatar_url: profile.avatarUrl || null,
              updated_at: new Date().toISOString(),
            }),
          });
          if (upsertResp.ok || upsertResp.status === 409) {
            profile.profileSource = "supabase";
            synced = true;
            profileSyncStatus = "synced";
          }
        } catch {
          // non-blocking
        }
      }

      if (!synced) {
        profileSyncPending = true;
        profileSyncStatus = "pending_retry";
      }
      allowances = {
        ...ensureUserAllowances(store, userKey),
        source: synced ? "supabase" : "local-store",
      };
    } else {
      allowances = ensureUserAllowances(store, userKey);
    }

    profile.identityProvider = "google";
    profile.providerSubject = userKey;
    profile.emailVerified = true;
    store.profiles[userKey] = profile;
    if (allowances.source === "local-store") store.allowances[userKey] = allowances;
    writeStore(store);

    const sessionCookie = await createOmniSessionCookieHeader(
      {
        sub: userKey,
        email: cleanEmail,
        name: profile.name,
        picture: profile.avatarUrl,
      },
      getExpressAuthEnv(),
      isExpressHttps(req)
    );
    if (sessionCookie) {
      res.setHeader("Set-Cookie", sessionCookie.header);
    }

    res.json({
      profile: {
        ...profile,
        creditSource: "unlimited",
        isNewUser,
        allowances,
      },
      allowances,
      profileSyncPending,
      profileSyncStatus,
      creditSource: "unlimited",
      isNewUser,
      expiresAt: verified.expMs,
      sessionExpiresAt: sessionCookie?.expMs ?? verified.expMs,
      hasSessionCookie: Boolean(sessionCookie),
      projects: store.projects[userKey] ?? [],
      chats: store.chats[userKey] ?? [],
      library: store.library[userKey] ?? [],
      settings: store.settings[userKey] ?? null,
    });
  });

  app.get("/api/auth/session", async (req, res) => {
    const { user } = await verifyRequestAuth(req);
    if (!user) {
      res.json({ authenticated: false });
      return;
    }
    const store = readStore();
    const existing = store.profiles[user.sub];
    const cleanName =
      existing?.name ||
      user.name ||
      user.email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    res.json({
      authenticated: true,
      expiresAt: user.expMs,
      profile: {
        ...(existing || {}),
        id: user.sub,
        identityProvider: "google",
        providerSubject: user.sub,
        emailVerified: true,
        name: cleanName,
        email: user.email,
        avatarUrl: existing?.avatarUrl || user.picture,
      },
    });
  });

  app.post("/api/auth/logout", (req, res) => {
    res.setHeader("Set-Cookie", clearOmniSessionCookieHeader(isExpressHttps(req)));
    res.json({ ok: true });
  });

  app.put("/api/state/chats", async (req, res) => {
    const { user } = await verifyRequestAuth(req);
    if (!Array.isArray(req.body?.chats)) {
      res.status(400).json({ error: "Chats must be an array." });
      return;
    }
    const chats = req.body.chats.slice(0, 120);
    if (user) {
      const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
      const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
      if (supabaseUrl || serviceRoleKey) {
        if (!supabaseUrl || !serviceRoleKey) {
          res.status(503).json({ error: "Omni workspace storage is misconfigured." });
          return;
        }
        const result = await writeOmniWorkspacePart(process.env, user.sub, "chats", chats);
        if (!result.ok) {
          res.status(503).json({ error: "Omni workspace storage is temporarily unavailable." });
          return;
        }
        res.json({ ok: true, workspaceSource: "supabase" });
        return;
      }
    }
    const store = readStore();
    const key = user?.sub ?? "__guest__";
    store.chats[key] = chats;
    writeStore(store);
    res.json({ ok: true, workspaceSource: "local-store" });
  });

  app.put("/api/state/projects", async (req, res) => {
    const { user } = await verifyRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Please sign in with Google." });
      return;
    }
    if (!Array.isArray(req.body?.projects)) {
      res.status(400).json({ error: "Projects must be an array." });
      return;
    }
    const projects = req.body.projects.slice(0, 60);
    const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    if (supabaseUrl || serviceRoleKey) {
      if (!supabaseUrl || !serviceRoleKey) {
        res.status(503).json({ error: "Omni workspace storage is misconfigured." });
        return;
      }
      const result = await writeOmniWorkspacePart(process.env, user.sub, "projects", projects);
      if (!result.ok) {
        res.status(503).json({ error: "Omni workspace storage is temporarily unavailable." });
        return;
      }
      res.json({ ok: true, workspaceSource: "supabase" });
      return;
    }
    const store = readStore();
    store.projects[user.sub] = projects;
    writeStore(store);
    res.json({ ok: true, workspaceSource: "local-store" });
  });

  app.put("/api/state/library", async (req, res) => {
    const { user } = await verifyRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Please sign in with Google." });
      return;
    }
    if (!Array.isArray(req.body?.library)) {
      res.status(400).json({ error: "Library must be an array." });
      return;
    }
    const library = req.body.library.slice(0, 80);
    const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    if (supabaseUrl || serviceRoleKey) {
      if (!supabaseUrl || !serviceRoleKey) {
        res.status(503).json({ error: "Omni workspace storage is misconfigured." });
        return;
      }
      const result = await writeOmniWorkspacePart(process.env, user.sub, "library", library);
      if (!result.ok) {
        res.status(503).json({ error: "Omni workspace storage is temporarily unavailable." });
        return;
      }
      res.json({ ok: true, workspaceSource: "supabase" });
      return;
    }
    const store = readStore();
    store.library[user.sub] = library;
    writeStore(store);
    res.json({ ok: true, workspaceSource: "local-store" });
  });

  app.put("/api/state/settings", async (req, res) => {
    const { user } = await verifyRequestAuth(req);
    const settings = req.body?.settings;
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      res.status(400).json({ error: "Settings must be a JSON object." });
      return;
    }
    if (user) {
      const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
      const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
      if (supabaseUrl || serviceRoleKey) {
        if (!supabaseUrl || !serviceRoleKey) {
          res.status(503).json({ error: "Omni workspace storage is misconfigured." });
          return;
        }
        const result = await writeOmniWorkspacePart(process.env, user.sub, "settings", settings);
        if (!result.ok) {
          res.status(503).json({ error: "Omni workspace storage is temporarily unavailable." });
          return;
        }
        res.json({ ok: true, workspaceSource: "supabase" });
        return;
      }
    }
    const store = readStore();
    const key = user?.sub ?? "__guest__";
    store.settings[key] = settings;
    writeStore(store);
    res.json({ ok: true, workspaceSource: "local-store" });
  });

  // --- Plugins OAuth status & disconnect (never fakes connected state) ---
  app.get("/api/plugins/status", async (req, res) => {
    const { user } = await verifyRequestAuth(req);
    const stored = user
      ? await loadUserPluginConnections(process.env, user.sub)
      : {};
    const payload = buildPluginStatusResponse(process.env, Boolean(user), stored);
    res.setHeader("Cache-Control", "no-store");
    res.json(payload);
  });

  app.post("/api/plugins/connect", async (req, res) => {     const { user } = await verifyRequestAuth(req);     if (!user) { res.status(401).json({ error: "Please sign in with Google to connect account plugins." }); return; }     const pluginId = typeof req.body?.pluginId === "string" ? req.body.pluginId.trim() : "";     if (!isAccountPluginId(pluginId)) { res.status(400).json({ error: "Unknown account plugin." }); return; }     const creds = sanitizeAccountPluginCredentials({ [pluginId]: req.body?.credential });     const result = await verifyAccountPlugin(pluginId, creds[pluginId] || {}, process.env);     res.setHeader("Cache-Control", "no-store");     if (!result.ok) { res.status(422).json({ ok: false, pluginId, error: result.error || "Connection verify nahi hua." }); return; }     res.json({ ok: true, pluginId, accountLabel: result.accountLabel || pluginId, connectedAt: Date.now() });   });   app.post("/api/plugins/disconnect", async (req, res) => {
    const { user } = await verifyRequestAuth(req);
    if (!user) {
      res.status(401).json({ error: "Please sign in with Google to manage plugin connections." });
      return;
    }
    const pluginId = typeof req.body?.pluginId === "string" ? req.body.pluginId.trim() : "";
    if (!pluginId || !getPluginById(pluginId)) {
      res.status(400).json({ error: "Unknown plugin ID." });
      return;
    }
    const result = await disconnectUserPluginConnection(process.env, user.sub, pluginId);
    if (!result.ok) {
      res.status(result.status || 503).json({
        error: result.error || "Failed to disconnect plugin.",
      });
      return;
    }
    const payload = buildPluginStatusResponse(process.env, true, result.connections);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, pluginId, ...payload });
  });

  // --- Website Builder APIs (quota, grounded income research, phased/one-go generation) ---
  async function loadWebsiteQuotaForReq(req: express.Request, tzOffsetMinutes?: number) {
    const { user } = await verifyRequestAuth(req);
    const quotaKey = user ? user.sub : `guest:${req.ip || "local"}`;
    const store = readStore();
    if (user && (process.env.SUPABASE_URL || "").trim() && (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim()) {
      const ws = await readOmniWorkspaceState(process.env, user.sub);
      if (ws.ok && ws.data.settings) {
        const rec = normalizeStoredWebsiteQuota(
          ws.data.settings._omniWebsiteQuota,
          Date.now(),
          tzOffsetMinutes
        );
        return { user, quotaKey, record: rec, supabaseSettings: ws.data.settings };
      }
    }
    const rec = normalizeStoredWebsiteQuota(
      store.websiteQuotas?.[quotaKey],
      Date.now(),
      tzOffsetMinutes
    );
    return { user, quotaKey, record: rec, supabaseSettings: null };
  }

  app.get("/api/websites/quota", async (req, res) => {
    const tzParam = req.query.tzOffset;
    const tzOffsetMinutes =
      typeof tzParam === "string" && tzParam !== "" && Number.isFinite(Number(tzParam))
        ? Number(tzParam)
        : undefined;
    const loaded = await loadWebsiteQuotaForReq(req, tzOffsetMinutes);
    const quota = getWebsiteQuotaSnapshot(loaded.record, Date.now(), tzOffsetMinutes);
    res.json({ quota });
  });

  app.post("/api/websites/research", async (req, res) => {
    const topic =
      typeof req.body?.topic === "string"
        ? req.body.topic.trim()
        : typeof req.body?.prompt === "string"
        ? req.body.prompt.trim()
        : "";
    if (!topic) {
      res.status(400).json({ error: "Please describe the income or online earning project idea first." });
      return;
    }

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      console.error("[omni/websites/research] Missing GEMINI_API_KEY in server environment");
      const research = await researchIncomeProjectWithGemini(topic.slice(0, 1200), "");
      res.json({ ok: true, research });
      return;
    }

    const research = await researchIncomeProjectWithGenAiSdk({
      topic: topic.slice(0, 1200),
      apiKey,
      client: ai as never,
    });
    res.json({ ok: true, research });
  });

  app.post("/api/websites/generate", async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
    const refineInstruction =
      typeof body.refineInstruction === "string" ? body.refineInstruction.trim().slice(0, 1200) : "";
    const rawStage = typeof body.stage === "string" ? body.stage.trim() : "full";
    const stage: WebsitePhaseId | "full" | "refine" =
      rawStage === "plan" ||
      rawStage === "design" ||
      rawStage === "content" ||
      rawStage === "build" ||
      rawStage === "preview" ||
      rawStage === "refine"
        ? rawStage
        : "full";
    const category = inferCategoryFromPrompt(
      prompt,
      typeof body.category === "string" ? (body.category as WebsiteCategoryId) : undefined
    );
    const siteId =
      typeof body.siteId === "string" && body.siteId.trim()
        ? body.siteId.trim().slice(0, 80)
        : `site_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const tzOffsetMinutes =
      typeof body.tzOffsetMinutes === "number" && Number.isFinite(body.tzOffsetMinutes)
        ? body.tzOffsetMinutes
        : undefined;
    const isRefinement = isLegitimateWebsiteRefinement(body, stage);
    const consumesSlotNow = !isRefinement && (stage === "full" || stage === "build");

    if (!prompt && !refineInstruction && !body.existingProject) {
      res.status(400).json({ error: "Please describe the website you want to build." });
      return;
    }

    const loaded = await loadWebsiteQuotaForReq(req, tzOffsetMinutes);
    let quotaSnapshot = getWebsiteQuotaSnapshot(loaded.record, Date.now(), tzOffsetMinutes);

    if (consumesSlotNow) {
      const consumed = consumeWebsiteQuotaSlot(loaded.record, {
        siteId,
        isRefinement: false,
        tzOffsetMinutes,
      });
      if (!consumed.allowed) {
        res.status(429).json({
          ok: false,
          limitReached: true,
          quota: consumed.snapshot,
          error: consumed.snapshot.exhaustedMessage,
        });
        return;
      }
      quotaSnapshot = consumed.snapshot;
      if (consumed.consumed) {
        const store = readStore();
        if (!store.websiteQuotas) store.websiteQuotas = {};
        store.websiteQuotas[loaded.quotaKey] = consumed.record;
        writeStore(store);

        if (loaded.user && loaded.supabaseSettings !== null) {
          await writeOmniWorkspacePart(process.env, loaded.user.sub, "settings", {
            ...loaded.supabaseSettings,
            _omniWebsiteQuota: consumed.record,
          }).catch(() => {});
        }
      }
    }

    const project = await generateWebsiteStageWithGemini(
      {
        stage,
        category,
        prompt: prompt || refineInstruction || "Professional custom website",
        refineInstruction,
        answers: (body.answers as Partial<WebsiteWizardAnswers>) || undefined,
        research: (body.research as WebsiteIncomeResearch | null) || null,
        existingProject: (body.existingProject as Partial<WebsiteProject>) || null,
        siteId,
        variantSeed: typeof body.variantSeed === "number" ? body.variantSeed : undefined,
      },
      (process.env.GEMINI_API_KEY || "").trim()
    );

    res.json({ ok: true, project, quota: quotaSnapshot });
  });

  // --- Share link APIs (Supabase, sign-in create, owner delete, user-shared label) ---   app.post("/api/share", async (req, res) => { const { user } = await verifyRequestAuth(req); if (!user) { res.status(401).json({ error: "Sign in to create a share link." }); return; } const v = validateSharePayload(req.body); if (!v.ok) { res.status(400).json({ error: v.error }); return; } const supaId = await createShare(process.env, user.sub, v.title, v.messages); if (supaId) { res.status(201).json({ id: supaId, label: "Shared by a user" }); return; } const id = createShareId(); const store = readStore(); store.shares[id] = { id, ownerId: user.sub, title: v.title, messages: v.messages, createdAt: Date.now() }; writeStore(store); res.status(201).json({ id, label: "Shared by a user" }); });   app.get("/api/share/:id", async (req, res) => { const supa = await getShare(process.env, req.params.id); if (supa) { res.json(supa); return; } const store = readStore(); const found = store.shares[req.params.id]; if (!found) { res.status(404).json({ error: "Shared conversation not found." }); return; } const { ownerId: _ownerId, ...pub } = found; res.json({ ...pub, sharedByUser: true, label: "Shared by a user" }); });   app.delete("/api/share/:id", async (req, res) => { const { user } = await verifyRequestAuth(req); if (!user) { res.status(401).json({ error: "Sign in to delete a share link." }); return; } if (await deleteShare(process.env, req.params.id, user.sub)) { res.json({ ok: true }); return; } const store = readStore(); const found = store.shares[req.params.id]; if (!found || found.ownerId !== user.sub) { res.status(404).json({ error: "Shared conversation not found." }); return; } delete store.shares[req.params.id]; writeStore(store); res.json({ ok: true }); });    // --- Helper to deduct credits safely ONLY on success ---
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

    const { user: chatUser } = await verifyRequestAuth(req);
    const userKey = chatUser?.sub ?? "__guest__";
    let credited = false;
    const {
      prompt = "",
      message = "",
      history = [],
      attachments = [],
      model: rawOmniModel = "omni-0.5",
      thinking: rawThinking = false,
      thinkingLevel: rawThinkingLevel = undefined,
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
      selectedPlugins: rawSelectedPlugins = [],
      pluginContext: _rawPluginContext = "",       pluginCredentials = undefined,
      isVoiceNote = false, clientTimeZone = undefined, clientNow = undefined,
    } = req.body ?? {};
    const omniModel = validateModelId(rawOmniModel);
    const verifiedOAuthIds = chatUser
      ? Object.keys(await loadUserPluginConnections(process.env, chatUser.sub).catch(() => ({})))
      : [];
    const selectedPlugins = sanitizeSelectedPluginsForUser(rawSelectedPlugins, {
      isSignedIn: Boolean(chatUser),
      verifiedOAuthPluginIds: verifiedOAuthIds,
    });

    const cleanPrompt = String(prompt || message || "").trim(); const dateTimeContext = resolveCurrentDateTime({ clientTimeZone, clientNow });
    const cleanContinuationPrefix = typeof continuationPrefix === "string" ? continuationPrefix : "";
    const firstName = sanitizeGreetingName(typeof userName === "string" ? userName : "");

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
    if (
      attachments.length === 0 &&
      isGreetingOrHowAreYou(cleanPrompt) &&
      !isUnderspecifiedVisualRequest(cleanPrompt, false) &&
      !isImageCreateIntent(cleanPrompt)
    ) {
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
      const dateReply = getBasicDateReply(cleanPrompt, dateTimeContext);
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

    if (attachments.length === 0 && isPureWeatherQuery(cleanPrompt)) { const wb = await gatherLivePluginData(cleanPrompt, selectedPlugins, { languagePreference }); const wr = wb.primaryWeatherResult; if (wr) { sendEvent({ type: "delta", text: wr.directReply }); sendEvent({ type: "done", text: wr.directReply, showNextStepLine: false, creditDeducted: 0, sources: wb.sources }); res.end(); return; } } // 3. Server-side Login Gate (plain text chat is free; image/video/personal files require verified Google ID token)
    const safeAttachments = Array.isArray(attachments) ? attachments : [];
    const hasImageAttachment = safeAttachments.some(
      (att: Record<string, unknown>) =>
        att?.type === "image" ||
        (typeof att?.mimeType === "string" && att.mimeType.startsWith("image/")) ||
        (typeof att?.dataUrl === "string" && att.dataUrl.startsWith("data:image/"))
    );
    const hasPersonalAttachment = safeAttachments.length > 0;
    const explainOnly = isMediaNegationOrExplainOnly(cleanPrompt);
    const followUpVisualPrompt =
      !explainOnly && !hasPersonalAttachment
        ? resolveVisualFollowUpPrompt(cleanPrompt, history)
        : null;
    const effectiveMediaPrompt = followUpVisualPrompt || cleanPrompt;
    const underspecifiedVisual =
      !explainOnly &&
      !hasPersonalAttachment &&
      isUnderspecifiedVisualRequest(effectiveMediaPrompt, hasImageAttachment);
    if (underspecifiedVisual) {
      const clarifyText = buildUnderspecifiedVisualReply(cleanPrompt);
      sendEvent({ type: "delta", text: clarifyText });
      sendEvent({
        type: "done",
        text: clarifyText,
        showNextStepLine: false,
        creditDeducted: 0,
      });
      res.end();
      return;
    }
    const imageEdit = isImageEditIntent(effectiveMediaPrompt, hasImageAttachment);
    const imageCreate = !explainOnly && !imageEdit && isImageCreateIntent(effectiveMediaPrompt);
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

    // 4. Never ask options/style/size/confirmation first — generate immediately with sensible defaults.
    // (Handled directly in step 5 below.)

    // 5. Real Gemini image generation & editing (authenticated requests only)
    if (imageCreate || imageEdit) {
      if (!verifiedUser) {
        const message = getLoginRequiredReply(cleanPrompt, imageEdit ? "edit" : "image");
        sendEvent({ type: "login_required", action: imageEdit ? "edit" : "image", message, text: message });
        sendEvent({ type: "done", text: message, showNextStepLine: false, creditDeducted: 0 });
        res.end();
        return;
      }
      const keySlots = getGeminiKeySlots(process.env);
      const geminiKey = keySlots[0]?.key || "";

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
      const posterPlan = !isEditWithSource ? extractPosterTextPlan(effectiveMediaPrompt) : null;
      const isPosterMode =
        !isEditWithSource &&
        (effectiveMediaPrompt.includes(POSTER_BACKGROUND_MARKER) || posterPlan !== null);
      const inferredAspectRatio =
        isPosterMode && !/\b(16:9|9:16|1:1|3:4|4:3|4:5|2:3|3:2|21:9)\b/.test(effectiveMediaPrompt)
          ? "4:5"
          : inferImageAspectRatio(effectiveMediaPrompt);

      sendEvent({
        type: "status",
        text: isEditWithSource ? "Editing your image..." : "Creating your image...",
      });

      const emitPosterTemplateFallback = () => {
        if (!posterPlan) return false;
        const caption = getImageSuccessCaption(cleanPrompt, false);
        sendEvent({
          type: "image",
          dataUrl: buildDeterministicPosterDataUrl(posterPlan),
          mimeType: "image/svg+xml",
          alt: cleanPrompt,
          aspectRatio: inferredAspectRatio,
          width: POSTER_CANVAS_WIDTH,
          height: POSTER_CANVAS_HEIGHT,
          edited: false,
          model: DETERMINISTIC_TEMPLATE_MODEL,
          fallbackUsed: true,
          provider: DETERMINISTIC_TEMPLATE_PROVIDER,
          posterMode: true,
          posterFallbackDisabled: true,
        });
        sendEvent({
          type: "done",
          text: caption,
          showNextStepLine: false,
          creditDeducted: 0,
        });
        return true;
      };

      const imgReservation = await reserveOmniAllowance(
        process.env,
        verifiedUser.sub,
        "images",
        isEditWithSource ? "chat_image_edit" : "chat_image_create"
      );
      if (!imgReservation.ok) {
        if (isPosterMode && imgReservation.reason !== "exhausted" && emitPosterTemplateFallback()) {
          res.end();
          return;
        }
        const errMsg = getImageErrorReply(cleanPrompt, 429, imgReservation.reason, isEditWithSource);
        sendEvent({ type: "delta", text: errMsg });
        sendEvent({ type: "done", text: errMsg, showNextStepLine: false, creditDeducted: 0, retryImagePrompt: cleanPrompt });
        res.end();
        return;
      }

      const isBriefRequest = effectiveMediaPrompt.trim().split(/\s+/).length <= 3;
      const promptForModel =
        isPosterMode && posterPlan && !effectiveMediaPrompt.includes(POSTER_BACKGROUND_MARKER)
          ? posterPlan.backgroundPrompt
          : effectiveMediaPrompt;
      const instructionText = buildEnrichedImagePrompt(promptForModel, {
        aspectRatio: inferredAspectRatio,
        isEdit: isEditWithSource,
        isPoster: isPosterMode || undefined,
        brief: isBriefRequest,
        forFallbackProvider: false,
      });

      try {
        const result = await callPublicImageChain(
          geminiKey,
          [...imageParts, { text: instructionText }],
          inferredAspectRatio,
          {
            onProgress: (statusText) => sendEvent({ type: "status", text: statusText }),
            isEdit: isEditWithSource,
            posterMode: isPosterMode,
          }
        );

        if (result.ok) {
          const caption = getImageSuccessCaption(cleanPrompt, isEditWithSource);
          sendEvent({
            type: "image",
            dataUrl: result.dataUrl,
            mimeType: result.mimeType,
            alt: cleanPrompt,
            aspectRatio: inferredAspectRatio,
            width: result.width,
            height: result.height,
            edited: isEditWithSource,
            model: result.model,
            fallbackUsed: Boolean(result.fallbackUsed),
            provider: result.provider || "gemini",
            ...(typeof result.keySlot === "number" ? { keySlot: result.keySlot } : {}),
            posterMode: isPosterMode,
          });
          sendEvent({
            type: "done",
            text: caption,
            showNextStepLine: false,
            creditDeducted: 0,
          });
        } else {
          if (isPosterMode) {
            const runtimeModels = await loadOmniRuntimeModelConfig(process.env);
            const posterDims = resolvePosterDimensions({ aspectRatio: inferredAspectRatio });
            const freeBgPrompt = posterPlan ? posterPlan.backgroundPrompt : promptForModel;
            const freeBg = await generatePollinationsFluxBackground(
              freeBgPrompt,
              inferredAspectRatio,
              {
                width: posterDims.width,
                height: posterDims.height,
                models: runtimeModels.pollinationsBackgroundModels,
                pollinationsEndpoint: runtimeModels.pollinationsEndpoint,
                pollinationsApiKey: (process.env.POLLINATIONS_API_KEY || "").trim() || undefined,
                onProgress: (statusText) => sendEvent({ type: "status", text: statusText }),
              }
            );
            if (freeBg.ok) {
              sendEvent({
                type: "image",
                dataUrl: freeBg.dataUrl,
                mimeType: freeBg.mimeType,
                alt: cleanPrompt,
                aspectRatio: inferredAspectRatio,
                width: freeBg.width ?? posterDims.width,
                height: freeBg.height ?? posterDims.height,
                edited: false,
                model: freeBg.model || POLLINATIONS_BACKGROUND_MODELS[0],
                fallbackUsed: true,
                provider: freeBg.provider || POLLINATIONS_BACKGROUND_PROVIDER,
                ...(typeof freeBg.seed === "number" ? { seed: freeBg.seed } : {}),
                posterMode: true,
              });
              sendEvent({
                type: "done",
                text: getImageSuccessCaption(cleanPrompt, false),
                showNextStepLine: false,
                creditDeducted: 0,
              });
              res.end();
              return;
            }
          }
          await refundOmniAllowance(process.env, imgReservation.reservation).catch(() => false);
          if (!(isPosterMode && emitPosterTemplateFallback())) {
            const errMsg = getImageErrorReply(cleanPrompt, result.status, result.errorStatus, isEditWithSource);
            sendEvent({ type: "delta", text: errMsg });
            sendEvent({ type: "done", text: errMsg, showNextStepLine: false, creditDeducted: 0, retryImagePrompt: cleanPrompt });
          }
        }
      } catch (err) {
        await refundOmniAllowance(process.env, imgReservation.reservation).catch(() => false);
        if (!(isPosterMode && emitPosterTemplateFallback())) {
          const errMsg = getImageErrorReply(
            cleanPrompt,
            500,
            err instanceof Error ? err.message : "IMAGE_PIPELINE_ERROR",
            isEditWithSource
          );
          sendEvent({ type: "delta", text: errMsg });
          sendEvent({ type: "done", text: errMsg, showNextStepLine: false, creditDeducted: 0, retryImagePrompt: cleanPrompt });
        }
      }
      res.end();
      return;
    }

    const brainIntent = detectBrainIntent(cleanPrompt, hasPersonalAttachment);
    const unconnectedReply = selectedPlugins.some((id) => ["github", "supabase", "chatgpt", "claude"].includes(id)) ? null : getUnconnectedServiceReply(brainIntent, cleanPrompt);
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

    const builtInFlags = getActiveBuiltInPluginFlags(selectedPlugins);
    const isPlaceQuery =
      needsPlaceOrLocalGrounding(cleanPrompt) || builtInFlags.forcePlaceGrounding;
    const childMode = isChildModeActive(cleanPrompt, Boolean(childModeFlag));
    const useMaps =
      attachments.length === 0 && (isMapsQuery(cleanPrompt) || builtInFlags.forcePlaceGrounding);
    const useSearch =
      !useMaps &&
      attachments.length === 0 &&
      (needsLiveSearch(cleanPrompt) || builtInFlags.forceLiveSearch);
    // Fetch real no-key live data for enabled built-in plugins (and weather queries)
    const liveBundle =
      attachments.length === 0
        ? await gatherLivePluginData(cleanPrompt, selectedPlugins, { languagePreference })
        : { results: [], combinedContext: "", sources: [] };
    const liveOkResults = liveBundle.results.filter((r) => r.ok);
    const liveFailedResults = liveBundle.results.filter((r) => !r.ok);
    const liveFallbackReply =
      liveOkResults.length > 0
        ? liveOkResults.map((r) => r.directReply).join("\n\n")
        : "";

  // #58 koi sawal error na de; AI jawab dega.
    
    const basePluginContext =
      Array.isArray(selectedPlugins) && selectedPlugins.length > 0
        ? buildSelectedPluginsPromptAddon(selectedPlugins)
        : "";
    const safeLiveContext = liveBundle.combinedContext
      ? wrapUntrustedContext("live_plugin_data", liveBundle.combinedContext, 6000)
      : "";
    const accountContextRaw = chatUser ? await gatherAccountPluginContext(cleanPrompt, selectedPlugins, sanitizeAccountPluginCredentials(pluginCredentials), process.env) : "";     const safeAccountContext = accountContextRaw ? wrapUntrustedContext("account_plugin_data", accountContextRaw, 8000) : "";     const resolvedPluginContext = [basePluginContext, safeLiveContext, safeAccountContext]
      .filter(Boolean)
      .join("\n\n");
    const safeMemoryContext =
      typeof memoryContext === "string" && memoryContext.trim()
        ? wrapUntrustedContext("user_memory", memoryContext, 2400)
        : "";
    const safeToolContext =
      typeof toolContext === "string" && toolContext.trim()
        ? wrapUntrustedContext("tool_context", toolContext, 2400)
        : "";
    const systemInstruction = ensureEpistemicPolicyIncluded(
      buildSystemInstruction(userName, "", cleanPrompt, {
        languagePreference: typeof languagePreference === "string" ? languagePreference : "auto",
        childMode,
        responseLength: typeof responseLength === "string" ? responseLength : "balanced",
        isPlaceQuery,
        memoryContext: safeMemoryContext,
        intent: brainIntent,
        toolContext: safeToolContext,
        pluginContext: resolvedPluginContext,
        liveSearchEnabled: useMaps || useSearch || liveOkResults.length > 0,
        isVoiceNote: Boolean(isVoiceNote), currentDateTimeContext: buildCurrentDateTimePromptContext(dateTimeContext),
      })
    );
    const { model: geminiModel, thinkingLevel } = mapOmniModel(
      omniModel,
      cleanPrompt,
      rawThinking,
      rawThinkingLevel
    );

    let chatReservation: OmniAllowanceReservation | null = null;
    let chatReservationSettled = false;

    // 5. Interactive MCQ Quiz Generation (one-by-one 4 radio options)
    if (attachments.length === 0 && isMcqRequest(cleanPrompt)) {
      sendEvent({ type: "status", text: "Creating interactive quiz..." });
      try {
        const mcqInteraction = await withRetry(() =>
          ai.interactions.create({
            model:
              geminiModel === OMNI_TIER_CHAT_MODELS["omni-0.5"]
                ? OMNI_TIER_CHAT_MODELS["search-agent"]
                : geminiModel,
            input: buildMcqQuizInput(cleanPrompt),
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
          mcq.questions = mcq.questions.map((q: Record<string, unknown>) =>
            typeof q?.explanation === "string"
              ? { ...q, explanation: guardEpistemicOutput(q.explanation, { userPrompt: cleanPrompt }).text }
              : q
          );
          chatReservationSettled = true;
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
              model: OMNI_TIER_CHAT_MODELS["search-agent"],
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
          if (chatReservation) {
            if (text.trim()) {
              chatReservationSettled = true;
            } else {
              await refundOmniAllowance(process.env, chatReservation);
              chatReservationSettled = true;
            }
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
      const primaryChatModel =
        useSearch && !cleanContinuationPrefix ? OMNI_TIER_CHAT_MODELS["search-agent"] : geminiModel;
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

        const allowSearch = searchEnabled && candidateModel === OMNI_TIER_CHAT_MODELS["search-agent"];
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
          const fallbackInteraction = await Promise.race([
            ai.interactions.create({
              ...streamConfig,
              stream: false,
            } as never) as Promise<{ status?: unknown; output_text?: string }>,
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error("FALLBACK_TIMEOUT")), 20000)
            ),
          ]);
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
        if (chatReservation) chatReservationSettled = true;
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
        const useLiveFallback =
          Boolean(liveFallbackReply) && looksLikeDisconnectedSearchRefusal(guardedFinal.text);
        const finalReplyText = useLiveFallback ? liveFallbackReply : guardedFinal.text;
        if (useLiveFallback) {
          sendEvent({ type: "delta", text: `\n\n${liveFallbackReply}` });
        }
        const combinedForTruncCheck = cleanContinuationPrefix
          ? `${cleanContinuationPrefix}${finalReplyText}`
          : finalReplyText;
        const finalTrunc = combinedForTruncCheck
          ? detectAnswerTruncation({
              text: combinedForTruncCheck,
              finishReason: lastFinishReason,
            })
          : { truncated: false, reasons: [] };
        sendEvent({
          type: "done",
          text: finalReplyText,
          showNextStepLine: false,
          creditDeducted: cost,
          credits: newCredits,
          model: omniModel,
          backendModel: winningModel || geminiModel,
          ...(liveBundle.sources.length > 0 ? { sources: liveBundle.sources } : {}),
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
        if (chatReservation && !chatReservationSettled) {
          await refundOmniAllowance(process.env, chatReservation);
          chatReservationSettled = true;
        }
        const exhaustedMsg = getFinalExhaustedReply(cleanPrompt);
        sendEvent({ type: "delta", text: exhaustedMsg });
        sendEvent({
          type: "done",
          text: exhaustedMsg,
          fallback: true,
          retryPrompt: cleanPrompt,
          showNextStepLine: false,
          creditDeducted: 0,
          model: omniModel,
          backendModel: winningModel || geminiModel,
        });
      }
      res.end();
    } catch (err: unknown) {
      if (chatReservation && !chatReservationSettled) {
        await refundOmniAllowance(process.env, chatReservation);
        chatReservationSettled = true;
      }
      console.error("Chat error:", err);
      const exhaustedMsg = getFinalExhaustedReply(cleanPrompt);
      sendEvent({ type: "delta", text: exhaustedMsg });
      sendEvent({
        type: "done",
        text: exhaustedMsg,
        fallback: true,
        retryPrompt: cleanPrompt,
        showNextStepLine: false,
        creditDeducted: 0,
      });
      res.end();
    }
  });

  // --- Gemini Omni AI video generation (Google ID token verified) ---
  app.post("/api/video/generate", async (req, res) => {
    const { user: verifiedUser } = await verifyRequestAuth(req);
    if (!verifiedUser) {
      res.status(401).json({ error: "Please sign in with Google to generate a video.", loginRequired: true });
      return;
    }
    try {
      const request = new Request("https://omni.local/api/video/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body || {}),
      });
      const response = await handleGeminiVideoRequest(request, process.env, verifiedUser.sub);
      const body = await response.text();
      res.status(response.status).type("application/json").send(body);
    } catch (error) {
      console.error("[omni/video] generation route failed", {
        error: error instanceof Error ? error.name : "UNKNOWN_ERROR",
      });
      res.status(503).json({ error: "Video generation is temporarily unavailable. Please retry shortly." });
    }
  });

  // --- Video Studio export endpoint (unlimited for signed-in users) ---
  app.post("/api/video/reserve", async (req, res) => {
    const { user: verifiedUser } = await verifyRequestAuth(req);
    if (!verifiedUser) {
      res.status(401).json({ error: "Please sign in with Google to export a video.", loginRequired: true });
      return;
    }
    res.status(200).json({
      reservationKey: `omni:video:${crypto.randomUUID()}`,
    });
  });

  app.post("/api/video/refund", async (req, res) => {
    const { user: verifiedUser } = await verifyRequestAuth(req);
    if (!verifiedUser) {
      res.status(401).json({ error: "Please sign in with Google again." });
      return;
    }
    res.status(200).json({ refunded: true });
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

    const keySlots = getGeminiKeySlots(process.env);
    const result = await executeOmniImageRequest({
      userId: verifiedUser.sub,
      apiKey: keySlots[0]?.key || "",
      env: process.env,
      body: (req.body ?? {}) as Record<string, unknown>,
    });

    res.status(result.status).json(result.body);
  });

  // --- Audio Transcription (Urdu / Roman Urdu / English) ---
  app.post("/api/transcribe", async (req, res) => {
    const { audioDataUrl = "", languageHint = "auto" } = req.body ?? {};
    const parsed = typeof audioDataUrl === "string" ? parseDataUrl(audioDataUrl) : null;
    if (!parsed || !parsed.mimeType.toLowerCase().startsWith("audio/")) {
      res.status(400).json({ error: "No valid audio received." });
      return;
    }
    const estBytes = Math.floor((parsed.data.length * 3) / 4);
    if (estBytes > 8 * 1024 * 1024) {
      res.status(413).json({ error: "Audio must be 8 MB or smaller." });
      return;
    }
    try {
      const interaction = await audioAi.interactions.create({
        model: GEMINI_TRANSCRIBE_MODELS[0],
        input: [
          {
            type: "audio",
            mime_type: parsed.mimeType,
            data: parsed.data,
          },
          {
            type: "text",
            text:
              languageHint?.startsWith("ja") ? "Transcribe accurately in Japanese." : languageHint?.startsWith("zh") ? "Transcribe accurately in Simplified Chinese." : languageHint?.startsWith("en") ? "Transcribe accurately in English." : languageHint === "ur-PK"
                ? "Transcribe accurately in Urdu script."
                : languageHint === "en-PK"
                ? "Transcribe accurately in Roman Urdu / English as spoken."
                : "Transcribe accurately in the spoken language (English, Japanese, Chinese, Urdu, or Roman Urdu).",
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
    const keySlots = getGeminiKeySlots(process.env);
    const apiKey = keySlots[0]?.key || "";
    if (!apiKey) {
      res.status(503).json({ error: "Cloud voice synthesis is not configured on this server." });
      return;
    }

    const { text = "", language = "auto", voiceType = "default" } = req.body ?? {};
    const rawText = typeof text === "string" ? text : "";
    if (rawText.length > 16000) {
      res.status(413).json({ error: "Text is too long for voice synthesis." });
      return;
    }
    const langStr = typeof language === "string" ? language.trim() : "auto";
    const cleanText = cleanTextForCloudTts(rawText, langStr);
    if (!cleanText) {
      res.status(400).json({ error: "No readable text provided." });
      return;
    }

    const { voiceName, isChild } = mapCloudTtsVoice(
      typeof voiceType === "string" ? voiceType : "default"
    );
    const ttsPrompt = buildCloudTtsPrompt(cleanText, { language: langStr, isChild });
    const runtimeModels = await loadOmniRuntimeModelConfig(process.env);
    const ttsModels = runtimeModels.ttsModels.length > 0 ? runtimeModels.ttsModels : [...GEMINI_TTS_MODELS];

    // 1) Primary: current Gemini 3.8 Flash TTS model chain (with key-slot rotation)
    for (const ttsModel of ttsModels) {
      for (const slot of keySlots) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 16000);
          try {
            const resp = await fetch(
              buildGeminiGenerateContentEndpoint(ttsModel),
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-goog-api-key": slot.key,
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
                      "X-Omni-TTS-Model": ttsModel,
                      "Access-Control-Expose-Headers": "X-Omni-TTS-Voice, X-Omni-TTS-Provider, X-Omni-TTS-Model",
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
          // try next key slot / model
        }
      }
    }

    // 2) Secondary server backup via audioAi (shared lite TTS model)
    try {
      const backupTtsModel = ttsModels[1] || GEMINI_TTS_MODELS[1];
      const interaction = await audioAi.interactions.create({
        model: backupTtsModel,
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
            "X-Omni-TTS-Model": backupTtsModel,
            "Access-Control-Expose-Headers": "X-Omni-TTS-Voice, X-Omni-TTS-Provider, X-Omni-TTS-Model",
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
  app.get("/api/health", async (req, res) => {
    const runProbe = req.query.probe === "1";
    const geminiKeySlots = getGeminiKeySlots(process.env).length;
    const hasKey = geminiKeySlots > 0;
    const hasCfRest = Boolean(
      process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && process.env.CLOUDFLARE_API_TOKEN?.trim()
    );
    const runtimeConfig = await loadOmniRuntimeModelConfig(process.env);
    const imageHealth = buildImageHealthReport({
      hasGeminiKey: hasKey,
      hasWorkersAi: hasCfRest,
      geminiKeySlotsConfigured: geminiKeySlots,
    });
    let probe: { pollinationsReachable: boolean; geminiConfigured: boolean; checkedAt: number } | undefined;
    if (runProbe) {
      let pollinationsReachable = false;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2_500);
      try {
        const pResp = await fetch(POLLINATIONS_ORIGIN, { method: "HEAD", signal: controller.signal });
        pollinationsReachable = pResp.status > 0;
      } catch {
        pollinationsReachable = false;
      } finally {
        clearTimeout(timer);
      }
      probe = {
        pollinationsReachable,
        geminiConfigured: hasKey,
        checkedAt: Date.now(),
      };
    }
    res.status(200).json({
      ok: true,
      service: "omni",
      time: Date.now(),
      checks: {
        chat: hasKey ? "configured" : "not-configured",
        geminiKeyRotation: geminiKeySlots > 1 ? "configured" : hasKey ? "single-key" : "not-configured",
        geminiKeySlotsConfigured: geminiKeySlots,
        workersAiChatModel: WORKERS_AI_CHAT_MODEL,
        workersAiWhisperModel: WORKERS_AI_WHISPER_MODEL,
        pollinationsApiKeyConfigured: Boolean(process.env.POLLINATIONS_API_KEY?.trim()),
        ...imageHealth,
        imageModels: runtimeConfig.imageModels,
        imageEndpoint: runtimeConfig.imageEndpoint,
        pollinationsEndpoint: runtimeConfig.pollinationsEndpoint || POLLINATIONS_IMAGE_BASE_URL,
        fallbackOrder: runtimeConfig.fallbackOrder || IMAGE_FALLBACK_ORDER,
        ttsModels: runtimeConfig.ttsModels || GEMINI_TTS_MODELS,
        transcribeModels: runtimeConfig.transcribeModels || GEMINI_TRANSCRIBE_MODELS,
        videoModel: runtimeConfig.videoModel || GEMINI_VIDEO_MODEL,
        models: runtimeConfig.chatModels || PUBLIC_CHAT_MODELS,
        modelConfigSource: runtimeConfig.source,
        supabaseModelConfig: runtimeConfig.source === "supabase-merged" ? "active" : "code-default",
        googleAuth: Boolean(process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID)
          ? "configured"
          : "not-configured",
        ...(probe ? { probe } : {}),
      },
    });
  });

  // --- Explicit PWA assets (never blocked by auth or SPA HTML fallback) ---
  const resolvePublicOrDistAsset = (filename: string): string | null => {
    const distCandidate = path.resolve(process.cwd(), "dist", filename);
    const publicCandidate = path.resolve(process.cwd(), "public", filename);
    if (process.env.NODE_ENV === "production" && fs.existsSync(distCandidate)) {
      return distCandidate;
    }
    if (fs.existsSync(publicCandidate)) return publicCandidate;
    if (fs.existsSync(distCandidate)) return distCandidate;
    return null;
  };

  app.get(["/manifest.json", "/manifest.webmanifest"], (_req, res) => {
    for (const [header, value] of Object.entries(OMNI_MANIFEST_HEADERS)) {
      res.setHeader(header, value);
    }
    res.status(200).send(OMNI_CANONICAL_MANIFEST_JSON);
  });

  app.get("/sw.js", (_req, res) => {
    const file = resolvePublicOrDistAsset("sw.js");
    if (!file) {
      res.status(404).end();
      return;
    }
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Service-Worker-Allowed", "/");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(file);
  });

  app.get("/offline.html", (_req, res) => {
    const file = resolvePublicOrDistAsset("offline.html");
    if (!file) {
      res.status(404).end();
      return;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.sendFile(file);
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
    app.get("*", (req, res) => {
      if (
        req.path.startsWith("/api/") ||
        /\.(?:js|mjs|css|json|webmanifest|png|jpg|jpeg|webp|svg|ico|woff2?|map)$/i.test(
          req.path
        )
      ) {
        res.status(404).end();
        return;
      }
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
