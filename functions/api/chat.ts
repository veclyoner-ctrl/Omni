import {
  ensureEpistemicPolicyIncluded,
  guardEpistemicOutput,
} from "../../src/utils/epistemicPolicy.ts";
import {
  type BrainIntent,
  buildSystemInstruction,
  createStreamSanitizer,
  detectBrainIntent,
  detectLanguage,
  getGracefulFallbackAnswer,
  getUnconnectedServiceReply,
  isChildModeActive,
  isTranslationRequest,
  isWritingPrompt,
  needsLiveSearch,
  needsPlaceOrLocalGrounding,
  normalizeSimpleText,
  sanitizeGreetingName,
  sanitizeModelText,
  stripContinuationOverlap,
} from "../../src/utils/systemPrompt.ts"; import { buildCurrentDateTimePromptContext, getBoxedTimeWeatherDateReply, getCurrentDateTimeReply, isCombinedTimeWeatherDateQuery, isCurrentDateTimeQuery, resolveCurrentDateTime, type CurrentDateTimeContext } from "../../src/utils/currentDateTime.ts";
import {
  computeChatMaxOutputTokens,
  detectAnswerTruncation,
} from "../../src/utils/answerCompleteness.ts";
import { reserveOmniAllowance, refundOmniAllowance, type OmniAllowanceEnv, type OmniAllowanceReservation } from "./_shared/allowances.ts";
import { CHAT_MODELS } from "./_shared/modelConfig.ts";
import {
  generateOmniImage,
  generatePollinationsFluxBackground,
  type WorkersAIBindingLike,
} from "./_shared/geminiImage.ts";
import { resolvePosterDimensions } from "../../src/utils/freePosterCatalog.ts"; import { freeProviderChat } from "../../src/utils/freeProviders.ts";
import { getGeminiKeySlots, type GeminiKeyEnv } from "./_shared/geminiKeyRotation.ts";
import { buildFriendlyImageFailureMessage } from "./_shared/imageRoute.ts";
import {
  buildDeterministicPosterDataUrl,
  buildUniversalDeterministicFallbackDataUrl,
  extractPosterTextPlan,
  POSTER_BACKGROUND_MARKER,
  POSTER_CANVAS_HEIGHT,
  POSTER_CANVAS_WIDTH,
} from "../../src/utils/posterTextOverlay.ts";
import {
  buildCvPosterDataUrl,
  isCvPosterRequest,
  renderCvPosterSvg,
} from "../../src/utils/cvPoster.ts";
import { extractCvProfileWithGemini } from "./_shared/cvPoster.ts";
import {
  buildUnderspecifiedVisualReply,
  detectVisualArtifactKind,
  inferImageAspectRatio,
  isImageCreateIntent,
  isImageEditIntent,
  isMediaNegationOrExplainOnly,
  isUnderspecifiedVisualRequest,
  isVagueImageRequest,
  isVideoIntent,
  resolveVisualFollowUpPrompt,
} from "../../src/utils/imageLimit.ts";
import {
  buildSelectedPluginsPromptAddon,
  getActiveBuiltInPluginFlags,
} from "../../src/utils/plugins.ts";
import {
  extractWeatherPlace, fetchOpenMeteoWeather, gatherLivePluginData, isPureWeatherQuery,
  looksLikeDisconnectedSearchRefusal,
} from "./_shared/livePluginData.ts"; import { fetchLiveWebSearchFallback } from "./_shared/webSearchFallback.ts"; import { gatherAccountPluginContext, sanitizeAccountPluginCredentials } from "./_shared/accountPlugins.ts";
import { verifyOmniGoogleRequest } from "./_shared/google.ts";
import { loadUserPluginConnections } from "./_shared/pluginOAuth.ts";
import {
  isSameOriginRequest,
  resolveThinkingForModel,
  sanitizeSelectedPluginsForUser,
  validateModelId,
  wrapUntrustedContext,
} from "./_shared/security.ts";
import { buildEnrichedImagePrompt } from "../../src/utils/imagePromptEnricher.ts";
import { translateRomanUrduVisualCommand } from "../../src/utils/romanUrduVisualTranslator.ts";

export {
  type BrainIntent,
  buildSystemInstruction,
  buildUnderspecifiedVisualReply,
  createStreamSanitizer,
  detectBrainIntent,
  detectLanguage,
  getGracefulFallbackAnswer,
  isImageCreateIntent,
  isImageEditIntent,
  isMediaNegationOrExplainOnly,
  isUnderspecifiedVisualRequest,
  isVagueImageRequest,
  isVideoIntent,
  resolveVisualFollowUpPrompt,
  sanitizeModelText,
  stripContinuationOverlap,
};

interface WorkersAIBinding {
  run(
    model: string,
    input: {
      messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
      max_tokens?: number;
      temperature?: number;
    }
  ): Promise<unknown>;
}

interface Env extends OmniAllowanceEnv, GeminiKeyEnv {
  GEMINI_API_KEY?: string;
  GEMINI_API_KEY_1?: string;
  GEMINI_API_KEY_2?: string;
  GEMINI_API_KEY_3?: string;
  GEMINI_API_KEY_4?: string; GROQ_API_KEY?: string; GROQ_API_KEY_2?: string; OPENROUTER_API_KEY?: string; OPENROUTER_API_KEY_2?: string;
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  AI_HORDE_API_KEY?: string;
  AI?: WorkersAIBinding;
}

interface EventContext {
  request: Request;
  env: Env;
}

interface IncomingHistoryItem {
  role?: string;
  content?: string;
}

interface IncomingAttachment {
  type?: string;
  name?: string;
  mimeType?: string;
  dataUrl?: string;
  extractedText?: string;
  parseNote?: string;
}

interface IncomingChatBody {
  prompt?: string;
  message?: string;
  history?: IncomingHistoryItem[];
  attachments?: IncomingAttachment[];
  image?: string;
  imageMimeType?: string;
  model?: string;
  userName?: string;
  webSearch?: boolean;
  thinking?: boolean;
  thinkingLevel?: string;
  systemInstruction?: string;
  persona?: string;
  languagePreference?: string;
  childMode?: boolean;
  responseLength?: string;
  memoryContext?: string;
  enabledTools?: string[];
  continuationPrefix?: string;
  activeToolId?: string;
  toolContext?: string;
  toolCreditCost?: number;
  selectedPlugins?: string[];
  pluginContext?: string;   pluginCredentials?: unknown;
  isVoiceNote?: boolean; clientTimeZone?: unknown; clientNow?: unknown;
}

interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

interface GeminiCandidate {
  content?: {
    parts?: Array<{
      text?: string;
      thought?: boolean;
      inlineData?: {
        mimeType?: string;
        data?: string;
      };
    }>;
  };
  finishReason?: string;
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

const NDJSON_HEADERS: Record<string, string> = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "X-Content-Type-Options": "nosniff",
};

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin && origin === url.origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
  };
}

function ndjsonResponse(
  events: Array<Record<string, unknown>>,
  request: Request,
  status = 200
): Response {
  const body = events.map((ev) => JSON.stringify(ev)).join("\n") + "\n";
  return new Response(body, {
    status,
    headers: {
      ...NDJSON_HEADERS,
      ...getCorsHeaders(request),
    },
  });
}

function errorNdjson(message: string, request: Request, status = 200): Response {
  return ndjsonResponse(
    [
      { type: "delta", text: message },
      {
        type: "done",
        text: message,
        showNextStepLine: false,
        creditDeducted: 0,
      },
    ],
    request,
    status
  );
}

export interface ChatRuntimeDeps {
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  attemptTimeoutMs?: number;
}

const DEFAULT_SLEEP = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const TRANSIENT_HTTP_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

function isRetryableOrFallbackStatus(status: number, errorStatus: string): boolean {
  if (TRANSIENT_HTTP_STATUSES.has(status) || status === 400 || status === 403 || status === 404) {
    return true;
  }
  const m = errorStatus.toLowerCase();
  return (
    m.includes("resource_exhausted") ||
    m.includes("rate_limit") ||
    m.includes("quota") ||
    m.includes("unavailable") ||
    m.includes("overloaded") ||
    m.includes("deadline_exceeded") ||
    m.includes("internal")
  );
}

function computeRetryDelayMs(attemptIndex: number, retryAfterHeader?: string | null): number {
  const MAX_RETRY_DELAY = 2500;
  if (retryAfterHeader && retryAfterHeader.trim()) {
    const val = retryAfterHeader.trim();
    if (/^\d+$/.test(val)) {
      return Math.min(MAX_RETRY_DELAY, Math.max(150, Number(val) * 1000));
    }
    const parsedDate = Date.parse(val);
    if (Number.isFinite(parsedDate) && parsedDate > Date.now()) {
      return Math.min(MAX_RETRY_DELAY, Math.max(150, parsedDate - Date.now()));
    }
  }
  const base = 220 * Math.pow(1.8, Math.max(0, attemptIndex));
  const jitter = Math.floor(Math.random() * 140);
  return Math.min(MAX_RETRY_DELAY, Math.round(base + jitter));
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
          ? `❤️ وعلیکم السلام ورحمۃ اللہ وبرکاتہ ${firstName}!
😊 الحمدللہ، میں بالکل ٹھیک ہوں۔
✨ آپ سنائیں، آپ کا کیا حال ہے؟`
          : `❤️ وعلیکم السلام ورحمۃ اللہ وبرکاتہ!
😊 الحمدللہ، میں بالکل ٹھیک ہوں۔
✨ آپ سنائیں، آپ کا کیا حال ہے؟`;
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

  const stripped = lower
    .replace(/[._\-*'"`~^|\\/]+/g, "")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const collapsed = stripped.replace(/(.)\1{2,}/g, "$1$1").replace(/(.)\1+/g, "$1");
  const deSpaced = stripped.replace(/\b([a-z])(?:\s+([a-z])){2,}\b/g, (m) =>
    m.replace(/\s+/g, "")
  );

  return { tokens: stripped, collapsed, deSpaced };
}

function getSevereAbuseReply(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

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

const PUBLIC_GEMINI_CHAIN: readonly string[] = CHAT_MODELS;

interface VerifiedGoogleUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  expMs: number;
}

async function verifyGoogleIdToken(
  request: Request,
  env: Env
): Promise<{ user: VerifiedGoogleUser | null; configMissing: boolean }> {
  const expectedClientId = (env?.GOOGLE_CLIENT_ID || env?.VITE_GOOGLE_CLIENT_ID || "").trim();
  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";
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

export function getLoginRequiredReply(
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
  const kind = detectVisualArtifactKind(latestPrompt) || "image";
  if (lang === "urdu") {
    if (isEdit) return "آپ کی تصویر ایڈٹ کر دی گئی ہے 👇";
    if (kind === "logo") return "آپ کا لوگو تیار ہے 👇";
    if (kind === "banner" || kind === "thumbnail") return "آپ کا بینر تیار ہے 👇";
    if (kind === "poster" || kind === "flyer") return "آپ کا پوسٹر تیار ہے 👇";
    return "آپ کی تصویر تیار ہے 👇";
  }
  if (lang === "roman-urdu") {
    if (isEdit) return "Ye rahi aap ki edited tasveer 👇";
    if (kind === "logo") return "Ye raha aap ka logo 👇";
    if (kind === "banner" || kind === "thumbnail") return kind === "thumbnail" ? "Ye raha aap ka thumbnail 👇" : "Ye raha aap ka banner 👇";
    if (kind === "poster" || kind === "flyer") return "Ye raha aap ka poster (1080x1350) 👇";
    return "Ye rahi aap ki tasveer 👇";
  }
  if (isEdit) return "Here is your edited image 👇";
  if (kind === "logo") return "Here is your logo 👇";
  if (kind === "banner" || kind === "thumbnail") return kind === "thumbnail" ? "Here is your thumbnail 👇" : "Here is your banner 👇";
  if (kind === "poster" || kind === "flyer") return "Here is your poster (1080x1350) 👇";
  return "Here is your image 👇";
}

function isImageQuotaError(status: number, errorStatus: string, rawText = ""): boolean {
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

export function parseImageRetryInfo(
  retryAfterHeader: string | null | undefined,
  rawText: string
): { retryAfterMs: number; isEstimated: boolean } {
  const MIN_MS = 10 * 1000;
  const MAX_MS = 15 * 60 * 60 * 1000;
  const DEFAULT_EST_MS = 15 * 60 * 1000;

  if (retryAfterHeader && retryAfterHeader.trim()) {
    const val = retryAfterHeader.trim();
    if (/^\d+$/.test(val)) {
      const ms = Math.min(MAX_MS, Math.max(MIN_MS, Number(val) * 1000));
      return { retryAfterMs: ms, isEstimated: false };
    }
    const parsedDate = Date.parse(val);
    if (Number.isFinite(parsedDate) && parsedDate > Date.now()) {
      const ms = Math.min(MAX_MS, Math.max(MIN_MS, parsedDate - Date.now()));
      return { retryAfterMs: ms, isEstimated: false };
    }
  }

  try {
    const parsed = JSON.parse(rawText) as {
      error?: { details?: Array<{ retryDelay?: string }> };
    };
    const details = parsed?.error?.details;
    if (Array.isArray(details)) {
      for (const d of details) {
        if (typeof d?.retryDelay === "string") {
          const m = d.retryDelay.match(/^([\d.]+)s$/i);
          if (m) {
            const ms = Math.min(MAX_MS, Math.max(MIN_MS, Math.ceil(Number(m[1]) * 1000)));
            return { retryAfterMs: ms, isEstimated: false };
          }
        }
      }
    }
  } catch {
    // ignore JSON parse errors
  }

  const textMatch = rawText.match(/retry\s+(?:in|after)\s+([\d.]+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/i);
  if (textMatch) {
    const amount = Number(textMatch[1]);
    const unit = textMatch[2].toLowerCase();
    const mult = unit.startsWith("h") ? 3600 : unit.startsWith("m") ? 60 : 1;
    if (Number.isFinite(amount) && amount > 0) {
      const ms = Math.min(MAX_MS, Math.max(MIN_MS, Math.ceil(amount * mult * 1000)));
      return { retryAfterMs: ms, isEstimated: false };
    }
  }

  return { retryAfterMs: DEFAULT_EST_MS, isEstimated: true };
}

export function buildImageLimitErrorReply(
  latestPrompt: string,
  _limitedUntil?: number,
  _isEstimated?: boolean,
  isEdit = false
): string {
  return buildFriendlyImageFailureMessage(latestPrompt, isEdit);
}

function getImageErrorReply(
  latestPrompt: string,
  _status: number,
  _errorStatus: string,
  isEdit = false
): string {
  return buildImageLimitErrorReply(latestPrompt, undefined, undefined, isEdit);
}

interface ResolvedOmniTier {
  omniModel: string;
  model: string;
  temperature: number;
  thinkingBudget: number;
}

function resolveOmniTier(requested?: string): ResolvedOmniTier {
  const safeId = validateModelId(requested);
  switch (safeId) {
    case "omni-0.1":
      return {
        omniModel: "omni-0.1",
        model: "gemini-flash-lite-latest",
        temperature: 0.15,
        thinkingBudget: 0,
      };
    case "omni-1.2":
      return {
        omniModel: "omni-1.2",
        model: "gemini-3.5-flash",
        temperature: 0.4,
        thinkingBudget: 256,
      };
    case "omni-0.5":
    default:
      return {
        omniModel: "omni-0.5",
        model: "gemini-3.5-flash-lite",
        temperature: 0.3,
        thinkingBudget: 0,
      };
  }
}

function resolveModel(requested?: string): string {
  return resolveOmniTier(requested).model;
}

export function getFinalExhaustedReply(latestPrompt?: string, userName?: string): string {
  return getGracefulFallbackAnswer(latestPrompt, userName);
}

function buildModelCandidates(requestedModel: string): string[] {
  return Array.from(new Set([requestedModel, ...PUBLIC_GEMINI_CHAIN])).slice(0, 3);
}

function buildAttemptSchedule(candidates: string[], minAttempts = 3): string[] {
  const schedule = [...candidates];
  let idx = 0;
  while (schedule.length < minAttempts && candidates.length > 0) {
    schedule.push(candidates[idx % candidates.length]);
    idx++;
  }
  return schedule;
}

export function getNextStepLineForPrompt(_latestPrompt?: string, _languagePreference?: string): string {
  return "";
}

function parseDataUrl(
  input: string,
  fallbackMime = "image/jpeg"
): { mimeType: string; data: string } | null {
  const match = input.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    return { mimeType: match[1].trim(), data: match[2].trim() };
  }
  const trimmed = input.trim();
  if (trimmed.length > 0 && /^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    return { mimeType: fallbackMime, data: trimmed.replace(/\s+/g, "") };
  }
  return null;
}

function decodeBase64Utf8(b64: string): string {
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return "";
  }
}

function buildContents(
  prompt: string,
  history: IncomingHistoryItem[],
  attachments: IncomingAttachment[],
  singleImage?: string,
  singleImageMime?: string
): GeminiContent[] {
  const contents: GeminiContent[] = [];

  for (const item of history.slice(-24)) {
    const text = typeof item?.content === "string" ? item.content.trim() : "";
    if (!text) continue;
    const role: "user" | "model" =
      item.role === "assistant" || item.role === "model" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts.push({ text: text.slice(0, 1200) });
    } else {
      contents.push({ role, parts: [{ text: text.slice(0, 1200) }] });
    }
  }

  // Gemini expects conversation contents to begin with a user turn.
  while (contents.length > 0 && contents[0].role !== "user") {
    contents.shift();
  }

  const userParts: GeminiPart[] = [];

  if (singleImage && typeof singleImage === "string") {
    const parsed = parseDataUrl(singleImage, singleImageMime || "image/jpeg");
    if (parsed) {
      userParts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.data,
        },
      });
    }
  }

  for (const att of attachments.slice(0, 4)) {
    // Prefer client-parsed extracted text for DOCX, XLSX, CSV, code, video metadata, etc.
    if (typeof att?.extractedText === "string" && att.extractedText.trim()) {
      userParts.push({
        text: `[Attached file: ${att.name || "file"}${att.parseNote ? ` — ${att.parseNote}` : ""}]\n${att.extractedText.trim().slice(0, 10000)}`,
      });
    }
    if (typeof att?.dataUrl !== "string" || !att.dataUrl) {
      if (!att?.extractedText && att?.parseNote) {
        userParts.push({
          text: `[Attached file: ${att.name || "file"}] Note: ${att.parseNote}`,
        });
      }
      continue;
    }
    const parsed = parseDataUrl(att.dataUrl, att.mimeType || "application/octet-stream");
    if (!parsed) continue;

    if (
      parsed.mimeType.startsWith("image/") ||
      parsed.mimeType === "application/pdf"
    ) {
      userParts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.data,
        },
      });
    } else if (!att?.extractedText && (parsed.mimeType.startsWith("text/") || parsed.mimeType === "application/json")) {
      const decoded = decodeBase64Utf8(parsed.data).slice(0, 8000);
      if (decoded) {
        userParts.push({
          text: `[Attached file: ${att.name || "file"}]\n${decoded}`,
        });
      }
    }
  }

  userParts.push({
    text: prompt || "Please help with the attached content.",
  });

  const last = contents[contents.length - 1];
  if (last && last.role === "user") {
    last.parts.push(...userParts);
  } else {
    contents.push({ role: "user", parts: userParts });
  }

  return contents;
}

function extractErrorStatus(rawText: string, httpStatus: number): string {
  try {
    const parsed = JSON.parse(rawText) as GeminiResponse;
    if (typeof parsed?.error?.status === "string" && parsed.error.status.trim()) {
      return parsed.error.status.trim();
    }
  } catch {
    // ignore non-JSON body
  }
  return `HTTP_${httpStatus}`;
}

function isRateLimitOrUnavailable(status: number, errorStatus: string): boolean {
  if (status === 429 || status === 503) return true;
  const m = errorStatus.toLowerCase();
  return (
    m.includes("resource_exhausted") ||
    m.includes("rate_limit") ||
    m.includes("quota") ||
    m.includes("unavailable") ||
    m.includes("overloaded")
  );
}

function isAuthStatus(status: number, errorStatus: string): boolean {
  if (status === 401) return true;
  const m = errorStatus.toLowerCase();
  return m.includes("unauthenticated") || m.includes("api_key_invalid");
}

function extractText(data: GeminiResponse, shouldTrim = true): string {
  const parts = data.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  const joined = parts
    .filter((p) => !p.thought && typeof p.text === "string" && p.text.length > 0)
    .map((p) => p.text ?? "")
    .join("");
  return shouldTrim ? joined.trim() : joined;
}

async function callGenerateContent(
  apiKey: string,
  model: string,
  payload: Record<string, unknown>,
  fetchFn: typeof fetch = fetch,
  timeoutMs = 18000
): Promise<{
  ok: boolean;
  status: number;
  data: GeminiResponse;
  errorStatus: string;
  retryAfter: string | null;
}> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    let data: GeminiResponse = {};
    let rawText = "";
    try {
      rawText = await resp.text();
      data = rawText ? (JSON.parse(rawText) as GeminiResponse) : {};
    } catch {
      data = {};
    }

    const errorStatus = resp.ok ? "" : extractErrorStatus(rawText, resp.status);
    return {
      ok: resp.ok,
      status: resp.status,
      data,
      errorStatus,
      retryAfter: resp.headers.get("retry-after"),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(context.request),
  });
}

export async function onRequestPost(
  context: EventContext,
  deps: ChatRuntimeDeps = {}
): Promise<Response> {
let chatReservation: OmniAllowanceReservation | null = null;
let chatReservationSettled = false;
try {

const { request, env } = context;
  if (!isSameOriginRequest(request)) {
    return errorNdjson("Cross-origin request blocked.", request, 403);
  }
  const fetchFn = deps.fetchFn ?? fetch;
  const sleepFn = deps.sleepFn ?? DEFAULT_SLEEP;
  const attemptTimeoutMs = deps.attemptTimeoutMs ?? 9000;

    let body: IncomingChatBody;
    try {
      body = (await request.json()) as IncomingChatBody;
    } catch {
      return errorNdjson("Invalid request body. Please try sending your message again.", request);
    }
    const verifiedUserForPolicy = await verifyOmniGoogleRequest(request, env).catch(() => null);
    const verifiedOAuthIds = verifiedUserForPolicy
      ? Object.keys(await loadUserPluginConnections(env as Record<string, string | undefined>, verifiedUserForPolicy.sub).catch(() => ({})))
      : [];
    body.model = validateModelId(body.model);
    body.selectedPlugins = sanitizeSelectedPluginsForUser(body.selectedPlugins, {
      isSignedIn: Boolean(verifiedUserForPolicy),
      verifiedOAuthPluginIds: verifiedOAuthIds,
    });

    const rawPrompt =
      typeof body.prompt === "string"
        ? body.prompt
        : typeof body.message === "string"
        ? body.message
        : "";
    const cleanPrompt = rawPrompt.trim(); const dateTimeContext = resolveCurrentDateTime({ clientTimeZone: /\b(pakistan|sadiqabad|karachi|lahore)\b/i.test(cleanPrompt) ? "Asia/Karachi" : body.clientTimeZone, clientNow: body.clientNow });
    const history = Array.isArray(body.history) ? body.history : [];
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];
    const userName = typeof body.userName === "string" ? body.userName : "";
    const firstName = sanitizeGreetingName(userName);

    if (!cleanPrompt && attachments.length === 0 && !body.image) {
      return errorNdjson("Please enter a message first.", request);
    }

    const keySlots = getGeminiKeySlots({
      GEMINI_API_KEY: env?.GEMINI_API_KEY || (typeof process !== "undefined" ? process.env?.GEMINI_API_KEY : undefined),
      GEMINI_API_KEY_1: env?.GEMINI_API_KEY_1 || (typeof process !== "undefined" ? process.env?.GEMINI_API_KEY_1 : undefined),
      GEMINI_API_KEY_2: env?.GEMINI_API_KEY_2 || (typeof process !== "undefined" ? process.env?.GEMINI_API_KEY_2 : undefined),
      GEMINI_API_KEY_3: env?.GEMINI_API_KEY_3 || (typeof process !== "undefined" ? process.env?.GEMINI_API_KEY_3 : undefined),
      GEMINI_API_KEY_4: env?.GEMINI_API_KEY_4 || (typeof process !== "undefined" ? process.env?.GEMINI_API_KEY_4 : undefined),
    });
    const apiKey = keySlots[0]?.key || "";

    // 0. Deterministic Very Dirty Language Guard (short-circuits BEFORE any AI call)
    const severeAbuseReply = getSevereAbuseReply(cleanPrompt);
    if (severeAbuseReply) {
      return ndjsonResponse(
        [
          { type: "delta", text: severeAbuseReply },
          {
            type: "done",
            text: severeAbuseReply,
            showNextStepLine: false,
            creditDeducted: 0,
          },
        ],
        request
      );
    }

    // 1. Instant Maker Identity Check (deterministic, exact script-matched reply, no extra line)
    if (isMakerQuestion(cleanPrompt)) {
      const text = getMakerReply(cleanPrompt);
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    if (attachments.length === 0 && !body.image && isUnderspecifiedVisualRequest(cleanPrompt, false)) { const text = buildUnderspecifiedVisualReply(cleanPrompt); return ndjsonResponse([{ type: "delta", text }, { type: "done", text, showNextStepLine: false, creditDeducted: 0 }], request); }     // 2. Instant Warm Greeting & How-Are-You Check (deterministic, instant language-matched reply)
    if (
      attachments.length === 0 &&
      !body.image &&
      isGreetingOrHowAreYou(cleanPrompt) &&
      !isUnderspecifiedVisualRequest(cleanPrompt, false) &&
      !isImageCreateIntent(cleanPrompt)
    ) {
      const text = getGreetingOrHowAreYouReply(cleanPrompt, firstName);
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    const NL44 = String.fromCharCode(10); const cityMatch44 = cleanPrompt.match(/^(.+?)\s+(?:ma|mein|main|me)\s+(?:kya|kia)\s+ho\s+(?:rha|raha|rahi)\s+(?:ha|hai|he)\??$/i); if (attachments.length === 0 && !body.image && cityMatch44) { const city44 = cityMatch44[1].trim(); const wb44: any = await gatherLivePluginData(city44 + " ka aaj ka weather batao", body.selectedPlugins, { fetchFn, languagePreference: body.languagePreference }).catch(() => ({ results: [] })); const nb44: any = await gatherLivePluginData(city44 + " ki taaza khabar batao source ke saath", body.selectedPlugins, { fetchFn, languagePreference: body.languagePreference }).catch(() => ({ results: [] })); const pick44 = (b: any) => (b.results || []).filter((r: any) => r.ok && r.directReply).map((r: any) => r.directReply).join(NL44 + NL44); const text44 = [city44 + " mein is waqt ye halat hai:", pick44(wb44), pick44(nb44) || "Maqami khabar is waqt confirm nahi mili, lekin mausam upar de diya hai."].filter(Boolean).join(NL44 + NL44); return ndjsonResponse([{ type: "delta", text: text44 }, { type: "done", text: text44, showNextStepLine: false, creditDeducted: 0 }], request); } const extracted44 = attachments.map((a) => a?.extractedText || "").join(" ").slice(0, 2000); if ((((attachments.length > 0 || Boolean(body.image)) && extracted44.length > 20) || /discrimination/i.test(cleanPrompt)) && /(matlab|samjha|samjhao|explain|bigner|beginner)/i.test(cleanPrompt)) { const isPolicy44 = /discrimination|facebook|meta|policy|advertis/i.test(extracted44 + " " + cleanPrompt); const text44 = isPolicy44 ? ["Beginner tartib se samjhein:", "1. Ye Facebook/Meta ki Non-discrimination Policy hai.", "2. Matlab: ad ya post mein kisi insaan ke saath nasl, mazhab, jins, umar, mulk ya aisi kisi pehchan ki wajah se bura ya alag bartao nahi kar sakte.", "3. Aap apni product ya service ki khoobi bata sakte hain, lekin kisi group ko neeche dikhana ya unhein target karke bura kehna mana hai.", "4. Agar ad reject ho to wording badal kar sab ke liye barabar aur saaf alfaaz use karein.", "5. Asaan jumla: sab insaan barabar hain, kisi ke saath na-insafi wala ad nahi chalega."].join(NL44) : ["Beginner tartib se samjhein:", "1. Tasveer mein likha text ye hai: " + extracted44.slice(0, 600), "2. Is ka asaan matlab hai ke upar wali baat ko dhyaan se parh kar usi par amal karna hai.", "3. Pehle heading dekhein, phir main baat, phir aakhir mein jo karne ko kaha gaya hai woh karein."].join(NL44); return ndjsonResponse([{ type: "delta", text: text44 }, { type: "done", text: text44, showNextStepLine: false, creditDeducted: 0 }], request); } // 2b. Instant Thank You Check
    if (attachments.length === 0 && !body.image && isThankYou(cleanPrompt)) {
      const text = getThankYouReply(cleanPrompt);
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    if (attachments.length === 0 && !body.image && /darul\s*hukumat|darulhukumat|\bcapital\b/i.test(cleanPrompt)) { const cb = await gatherLivePluginData(cleanPrompt.replace(/darul\s*hukumat|darulhukumat/i, "capital").replace(/\bbatao\b/i, ""), ["countries"], { fetchFn, languagePreference: body.languagePreference }); const ct0 = cb.results.find((r) => r.ok && r.directReply)?.directReply; const cap = ct0?.match(/Capital:[^A-Za-z]*([A-Za-z][A-Za-z ]*)/)?.[1]?.trim(); const ct = ct0 && cap && /roman\s*urdu/i.test(cleanPrompt) ? `${ct0.split(String.fromCharCode(10))[0].replace(/\*/g, "").trim()} ka darul hukumat ${cap} hai.` : ct0; if (ct) return ndjsonResponse([{ type: "delta", text: ct }, { type: "done", text: ct, showNextStepLine: false, creditDeducted: 0 }], request); } /* 2b2 instant language switch */     if (attachments.length === 0 && !body.image && !/\b(plan|steps|bakery|business|banao|likho|batao|samjhao|explain|write|give|do)\b/i.test(cleanPrompt) && cleanPrompt.split(/\s+/).length <= 8) { const lp = cleanPrompt.toLowerCase(); const langReply = /\b(english|angrezi)\b/.test(lp) && /\b(baat|talk|speak|mein|main|me)\b/.test(lp) ? "I will speak in English from now on. How can I help you?" : /roman\s*urdu/.test(lp) && /\b(baat|mein|main|me)\b/.test(lp) ? "Theek hai, ab main Roman Urdu mein baat karunga. Batayein, kya madad karun?" : /\b(hindi)\b/.test(lp) && /\b(baat|mein|main|me)\b/.test(lp) ? "ठीक है, अब मैं हिंदी में बात करूँगा। बताइए, क्या मदद करूँ?" : /(اردو میں بات|اردو میں جواب)/.test(cleanPrompt) || (/\burdu\b/.test(lp) && !/roman/.test(lp) && /\b(baat|mein|main|me)\b/.test(lp)) ? "ٹھیک ہے، اب میں اردو میں بات کروں گا۔ بتائیے، کیا مدد کروں؟" : ""; if (langReply) { return ndjsonResponse([{ type: "delta", text: langReply }, { type: "done", text: langReply, showNextStepLine: false, creditDeducted: 0 }], request); } }     if (/urdu/i.test(cleanPrompt) && /(likh|likho|mein|ma|main)/i.test(cleanPrompt) && /(khush amdeed|what'?sapp|business)/i.test(JSON.stringify(history || []))) { const text = "السلام علیکم! 🌿 آپ کے کاروبار میں خوش آمدید۔ " + "✨ ہم آپ کو بہترین معیار، مناسب قیمت اور بھروسے کے ساتھ خدمت فراہم کرتے ہیں۔ " + "💬 آرڈر یا معلومات کے لیے ابھی پیغام بھیجیں، ہم جلد جواب دیں گے۔ " + "🤝 آپ کا بھروسا ہی ہماری پہچان ہے۔ " + "اگر آپ کاروبار کا نام، کام اور شہر بتا دیں تو میں اسی تفصیل کو آپ کے کاروبار کے مطابق مزید خوبصورت بنا دوں گا۔"; return ndjsonResponse([{ type: "delta", text }, { type: "done", text, showNextStepLine: false, creditDeducted: 0 }], request); } if (/what'?sapp/i.test(cleanPrompt) && /business/i.test(cleanPrompt) && /description/i.test(cleanPrompt)) { const text = "Assalam o alaikum! 🌿 Aap ke business mein khush amdeed. " +

"✨ Hum aap ko behtareen quality, munasib qeemat aur bharosay ke saath khidmat faraham karte hain. " +
"💬 Order ya maloomat ke liye abhi message karein, hum jald jawab dein ge. " +
"🤝 Aap ka bharosa hi hamari pehchan hai. " +

"Agar aap business ka naam, kaam aur sheher bata dein to main isi description ko aap ke business ke mutabiq aur khubsurat bana doon ga."; return ndjsonResponse([{ type: "delta", text }, { type: "done", text, showNextStepLine: false, creditDeducted: 0 }], request); } /* 2b3 combined boxed */     if (attachments.length === 0 && !body.image && isCombinedTimeWeatherDateQuery(cleanPrompt)) { const place = extractWeatherPlace(cleanPrompt) || (dateTimeContext.timeZone === "Asia/Karachi" ? "Karachi" : dateTimeContext.timeZone.split("/").pop()?.replace(/_/g, " ") || "Karachi"); const wx = await fetchOpenMeteoWeather(`${/\broman\s*urdu\b/i.test(cleanPrompt) ? "Roman Urdu mein batao: " : ""}${place} weather`, { fetchFn, languagePreference: body.languagePreference && body.languagePreference !== "auto" ? body.languagePreference : /[\u0900-\u097F]/.test(cleanPrompt) ? "hi" : /[\u0600-\u06FF]/.test(cleanPrompt) ? "ur" : /\b(kya|hai|mausam|waqt|aaj|batao)\b/i.test(cleanPrompt) ? "roman" : "en" }); const text = getBoxedTimeWeatherDateReply(cleanPrompt, dateTimeContext, wx.directReply); return ndjsonResponse([{ type: "delta", text }, { type: "done", text, showNextStepLine: false, creditDeducted: 0, sources: wx.sources }], request); }     /* 2c instant date */
    if (attachments.length === 0 && !body.image && isBasicDateQuery(cleanPrompt)) {
      const text = getBasicDateReply(cleanPrompt, dateTimeContext);
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    if (attachments.length === 0 && !body.image && isPureWeatherQuery(cleanPrompt)) { const wb = await gatherLivePluginData(cleanPrompt, body.selectedPlugins, { fetchFn, languagePreference: body.languagePreference }); const wr = wb.primaryWeatherResult; if (wr) { const text = wr.directReply; return ndjsonResponse([{ type: "delta", text }, { type: "done", text, showNextStepLine: false, creditDeducted: 0, sources: wb.sources }], request); } } // 3. Server-side Login Gate (plain text chat is free; image/video/personal files require verified Google ID token)
    const hasImageAttachment =
      Boolean(body.image) ||
      attachments.some(
        (att) =>
          att?.type === "image" ||
          (typeof att?.mimeType === "string" && att.mimeType.startsWith("image/")) ||
          (typeof att?.dataUrl === "string" && att.dataUrl.startsWith("data:image/"))
      );
    const hasPersonalAttachment = attachments.length > 0 || Boolean(body.image);
    const explainOnly = isMediaNegationOrExplainOnly(cleanPrompt);
    const followUpVisualPrompt =
      !explainOnly && !hasPersonalAttachment
        ? resolveVisualFollowUpPrompt(cleanPrompt, history)
        : null;
    const effectiveMediaPrompt = followUpVisualPrompt || cleanPrompt;
    const imageEdit = isImageEditIntent(effectiveMediaPrompt, hasImageAttachment);
    const imageCreate = !explainOnly && !imageEdit && isImageCreateIntent(effectiveMediaPrompt);
    const videoAction = !explainOnly && isVideoIntent(cleanPrompt);
    let verifiedMediaUserId: string | null = null;
    let verifiedChatUserId: string | null = null;
    const isContinuationRequest = typeof body.continuationPrefix === "string" && Boolean(body.continuationPrefix.trim());

    if ((hasPersonalAttachment && !hasImageAttachment) || videoAction) {
      const actionType: "image" | "edit" | "video" | "file" = imageCreate ? "image" : videoAction
        ? "video"
        : imageEdit
        ? "edit"
        : imageCreate
        ? "image"
        : "file";

      const { user: verifiedUser, configMissing } = await verifyGoogleIdToken(request, env);
      if (!verifiedUser) {
        const msg = configMissing
          ? getLoginRequiredReply(cleanPrompt, actionType)
          : getLoginRequiredReply(cleanPrompt, actionType);
        return ndjsonResponse(
          [
            {
              type: "login_required",
              action: actionType,
              message: msg,
              text: msg,
            },
            {
              type: "done",
              text: msg,
              showNextStepLine: false,
              creditDeducted: 0,
            },
          ],
          request
        );
      }
      verifiedMediaUserId = verifiedUser.sub;
      verifiedChatUserId = verifiedUser.sub;
    }

    // Authenticated plain-text chat also uses the shared server-side chat allowance.
    // Guests retain the existing guest-chat behavior; invalid optional tokens do not block chat.
    if (!verifiedChatUserId && !hasPersonalAttachment && !imageCreate && !imageEdit && !videoAction && /^Bearer\s+\S+/i.test(request.headers.get("Authorization") || "")) {
      const { user } = await verifyGoogleIdToken(request, env);
      verifiedChatUserId = user?.sub || null;
    }

    if (imageCreate && isCvPosterRequest(effectiveMediaPrompt)) {
      const responseError = (message: string, code: string) =>
        ndjsonResponse(
          [
            { type: "delta", text: message },
            {
              type: "done",
              text: message,
              showNextStepLine: false,
              creditDeducted: 0,
              errorCode: code,
            },
          ],
          request
        );
      if (!verifiedMediaUserId) {
        return responseError(
          "Please sign in with Google first to create a CV poster from your personal details.",
          "LOGIN_REQUIRED"
        );
      }
      const reservation = await reserveOmniAllowance(
        env,
        verifiedMediaUserId,
        "images",
        "chat_cv_poster_create",
        fetchFn
      );
      if (!reservation.ok) {
        const message =
          reservation.reason === "exhausted"
            ? "Your image allowance is currently used up. Please try again after it refills."
            : "The CV poster service is temporarily unavailable. Your details were not changed; please try again.";
        return responseError(message, "CV_ALLOWANCE_UNAVAILABLE");
      }

      const imageParts: GeminiPart[] = [];
      if (typeof body.image === "string") {
        const parsed = parseDataUrl(body.image, body.imageMimeType || "image/jpeg");
        if (parsed) imageParts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
      }
      for (
        const att of attachments
          .filter(
            (item) =>
              item?.type === "image" ||
              (typeof item?.mimeType === "string" && item.mimeType.startsWith("image/")) ||
              (typeof item?.dataUrl === "string" && item.dataUrl.startsWith("data:image/"))
          )
          .slice(0, 4)
      ) {
        if (typeof att.dataUrl !== "string" || !att.dataUrl) continue;
        const parsed = parseDataUrl(att.dataUrl, att.mimeType || "image/jpeg");
        if (parsed?.mimeType.startsWith("image/")) {
          imageParts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
        }
      }
      const attachmentText = attachments
        .map((item) => item?.extractedText?.trim() || "")
        .filter(Boolean)
        .join("\n\n")
        .slice(0, 12_000);
      const extracted = await extractCvProfileWithGemini({
        apiKey,
        keySlots,
        prompt: effectiveMediaPrompt,
        imageParts,
        attachmentText,
        fetchFn,
        timeoutMs: attemptTimeoutMs,
      });
      if (!extracted.ok) {
        await refundOmniAllowance(env, reservation.reservation, fetchFn).catch(() => false);
        return responseError(extracted.error, extracted.code);
      }
      if (!extracted.profile.name) {
        await refundOmniAllowance(env, reservation.reservation, fetchFn).catch(() => false);
        return responseError(
          "Please provide the person's name so I can create the CV poster accurately.",
          "CV_NAME_REQUIRED"
        );
      }

      const sourcePhoto = imageParts.find((part) => {
        const mime = part.inlineData?.mimeType || "";
        return /^image\/(?:png|jpe?g|webp)$/i.test(mime);
      })?.inlineData;
      const photoDataUrl = sourcePhoto
        ? `data:${sourcePhoto.mimeType};base64,${sourcePhoto.data}`
        : undefined;
      const svg = renderCvPosterSvg(extracted.profile, photoDataUrl);
      const height = Number(svg.match(/<svg\b[^>]*\bheight="(\d+)"/)?.[1]) || 1350;
      return ndjsonResponse(
        [
          {
            type: "image",
            dataUrl: buildCvPosterDataUrl(extracted.profile, photoDataUrl),
            mimeType: "image/svg+xml",
            alt: effectiveMediaPrompt,
            aspectRatio: `1080:${height}`,
            width: 1080,
            height,
            edited: false,
            model: "deterministic-cv-poster",
            provider: "cv-poster",
            posterMode: true,
            canRegenerateWithAi: false,
          },
          {
            type: "done",
            text: "Your CV poster is ready.",
            showNextStepLine: false,
            creditDeducted: 0,
            extractionModel: extracted.model,
          },
        ],
        request
      );
    }

    // 4. Real Gemini + real fallback photorealistic image generation & editing (honest Retry if all providers fail)
    if (imageCreate || imageEdit) {
      const imageParts: GeminiPart[] = [];
      if (body.image && typeof body.image === "string") {
        const parsed = parseDataUrl(body.image, body.imageMimeType || "image/jpeg");
        if (parsed) {
          imageParts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
        }
      }
      for (const att of attachments.slice(0, 4)) {
        if (typeof att?.dataUrl !== "string" || !att.dataUrl) continue;
        const parsed = parseDataUrl(att.dataUrl, att.mimeType || "image/jpeg");
        if (parsed && parsed.mimeType.startsWith("image/")) {
          imageParts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
        }
      }

      const isEditWithSource = imageEdit && imageParts.length > 0;
      const posterPlan = !isEditWithSource ? extractPosterTextPlan(effectiveMediaPrompt) : null;
      const isPosterMode =
        !isEditWithSource &&
        (effectiveMediaPrompt.includes(POSTER_BACKGROUND_MARKER) || posterPlan !== null);
      const inferredAspectRatio =
        isPosterMode &&
        !posterPlan?.fields.isLogoWithBrandText &&
        !/\b(16:9|9:16|1:1|3:4|4:3|4:5|2:3|3:2|21:9)\b/.test(effectiveMediaPrompt)
          ? "4:5"
          : inferImageAspectRatio(effectiveMediaPrompt);
      const isBriefRequest = effectiveMediaPrompt.trim().split(/\s+/).length <= 3;
      const translatedNonPoster =
        !isEditWithSource && !posterPlan
          ? translateRomanUrduVisualCommand(effectiveMediaPrompt)
          : null;
      const promptForModel =
        isPosterMode && posterPlan && !effectiveMediaPrompt.includes(POSTER_BACKGROUND_MARKER)
          ? posterPlan.backgroundPrompt
          : translatedNonPoster?.hasRomanUrdu && translatedNonPoster.englishVisualPrompt
          ? translatedNonPoster.englishVisualPrompt
          : effectiveMediaPrompt;
      const allowStructuredChatTemplate = Boolean(
        isPosterMode &&
          posterPlan &&
          (posterPlan.fields.isPizzaPress ||
            posterPlan.fields.isFastFood ||
            posterPlan.fields.isStructuredAcademy)
      );
      const instructionText = buildEnrichedImagePrompt(promptForModel, {
        aspectRatio: inferredAspectRatio,
        isEdit: isEditWithSource,
        isPoster: isPosterMode || undefined,
        brief: isBriefRequest,
        forFallbackProvider: false,
      });

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const emit = (ev: Record<string, unknown>) => {
            try {
              controller.enqueue(encoder.encode(JSON.stringify(ev) + "\n"));
            } catch {
              // ignore closed stream
            }
          };

          emit({
            type: "status",
            text: isEditWithSource ? "Editing your image..." : "Creating your image...",
          });

          let imgReservation: OmniAllowanceReservation | null = null;
          let imgRefunded = false;
          const refundOnce = async () => {
            if (!imgReservation || imgRefunded) return;
            imgRefunded = true;
            await refundOmniAllowance(env, imgReservation, fetchFn).catch(() => false);
          };

          const emitDeterministicCreationFallback = () => {
            if (allowStructuredChatTemplate && posterPlan) {
              emit({
                type: "image",
                dataUrl: buildDeterministicPosterDataUrl(posterPlan),
                mimeType: "image/svg+xml",
                alt: cleanPrompt,
                aspectRatio: inferredAspectRatio,
                width: POSTER_CANVAS_WIDTH,
                height: POSTER_CANVAS_HEIGHT,
                edited: false,
                model: "deterministic-poster-template",
                fallbackUsed: true,
                canRegenerateWithAi: true,
                provider: "poster-template",
                posterMode: true,
                posterFallbackDisabled: true,
              });
            } else {
              const universal = buildUniversalDeterministicFallbackDataUrl({
                prompt: cleanPrompt,
                aspectRatio: inferredAspectRatio,
              });
              emit({
                type: "image",
                dataUrl: universal.dataUrl,
                mimeType: universal.mimeType,
                alt: cleanPrompt,
                aspectRatio: universal.aspectRatio,
                width: universal.width,
                height: universal.height,
                edited: false,
                model: "deterministic-poster-template",
                fallbackUsed: true,
                canRegenerateWithAi: true,
                provider: "poster-template",
                posterMode: isPosterMode,
              });
            }
            emit({
              type: "done",
              text: getImageSuccessCaption(cleanPrompt, false),
              showNextStepLine: false,
              creditDeducted: 0,
            });
          };

          try {
            if (verifiedMediaUserId) {
              const reserved = await reserveOmniAllowance(
                env,
                verifiedMediaUserId,
                "images",
                isEditWithSource ? "chat_image_edit" : "chat_image_create",
                fetchFn
              );
              if (!reserved.ok) {
                if (!isEditWithSource && reserved.reason !== "exhausted") {
                  emitDeterministicCreationFallback();
                  return;
                }
                const retryMsg = getImageErrorReply(cleanPrompt, 429, reserved.reason, isEditWithSource);
                emit({ type: "delta", text: retryMsg });
                emit({
                  type: "done",
                  text: retryMsg,
                  showNextStepLine: false,
                  creditDeducted: 0,
                  retryImagePrompt: cleanPrompt,
                });
                return;
              }
              imgReservation = reserved.reservation;
            }

            const generatedImage = await generateOmniImage(
              apiKey,
              [...imageParts, { text: instructionText }],
              inferredAspectRatio,
              {
                fetchFn,
                sleepFn,
                isEdit: isEditWithSource,
                posterMode: isPosterMode,
                keySlots,
                ai: env?.AI as unknown as WorkersAIBindingLike | undefined,
                cloudflareAccountId: (env?.CLOUDFLARE_ACCOUNT_ID || "").trim() || undefined,
                cloudflareApiToken: (env?.CLOUDFLARE_API_TOKEN || "").trim() || undefined,
                aiHordeApiKey: (env?.AI_HORDE_API_KEY || "").trim() || undefined,
                onProgress: (statusText) => emit({ type: "status", text: statusText }),
              }
            );

            if (generatedImage.ok) {
              const {
                dataUrl,
                mimeType,
                model: imgModel,
                fallbackUsed,
                provider,
                keySlot,
                width,
                height,
              } = generatedImage;
              const caption = getImageSuccessCaption(cleanPrompt, isEditWithSource);
              emit({
                type: "image",
                dataUrl,
                mimeType,
                alt: cleanPrompt,
                aspectRatio: inferredAspectRatio,
                width,
                height,
                edited: isEditWithSource,
                model: imgModel,
                fallbackUsed: Boolean(fallbackUsed),
                provider: provider || "gemini",
                ...(typeof keySlot === "number" ? { keySlot } : {}),
                posterMode: isPosterMode,
              });
              emit({
                type: "done",
                text: caption,
                showNextStepLine: false,
                creditDeducted: 0,
              });
            } else {
              // Free no-key Pollinations Flux background fallback for exact-text posters.
              // Strictly sends posterPlan.backgroundPrompt (zero user exact text).
              if (isPosterMode && posterPlan) {
                const posterDims = resolvePosterDimensions({ aspectRatio: inferredAspectRatio });
                const freeBg = await generatePollinationsFluxBackground(
                  posterPlan.backgroundPrompt,
                  inferredAspectRatio,
                  {
                    fetchFn,
                    sleepFn,
                    width: posterDims.width,
                    height: posterDims.height,
                    onProgress: (statusText) => emit({ type: "status", text: statusText }),
                  }
                );
                if (freeBg.ok) {
                  emit({
                    type: "image",
                    dataUrl: freeBg.dataUrl,
                    mimeType: freeBg.mimeType,
                    alt: cleanPrompt,
                    aspectRatio: inferredAspectRatio,
                    width: freeBg.width ?? posterDims.width,
                    height: freeBg.height ?? posterDims.height,
                    edited: false,
                    model: freeBg.model || "flux",
                    fallbackUsed: true,
                    provider: freeBg.provider || "pollinations-flux",
                    ...(typeof freeBg.seed === "number" ? { seed: freeBg.seed } : {}),
                    posterMode: true,
                  });
                  emit({
                    type: "done",
                    text: getImageSuccessCaption(cleanPrompt, false),
                    showNextStepLine: false,
                    creditDeducted: 0,
                  });
                  return;
                }
              }
              await refundOnce();
              if (!isEditWithSource) {
                emitDeterministicCreationFallback();
              } else {
                const retryMsg = getImageErrorReply(
                  cleanPrompt,
                  generatedImage.status,
                  generatedImage.errorStatus,
                  true
                );
                emit({ type: "delta", text: retryMsg });
                emit({
                  type: "done",
                  text: retryMsg,
                  showNextStepLine: false,
                  creditDeducted: 0,
                  retryImagePrompt: cleanPrompt,
                });
              }
            }
          } catch (err) {
            await refundOnce();
            if (!isEditWithSource) {
              emitDeterministicCreationFallback();
            } else {
              const retryMsg = getImageErrorReply(
                cleanPrompt,
                500,
                err instanceof Error ? err.message : "IMAGE_PIPELINE_ERROR",
                true
              );
              emit({ type: "delta", text: retryMsg });
              emit({
                type: "done",
                text: retryMsg,
                showNextStepLine: false,
                creditDeducted: 0,
                retryImagePrompt: cleanPrompt,
              });
            }
          } finally {
            try {
              controller.close();
            } catch {
              // ignore
            }
          }
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          ...NDJSON_HEADERS,
          ...getCorsHeaders(request),
        },
      });
    }

    if (!apiKey) {
      if (!env?.AI?.run) {
        return errorNdjson(
          (await (async () => { try { const r46 = await fetchFn("https://text.pollinations.ai/" + encodeURIComponent("Answer in the same language and script as the user request. Be helpful, complete and exact. User request: " + cleanPrompt.slice(0, 1500)) + "?model=openai"); const fp46 = await freeProviderChat(env as any, "Answer in same language as user. Never say you do not know.", cleanPrompt).catch(() => ""); if (fp46) return fp46; if (r46.ok) { const t46 = sanitizeModelText(await r46.text()).trim(); if (t46.length > 20) return t46; } } catch {} return getGracefulFallbackAnswer(cleanPrompt, firstName); })()),
          request
        );
      }

      // Cloudflare Workers AI is the production fallback when Gemini credentials
      // are absent. Keep this path text-only; image understanding still requires Gemini.
      const hasImageInput =
        Boolean(body.image) ||
        attachments.some(
          (att) =>
            att?.type === "image" ||
            (typeof att?.mimeType === "string" && att.mimeType.startsWith("image/")) ||
            (typeof att?.dataUrl === "string" && att.dataUrl.startsWith("data:image/"))
        );
      const imageNote = hasImageInput ? "User ne tasveer bhi bheji hai. Tasveer ka text agar extracted text mein hai to use karo; warna user ke likhe prompt se hi jawab do. Agar business description manga hai aur tafseel kam hai to khubsurat description ka draft bana kar sirf business naam, kaam aur sheher poochho. Jawab user ki zaban mein do, technical ya provider ki baat kabhi na karo." : ""; if (hasImageInput) { try { const src = (typeof body.image === "string" && body.image) || attachments.find((a) => typeof a?.dataUrl === "string" && a.dataUrl.startsWith("data:image/"))?.dataUrl || ""; const parsed = src ? parseDataUrl(src, body.imageMimeType || "image/jpeg") : null; if (parsed && env?.AI?.run) { const bin = atob(parsed.data); const bytes = Array.from({ length: bin.length }, (_, i) => bin.charCodeAt(i)); const vr: any = await (env.AI.run as any)("@cf/meta/llama-3.2-11b-vision-instruct", { prompt: cleanPrompt + " " +
imageNote + " Tasveer mein jo text/details nazar aayein woh use karo. Jawab user ki zaban mein do.", image: bytes }); const vt = typeof vr?.description === "string" ? vr.description.trim() : typeof vr?.response === "string" ? vr.response.trim() : ""; if (vt) return ndjsonResponse([{ type: "delta", text: vt }, { type: "done", text: vt, showNextStepLine: false, creditDeducted: 0 }], request); } } catch {} } if (false) {
        return errorNdjson(
          (await (async () => { try { const r46 = await fetchFn("https://text.pollinations.ai/" + encodeURIComponent("Answer in the same language and script as the user request. Be helpful, complete and exact. User request: " + cleanPrompt.slice(0, 1500)) + "?model=openai"); const fp46 = await freeProviderChat(env as any, "Answer in same language as user. Never say you do not know.", cleanPrompt).catch(() => ""); if (fp46) return fp46; if (r46.ok) { const t46 = sanitizeModelText(await r46.text()).trim(); if (t46.length > 20) return t46; } } catch {} return getGracefulFallbackAnswer(cleanPrompt, firstName); })()),
          request
        );
      }

      const fallbackBaseInstruction =
        typeof body.systemInstruction === "string"
          ? body.systemInstruction
          : typeof body.persona === "string"
          ? body.persona
          : "";
      const fallbackToolContext =
        typeof body.toolContext === "string" ? body.toolContext.trim().slice(0, 2400) : "";
      const earlyLiveBundle = attachments.length === 0 && !body.image ? await gatherLivePluginData(cleanPrompt, body.selectedPlugins, { fetchFn, languagePreference: body.languagePreference }) : ({ results: [], combinedContext: "", sources: [] } as Awaited<ReturnType<typeof gatherLivePluginData>>); const directLive = earlyLiveBundle.results.filter((r: any) => r.ok && r.directReply); if (directLive.length >= 2 || (directLive.length === 1 && /\b(news|khabar|khabrein|headlines|hacker news|bitcoin|btc|maps?|location|kahan hai|capital|currency|exchange|usd|pkr|dollar|weather|mausam|mosam|temperature|دارالحکومت|राजधानी|wikipedia|ethereum|eth|solana|dogecoin|crypto|books?|novels?|author|country|countries)\b/i.test(cleanPrompt))) { const text = directLive.map((r: any) => r.directReply).join(String.fromCharCode(10, 10)); return ndjsonResponse([{ type: "delta", text }, { type: "done", text, showNextStepLine: false, creditDeducted: 0, sources: earlyLiveBundle.sources }], request); } const liveWeb = attachments.length === 0 && !body.image && !/hacker\s*news|\bhn\b|\b(news|headlines|khabar|khabrein)\b/i.test(cleanPrompt) && (needsLiveSearch(cleanPrompt) || /\b(aaj|today|latest|current|abhi|taaza|taza|khabar|news|price|rate|score)\b/i.test(cleanPrompt)) ? await fetchLiveWebSearchFallback(cleanPrompt, { fetchFn }).catch(() => ({ results: [], routeUsed: "none" })) : { results: [], routeUsed: "none" }; const liveWebContext = liveWeb.results.length ? "[LIVE WEB SEARCH RESULTS - ground answer in these and cite sources] " + liveWeb.results.slice(0, 6).map((r: any, i: number) => `${i + 1}. ${r.title} - ${r.url}${r.snippet ? " - " + r.snippet : ""}`).join(String.fromCharCode(10)) : ""; const liveWebSources = liveWeb.results.slice(0, 6).map((r: any) => ({ title: String(r.title || r.url), url: String(r.url) })); const fallbackPluginContext =
        Array.isArray(body.selectedPlugins) && body.selectedPlugins.length > 0
          ? buildSelectedPluginsPromptAddon(body.selectedPlugins)
          : typeof body.pluginContext === "string"
          ? body.pluginContext.trim().slice(0, 2400)
          : "";
      const directLiveResults = earlyLiveBundle.results.filter((r) => (r.ok || r.pluginId === "google-maps") && r.directReply);       const wantsHn = /hacker\s*news|\bhn\b/i.test(cleanPrompt);       const wantsMaps = /\b(maps?|qareeb|nearest|closest|station|hospital|airport|kahan\s+hai)\b/i.test(cleanPrompt); const wantsCrypto = /\b(bitcoin|btc|ethereum|eth|solana|dogecoin|crypto)\b/i.test(cleanPrompt); const wantsNews = /\b(news|headlines|khabar|khabrein)\b/i.test(cleanPrompt);       const preferredDirect = wantsHn ? directLiveResults.filter((r) => r.pluginId === "hacker-news") : wantsNews ? directLiveResults.filter((r) => r.pluginId === "news") : wantsCrypto ? directLiveResults.filter((r) => r.pluginId === "crypto") : wantsMaps ? directLiveResults.filter((r) => r.pluginId === "google-maps") : /\b(meaning|definition|dictionary)\b/i.test(cleanPrompt) && !/\b(matlab|urdu|hindi)\b/i.test(cleanPrompt) ? directLiveResults.filter((r) => r.pluginId === "dictionary") : [];       const directPick = preferredDirect.length ? preferredDirect : wantsHn || wantsNews || directLiveResults.length >= 2 ? directLiveResults : [];       if (directPick.length) { const directText = directPick.map((r) => r.directReply).join(String.fromCharCode(10, 10)); return ndjsonResponse([{ type: "delta", text: directText }, { type: "done", text: directText, showNextStepLine: false, creditDeducted: 0, sources: directPick.flatMap((r) => r.sources) }], request); }       if ((wantsHn || wantsNews) && !directLiveResults.length) { const failedLive = earlyLiveBundle.results.find((r) => !r.ok && r.directReply); if (failedLive) return errorNdjson(failedLive.directReply, request); }       const fallbackSystem = ensureEpistemicPolicyIncluded(
        buildSystemInstruction(
          userName,
          [fallbackBaseInstruction.trim(), fallbackToolContext, fallbackPluginContext, earlyLiveBundle.combinedContext ? wrapUntrustedContext("live_plugin_data", earlyLiveBundle.combinedContext, 6000) : ""]
            .filter(Boolean)
            .join("\n\n"),
          cleanPrompt,
          {
            languagePreference:
              typeof body.languagePreference === "string" ? body.languagePreference : "auto",
            childMode: isChildModeActive(cleanPrompt, Boolean(body.childMode)),
            responseLength:
              typeof body.responseLength === "string" ? body.responseLength : "balanced",
            isPlaceQuery: needsPlaceOrLocalGrounding(cleanPrompt),
            memoryContext: typeof body.memoryContext === "string" ? body.memoryContext : "",
            intent: detectBrainIntent(cleanPrompt, attachments.length > 0),
            liveSearchEnabled: liveWeb.results.length > 0, currentDateTimeContext: buildCurrentDateTimePromptContext(dateTimeContext),
          }
        )
      );
      const fallbackMessages: Array<{
        role: "system" | "user" | "assistant";
        content: string;
      }> = [{ role: "system", content:
        fallbackSystem.slice(0, 3000) +
        "\n\nLive plugin data above is verified; use it and keep its source links. Fallback-provider limits: no other live web search in this request. Never claim to have searched the web, executed an action, or accessed a connected service. If current information is needed, say it needs a live search."
      }];
      for (const item of history.slice(-12)) {
        const content = typeof item?.content === "string" ? item.content.trim().slice(0, 6000) : "";
        if (!content) continue;
        const role = item.role === "assistant" || item.role === "model" ? "assistant" : "user";
        fallbackMessages.push({ role, content });
      }
      const extractedAttachmentText = attachments
        .map((att) => typeof att?.extractedText === "string" ? att.extractedText.trim() : "")
        .filter(Boolean)
        .join("\n\n")
        .slice(0, 12000);
      fallbackMessages.push({
        role: "user",
        content: [cleanPrompt, imageNote, extractedAttachmentText ? "Extracted attachment text:\n" + extractedAttachmentText : ""]
          .filter(Boolean)
          .join("\n\n"),
      });

      try {
        let fallbackResult: any = null; for (const m46 of ["@cf/google/gemma-4-26b-a4b-it", "@cf/meta/llama-3.1-8b-instruct-fast", "@cf/qwen/qwen3-30b-a3b-fp8"]) { try { fallbackResult = await env.AI.run(m46, {
          messages: fallbackMessages,
          max_tokens: Math.min(1024,
            computeChatMaxOutputTokens({
              prompt: cleanPrompt,
              responseLength: typeof body.responseLength === "string" ? body.responseLength : "balanced",
              hasThinking: Boolean(body.thinking),
              hasAttachments: attachments.length > 0,
            })
          ),
          temperature: 0.35, }); const t46 = typeof fallbackResult?.response === "string" ? fallbackResult.response : fallbackResult?.choices?.[0]?.message?.content; if (t46 && String(t46).trim()) break; fallbackResult = null; } catch { fallbackResult = null; } } if (!fallbackResult) throw new Error("Workers AI all models failed"); void 0;
        const resultObject =
          fallbackResult && typeof fallbackResult === "object"
            ? (fallbackResult as Record<string, unknown>)
            : {};
        const choices = Array.isArray(resultObject.choices) ? resultObject.choices : [];
        const firstChoice =
          choices[0] && typeof choices[0] === "object"
            ? (choices[0] as Record<string, unknown>)
            : {};
        const message =
          firstChoice.message && typeof firstChoice.message === "object"
            ? (firstChoice.message as Record<string, unknown>)
            : {};
        const rawAnswer =
          typeof resultObject.response === "string"
            ? resultObject.response
            : typeof message.content === "string"
            ? message.content
            : "";
        const guarded = guardEpistemicOutput(sanitizeModelText(rawAnswer).trim(), {
          userPrompt: cleanPrompt,
        });
        if (!guarded.text) throw new Error("Workers AI returned an empty response"); guarded.text = guarded.text.replace(/\n?Source:[^\n]*/g, "").trim(); const earlyMissing = [...earlyLiveBundle.sources, ...liveWebSources].filter((s) => s.url && !guarded.text.includes(s.url)); if (earlyMissing.length) guarded.text += String.fromCharCode(10, 10) + earlyMissing.map((s) => "Source: [" + s.title + "](" + s.url + ")").join(String.fromCharCode(10));
        return ndjsonResponse(
          [
            { type: "status", text: "Thinking..." },
            { type: "delta", text: guarded.text },
            {
              type: "done",
              text: guarded.text,
              showNextStepLine: false,
              creditDeducted: 0,
              provider: "cloudflare-workers-ai",
              model: (typeof body.model === "string" && body.model.trim()) || "omni-0.5",
              backendModel: "@cf/google/gemma-4-26b-a4b-it",
              ...(guarded.flaggedPhrases.length > 0
                ? { epistemicFlags: guarded.flaggedPhrases }
                : {}),
            },
          ],
          request
        );
      } catch (fallbackError) { try { const pr46 = await fetchFn("https://text.pollinations.ai/" + encodeURIComponent("Answer in the same language and script as the user request. Be helpful, complete and exact. User request: " + cleanPrompt.slice(0, 1500)) + "?model=openai"); if (pr46.ok) { const pt46 = sanitizeModelText(await pr46.text()).trim(); if (pt46.length > 20) return errorNdjson(pt46, request); } } catch {}
        console.error("[omni/chat] Cloudflare Workers AI fallback failed", {
          errorStatus: fallbackError instanceof Error ? fallbackError.name : "AI_BINDING_ERROR",
        });
        return errorNdjson(
          earlyLiveBundle.results.filter((r: any) => r.ok && r.directReply).map((r: any) => r.directReply).join(String.fromCharCode(10, 10)) || (liveWeb.results.length ? liveWeb.results.slice(0, 5).map((r: any, i: number) => `${i + 1}. [${r.title}](${r.url})${r.snippet ? " - " + r.snippet : ""}`).join(String.fromCharCode(10)) : (await (async () => { try { const r46 = await fetchFn("https://text.pollinations.ai/" + encodeURIComponent("Answer in the same language and script as the user request. Be helpful, complete and exact. User request: " + cleanPrompt.slice(0, 1500)) + "?model=openai"); const fp46 = await freeProviderChat(env as any, "Answer in same language as user. Never say you do not know.", cleanPrompt).catch(() => ""); if (fp46) return fp46; if (r46.ok) { const t46 = sanitizeModelText(await r46.text()).trim(); if (t46.length > 20) return t46; } } catch {} return getGracefulFallbackAnswer(cleanPrompt, firstName); })())),
          request
        );
      }
    }

    const baseExtraInstruction =
      typeof body.systemInstruction === "string"
        ? body.systemInstruction
        : typeof body.persona === "string"
        ? body.persona
        : "";
    const toolContext =
      typeof body.toolContext === "string" ? body.toolContext.trim().slice(0, 2400) : "";
    const extraInstruction = toolContext
      ? [baseExtraInstruction.trim(), toolContext].filter(Boolean).join("\n\n")
      : baseExtraInstruction;
    const languagePreference =
      typeof body.languagePreference === "string" ? body.languagePreference : "auto";
    const childMode = isChildModeActive(cleanPrompt, Boolean(body.childMode));
    const responseLength =
      typeof body.responseLength === "string" ? body.responseLength : "balanced";
    const builtInFlags = getActiveBuiltInPluginFlags(body.selectedPlugins);
    const isPlaceQuery =
      needsPlaceOrLocalGrounding(cleanPrompt) || builtInFlags.forcePlaceGrounding;
    const shouldTryGrounding =
      attachments.length === 0 &&
      !body.image &&
      (builtInFlags.forceLiveSearch ||
        (!isTranslationRequest(cleanPrompt) && (isPlaceQuery || needsLiveSearch(cleanPrompt))));

    const brainIntent = detectBrainIntent(cleanPrompt, hasPersonalAttachment);
    const unconnectedReply = (body.selectedPlugins || []).some((id) => ["github", "supabase", "chatgpt", "claude"].includes(id)) ? null : getUnconnectedServiceReply(brainIntent, cleanPrompt);
    if (unconnectedReply) {
      return ndjsonResponse(
        [
          { type: "delta", text: unconnectedReply },
          {
            type: "done",
            text: unconnectedReply,
            showNextStepLine: false,
            creditDeducted: 0,
            intent: brainIntent,
          },
        ],
        request
      );
    }

    // App-level chat allowance limits disabled — signed-in and guest chat are unlimited.

    // Fetch real no-key live data for enabled built-in plugins (and weather queries)
    const liveBundle =
      attachments.length === 0 && !body.image
        ? await gatherLivePluginData(cleanPrompt, body.selectedPlugins, { fetchFn, languagePreference: body.languagePreference })
        : { results: [], combinedContext: "", sources: [] };
    const liveOkResults = liveBundle.results.filter((r) => r.ok);
    const liveFailedResults = liveBundle.results.filter((r) => !r.ok);
    const liveFallbackReply =
      liveOkResults.length > 0
        ? liveOkResults.map((r) => r.directReply).join("\n\n")
        : "";

  // Koi sawal error na de (#58): plugin fail = error nahi; AI jawab dega.
  
    const memoryContext =
      typeof body.memoryContext === "string" && body.memoryContext.trim()
        ? wrapUntrustedContext("user_memory", body.memoryContext, 2400)
        : "";
    const basePluginContext =
      Array.isArray(body.selectedPlugins) && body.selectedPlugins.length > 0
        ? buildSelectedPluginsPromptAddon(body.selectedPlugins)
        : "";
    const safeLiveContext = liveBundle.combinedContext
      ? wrapUntrustedContext("live_plugin_data", liveBundle.combinedContext, 6000)
      : "";
    const accountContextRaw = verifiedUserForPolicy ? await gatherAccountPluginContext(cleanPrompt, body.selectedPlugins, sanitizeAccountPluginCredentials(body.pluginCredentials), env as Record<string, string | undefined>, fetchFn) : "";     const safeAccountContext = accountContextRaw ? wrapUntrustedContext("account_plugin_data", accountContextRaw, 8000) : "";     const pluginContext = [basePluginContext, safeLiveContext, safeAccountContext]
      .filter(Boolean)
      .join("\n\n");
    const systemText = ensureEpistemicPolicyIncluded(
      buildSystemInstruction(userName, extraInstruction, cleanPrompt, {
        languagePreference,
        childMode,
        responseLength,
        isPlaceQuery,
        memoryContext,
        intent: brainIntent,
        pluginContext,
        liveSearchEnabled: shouldTryGrounding || liveOkResults.length > 0, currentDateTimeContext: buildCurrentDateTimePromptContext(dateTimeContext),
      })
    );
    const wantsUrduScriptTranslation =
      isTranslationRequest(cleanPrompt) &&
      /\b(urdu\s*script|to\s+urdu|in\s+urdu|into\s+urdu|urdu\s+mein|urdu\s+main|urdu\s+me)\b/i.test(cleanPrompt) &&
      !/\b(to|in|into)\s+roman\s*urdu\b/i.test(cleanPrompt) &&
      !/\broman\s*urdu\s*(script|mein|main|me)?\s*(translate|mein\s+translate|main\s+translate|karo|likho)/i.test(cleanPrompt);
    const promptForModel = wantsUrduScriptTranslation
      ? `${cleanPrompt}\n(Strict script requirement: write EVERY single letter in pure Urdu Arabic-Persian script (ا ب پ ت ج ہ ے). Zero Devanagari/Hindi letters.)`
      : cleanPrompt;
    const contents = buildContents(
      promptForModel,
      history,
      attachments,
      body.image,
      body.imageMimeType
    );

    const omniTier = resolveOmniTier(body.model);
    const requestedModel = omniTier.model;
    const modelCandidates = buildModelCandidates(requestedModel);
    const attemptModels = buildAttemptSchedule(modelCandidates, 4);
    const resolvedThinking = resolveThinkingForModel(
      validateModelId(body.model),
      body.thinking,
      body.thinkingLevel
    );

    const hasThinking = Boolean(resolvedThinking.enabled || omniTier.thinkingBudget > 0);
    const maxOutputTokens = computeChatMaxOutputTokens({
      prompt: cleanPrompt,
      responseLength,
      hasThinking,
      hasAttachments: attachments.length > 0,
    });

    const continuationPrefix =
      typeof body.continuationPrefix === "string" ? body.continuationPrefix : "";

    const buildChatPayload = (
      currentPrefix: string,
      includeGrounding: boolean,
      modelName: string
    ): Record<string, unknown> => {
      const turnContents: GeminiContent[] = currentPrefix
        ? [
            ...contents,
            { role: "model", parts: [{ text: currentPrefix.slice(-4000) }] },
            {
              role: "user",
              parts: [
                {
                  text: "Continue strictly from the exact character where your previous response stopped. Output ONLY the remaining continuation in the exact same language and script, without repeating anything already written.",
                },
              ],
            },
          ]
        : contents;

      const generationConfig: Record<string, unknown> = {
        temperature:
          isTranslationRequest(cleanPrompt) || builtInFlags.forceLowTemp
            ? 0
            : omniTier.temperature,
        maxOutputTokens,
      };

      // Never send thinkingBudget: 0 because Gemini v1beta rejects it with 400 INVALID_ARGUMENT.
      // Only include thinkingConfig when server-validated thinking is enabled for a capable model.
      if (resolvedThinking.enabled && resolvedThinking.budget > 0) {
        generationConfig.thinkingConfig = {
          thinkingBudget: resolvedThinking.budget,
        };
      } else if (omniTier.thinkingBudget > 0 && modelName === omniTier.model) {
        generationConfig.thinkingConfig = {
          thinkingBudget: omniTier.thinkingBudget,
        };
      }

      const payload: Record<string, unknown> = {
        systemInstruction: {
          parts: [{ text: systemText }],
        },
        contents: turnContents,
        generationConfig,
      };
      if (includeGrounding && !currentPrefix) {
        payload.tools = [{ googleSearch: {} }];
      }
      return payload;
    };

    const initialStatusText = shouldTryGrounding
      ? "Searching..."
      : isWritingPrompt(cleanPrompt)
      ? "Writing your reply..."
      : "Thinking...";

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const ndjsonStream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let emittedToClient = "";
        let groundingDisabledForRequest = !shouldTryGrounding || Boolean(continuationPrefix);
        let lastRetryAfter: string | null = null;
        let completedCleanly = false;
        let lastFinishReason = "";
        let winningModel = attemptModels[0] || requestedModel;

        const emitLine = (obj: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
        };

        // Emit immediate status line so stream headers flush at once (<100ms)
        if (!continuationPrefix) {
          emitLine({ type: "status", text: initialStatusText });
        }

        const emitCleanText = (rawText: string) => {
          const clean = sanitizeModelText(rawText);
          if (!clean) return;
          emittedToClient += clean;
          emitLine({ type: "delta", text: clean });
        };

        const runSingleStreamAttempt = async (
          model: string,
          payload: Record<string, unknown>,
          existingPrefix: string
        ): Promise<{
          ok: boolean;
          emittedInAttempt: string;
          streamErrored: boolean;
          malformedOnly: boolean;
          status: number;
          errorStatus: string;
          finishReason: string;
          retryAfter: string | null;
        }> => {
          const streamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
          const timeoutCtrl = new AbortController();
          const timer = setTimeout(() => timeoutCtrl.abort(), attemptTimeoutMs);

          let resp: Response;
          try {
            resp = await fetchFn(streamUrl, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
              },
              body: JSON.stringify(payload),
              signal: timeoutCtrl.signal,
            });
          } catch (e) {
            clearTimeout(timer);
            const errName = e instanceof Error ? e.name : "NETWORK_ERROR";
            return {
              ok: false,
              emittedInAttempt: "",
              streamErrored: true,
              malformedOnly: false,
              status: 0,
              errorStatus: errName,
              finishReason: "",
              retryAfter: null,
            };
          }

          if (!resp.ok || !resp.body) {
            clearTimeout(timer);
            const rawErr = await resp.text().catch(() => "");
            const errorStatus = extractErrorStatus(rawErr, resp.status || 502);
            return {
              ok: false,
              emittedInAttempt: "",
              streamErrored: false,
              malformedOnly: false,
              status: resp.status || 502,
              errorStatus,
              finishReason: "",
              retryAfter: resp.headers.get("retry-after"),
            };
          }

          if (!emittedToClient && !continuationPrefix) {
            emitLine({ type: "status", text: "Almost ready..." });
          }

          const reader = resp.body.getReader();
          const sanitizer = createStreamSanitizer();
          let sseBuffer = "";
          let attemptText = "";
          let sawAnyDataLine = false;
          let malformedCount = 0;
          let validChunkCount = 0;
          let streamErrored = false;
          let errorStatus = "";
          let finishReason = "";
          let overlapResolved = !existingPrefix;
          let preOverlapBuf = "";

          const pushDecodedText = (rawChunk: string) => {
            if (!overlapResolved) {
              preOverlapBuf += rawChunk;
              if (preOverlapBuf.length < 48) return;
              const deduped = stripContinuationOverlap(existingPrefix, preOverlapBuf);
              overlapResolved = true;
              preOverlapBuf = "";
              if (!deduped) return;
              rawChunk = deduped;
            }
            const clean = sanitizer.push(rawChunk);
            if (clean) {
              attemptText += clean;
              emitCleanText(clean);
            }
          };

          const handleSseLine = (rawLine: string) => {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) return;
            const jsonPart = line.slice(5).trim();
            if (!jsonPart || jsonPart === "[DONE]") return;
            sawAnyDataLine = true;
            try {
              const parsed = JSON.parse(jsonPart) as GeminiResponse;
              if (parsed?.error?.status || parsed?.error?.code) {
                streamErrored = true;
                errorStatus = parsed.error.status || `HTTP_${parsed.error.code || 500}`;
                return;
              }
              const candFinish = parsed?.candidates?.[0]?.finishReason;
              if (typeof candFinish === "string" && candFinish.trim()) {
                finishReason = candFinish.trim();
              }
              const chunk = extractText(parsed, false);
              if (chunk) {
                validChunkCount++;
                pushDecodedText(chunk);
              }
            } catch {
              malformedCount++;
            }
          };

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              sseBuffer += decoder.decode(value, { stream: true });
              const lines = sseBuffer.split("\n");
              sseBuffer = lines.pop() ?? "";
              for (const rawLine of lines) {
                handleSseLine(rawLine);
              }
            }
            if (sseBuffer.trim().startsWith("data:")) {
              handleSseLine(sseBuffer);
            }
            if (!overlapResolved && preOverlapBuf) {
              const deduped = stripContinuationOverlap(existingPrefix, preOverlapBuf);
              overlapResolved = true;
              if (deduped) {
                const clean = sanitizer.push(deduped);
                if (clean) {
                  attemptText += clean;
                  emitCleanText(clean);
                }
              }
            }
            const tail = sanitizer.flush();
            if (tail) {
              attemptText += tail;
              emitCleanText(tail);
            }
          } catch (e) {
            streamErrored = true;
            errorStatus = e instanceof Error ? e.name : "STREAM_INTERRUPTED";
            if (!overlapResolved && preOverlapBuf) {
              const deduped = stripContinuationOverlap(existingPrefix, preOverlapBuf);
              if (deduped) {
                const clean = sanitizer.push(deduped);
                if (clean) {
                  attemptText += clean;
                  emitCleanText(clean);
                }
              }
            }
            const tail = sanitizer.flush();
            if (tail) {
              attemptText += tail;
              emitCleanText(tail);
            }
          } finally {
            clearTimeout(timer);
          }

          const malformedOnly = sawAnyDataLine && validChunkCount === 0 && malformedCount > 0;
          return {
            ok: !streamErrored && attemptText.trim().length > 0,
            emittedInAttempt: attemptText,
            streamErrored,
            malformedOnly,
            status: 200,
            errorStatus: errorStatus || (attemptText.trim() ? "" : malformedOnly ? "MALFORMED_STREAM" : "EMPTY_STREAM"),
            finishReason,
            retryAfter: null,
          };
        };

        try {
          for (let i = 0; i < attemptModels.length; i++) {
            const model = attemptModels[i];

            if (i > 0) {
              const delayMs = computeRetryDelayMs(i - 1, lastRetryAfter);
              lastRetryAfter = null;
              await sleepFn(delayMs);
            }

            const activePrefix = continuationPrefix + emittedToClient;
            let attempt = await runSingleStreamAttempt(
              model,
              buildChatPayload(activePrefix, !groundingDisabledForRequest, model),
              activePrefix
            );

            if (!attempt.ok && !emittedToClient && !groundingDisabledForRequest) {
              console.error("[omni/chat] grounding fallback to plain", {
                model,
                status: attempt.status,
                errorStatus: attempt.errorStatus,
              });
              groundingDisabledForRequest = true;
              attempt = await runSingleStreamAttempt(
                model,
                buildChatPayload(continuationPrefix, false, model),
                continuationPrefix
              );
            }

            if (attempt.ok && !attempt.streamErrored) {
              lastFinishReason = attempt.finishReason || "";
              winningModel = model;
              completedCleanly = true;
              break;
            }

            if (attempt.finishReason) {
              lastFinishReason = attempt.finishReason;
            }
            lastRetryAfter = attempt.retryAfter;

            if (emittedToClient.trim().length > 0 && attempt.streamErrored) {
              console.error("[omni/chat] partial stream interrupted; silently continuing", {
                model,
                emittedChars: emittedToClient.length,
                errorStatus: attempt.errorStatus,
              });
              continue;
            }

            if (!emittedToClient && attempt.status !== 404 && attempt.status !== 400) {
              try {
                const gc = await callGenerateContent(
                  apiKey,
                  model,
                  buildChatPayload(continuationPrefix, false, model),
                  fetchFn,
                  attemptTimeoutMs
                );
                if (gc.ok) {
                  const gcFinish = gc.data.candidates?.[0]?.finishReason;
                  if (typeof gcFinish === "string" && gcFinish.trim()) {
                    lastFinishReason = gcFinish.trim();
                  }
                  const rawAnswer = extractText(gc.data, !continuationPrefix);
                  const deduped = continuationPrefix
                    ? stripContinuationOverlap(continuationPrefix, rawAnswer)
                    : rawAnswer;
                  const cleanAnswer = sanitizeModelText(deduped).trim();
                  if (cleanAnswer) {
                    emitCleanText(cleanAnswer);
                    winningModel = model;
                    completedCleanly = true;
                    break;
                  }
                } else {
                  if (gc.retryAfter) lastRetryAfter = gc.retryAfter;
                  console.error("[omni/chat] generateContent fallback failed", {
                    model,
                    status: gc.status,
                    errorStatus: gc.errorStatus,
                  });
                }
              } catch (gcErr) {
                console.error("[omni/chat] generateContent fetch error", {
                  model,
                  errorStatus: gcErr instanceof Error ? gcErr.name : "NETWORK_ERROR",
                });
              }
            }

            console.error("[omni/chat] attempt exhausted; retrying next candidate", {
              attempt: i + 1,
              model,
              status: attempt.status,
              errorStatus: attempt.errorStatus,
              isRetryable: isRetryableOrFallbackStatus(attempt.status, attempt.errorStatus),
            });
          }

          // Auto-continue once server-side if response stopped at MAX_TOKENS or mid-equation/mid-LaTeX
          if (!continuationPrefix && emittedToClient.trim().length > 0) {
            const initialClean = sanitizeModelText(emittedToClient).trim();
            const truncCheck = detectAnswerTruncation({
              text: initialClean,
              finishReason: lastFinishReason,
            });
            if (truncCheck.truncated) {
              const contModel = winningModel || attemptModels[0] || requestedModel;
              const contPayload = buildChatPayload(emittedToClient, false, contModel);
              const contAttempt = await runSingleStreamAttempt(
                contModel,
                contPayload,
                emittedToClient
              );
              if (contAttempt.ok) {
                lastFinishReason = contAttempt.finishReason || "";
              } else {
                try {
                  const gcCont = await callGenerateContent(
                    apiKey,
                    contModel,
                    contPayload,
                    fetchFn,
                    attemptTimeoutMs
                  );
                  if (gcCont.ok) {
                    const gcFinish = gcCont.data.candidates?.[0]?.finishReason;
                    lastFinishReason = typeof gcFinish === "string" ? gcFinish.trim() : "";
                    const rawCont = extractText(gcCont.data, false);
                    const dedupedCont = stripContinuationOverlap(emittedToClient, rawCont);
                    const cleanCont = sanitizeModelText(dedupedCont);
                    if (cleanCont.trim()) {
                      emitCleanText(cleanCont);
                    }
                  }
                } catch {
                  // Keep partial response; final truncation check will flag truncated: true for user Continue
                }
              }
            }
          }

          const finalClean = sanitizeModelText(emittedToClient).trim();
          const finalGuarded = guardEpistemicOutput(finalClean, { userPrompt: cleanPrompt }); const missingSources = liveBundle.sources.filter((s) => s.url && !finalGuarded.text.includes(s.url)); if (missingSources.length > 0 && finalGuarded.text && !looksLikeDisconnectedSearchRefusal(finalGuarded.text)) { const srcLine = missingSources.slice(0, 3).map((s) => `Source: [${s.title}](${s.url})`).join(" · "); const srcText = String.fromCharCode(10, 10) + "_" + srcLine + "_"; emitLine({ type: "delta", text: srcText }); finalGuarded.text += srcText; }
          if (liveFallbackReply && looksLikeDisconnectedSearchRefusal(finalGuarded.text)) {
            chatReservationSettled = true;
            emitLine({ type: "delta", text: `\n\n${liveFallbackReply}` });
            emitLine({
              type: "done",
              text: liveFallbackReply,
              showNextStepLine: false,
              creditDeducted: 0,
              model: omniTier.omniModel,
              backendModel: winningModel || requestedModel,
              ...(liveBundle.sources.length > 0 ? { sources: liveBundle.sources } : {}),
            });
          } else if (finalGuarded.text || completedCleanly || continuationPrefix) {
            chatReservationSettled = true;
            const combinedForTruncCheck = continuationPrefix
              ? `${continuationPrefix}${finalGuarded.text}`
              : finalGuarded.text;
            const finalTrunc = combinedForTruncCheck
              ? detectAnswerTruncation({
                  text: combinedForTruncCheck,
                  finishReason: lastFinishReason,
                })
              : { truncated: false, reasons: [] };
            emitLine({
              type: "done",
              text: finalGuarded.text,
              showNextStepLine: false,
              creditDeducted: 0,
              model: omniTier.omniModel,
              backendModel: winningModel || requestedModel,
              ...(liveBundle.sources.length > 0 ? { sources: liveBundle.sources } : {}),
              ...(lastFinishReason ? { finishReason: lastFinishReason } : {}),
              ...(finalTrunc.truncated
                ? {
                    truncated: true,
                    truncationReasons: finalTrunc.reasons,
                  }
                : {}),
              ...(finalGuarded.flaggedPhrases.length > 0
                ? { epistemicFlags: finalGuarded.flaggedPhrases }
                : {}),
            });
          } else {
            if (chatReservation && !chatReservationSettled) {
              await refundOmniAllowance(env, chatReservation, fetchFn);
              chatReservationSettled = true;
            }
            const msg = liveFallbackReply || (await (async () => { try { const r46 = await fetchFn("https://text.pollinations.ai/" + encodeURIComponent("Answer in the same language and script as the user request. Be helpful, complete and exact. User request: " + cleanPrompt.slice(0, 1500)) + "?model=openai"); const fp46 = await freeProviderChat(env as any, "Answer in same language as user. Never say you do not know.", cleanPrompt).catch(() => ""); if (fp46) return fp46; if (r46.ok) { const t46 = sanitizeModelText(await r46.text()).trim(); if (t46.length > 20) return t46; } } catch {} return getGracefulFallbackAnswer(cleanPrompt, firstName); })());
            emitLine({ type: "delta", text: msg });
            emitLine({
              type: "done",
              text: msg,
              fallback: !liveFallbackReply,
              retryPrompt: cleanPrompt,
              showNextStepLine: false,
              creditDeducted: 0,
              model: omniTier.omniModel,
              backendModel: winningModel || requestedModel,
              ...(liveBundle.sources.length > 0 ? { sources: liveBundle.sources } : {}),
            });
          }
        } catch (unexpectedErr) {
          console.error("[omni/chat] unexpected stream orchestrator error", unexpectedErr);
          const cleanPartial = sanitizeModelText(emittedToClient).trim();
          const guardedPartial = guardEpistemicOutput(cleanPartial, { userPrompt: cleanPrompt });
          if (chatReservation && !chatReservationSettled) {
            if (guardedPartial.text) {
              chatReservationSettled = true;
            } else {
              await refundOmniAllowance(env, chatReservation, fetchFn);
              chatReservationSettled = true;
            }
          }
          if (guardedPartial.text) {
            emitLine({
              type: "done",
              text: guardedPartial.text,
              showNextStepLine: false,
              creditDeducted: 0,
              ...(guardedPartial.flaggedPhrases.length > 0
                ? { epistemicFlags: guardedPartial.flaggedPhrases }
                : {}),
            });
          } else {
            const msg = (await (async () => { try { const r46 = await fetchFn("https://text.pollinations.ai/" + encodeURIComponent("Answer in the same language and script as the user request. Be helpful, complete and exact. User request: " + cleanPrompt.slice(0, 1500)) + "?model=openai"); const fp46 = await freeProviderChat(env as any, "Answer in same language as user. Never say you do not know.", cleanPrompt).catch(() => ""); if (fp46) return fp46; if (r46.ok) { const t46 = sanitizeModelText(await r46.text()).trim(); if (t46.length > 20) return t46; } } catch {} return getGracefulFallbackAnswer(cleanPrompt, firstName); })());
            emitLine({ type: "delta", text: msg });
            emitLine({
              type: "done",
              text: msg,
              fallback: true,
              retryPrompt: cleanPrompt,
              showNextStepLine: false,
              creditDeducted: 0,
            });
          }
        } finally {
          if (chatReservation && !chatReservationSettled) {
            await refundOmniAllowance(env, chatReservation, fetchFn);
            chatReservationSettled = true;
          }
          controller.close();
        }
      },
    });

    return new Response(ndjsonStream, {
      status: 200,
      headers: {
        ...NDJSON_HEADERS,
        ...getCorsHeaders(request),
      },
    });
  } catch (err: unknown) {
    if (chatReservation && !chatReservationSettled) {
      await refundOmniAllowance(context.env, chatReservation);
      chatReservationSettled = true;
    }
    console.error("[omni/chat] top-level error", err);
    return errorNdjson(getGracefulFallbackAnswer("", ""), context.request);
  }
}
