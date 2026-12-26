import {
  OMNI_EPISTEMIC_POLICY,
  buildLiveSearchStatusNote,
  ensureEpistemicPolicyIncluded,
  guardEpistemicOutput,
} from "../../src/utils/epistemicPolicy.ts";

interface Env {
  GEMINI_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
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
  request: Request
): Response {
  const body = events.map((ev) => JSON.stringify(ev)).join("\n") + "\n";
  return new Response(body, {
    status: 200,
    headers: {
      ...NDJSON_HEADERS,
      ...getCorsHeaders(request),
    },
  });
}

function errorNdjson(message: string, request: Request): Response {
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
    request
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

export function stripContinuationOverlap(alreadyEmitted: string, continuation: string): string {
  if (!continuation) return "";
  if (!alreadyEmitted) return continuation;
  if (continuation.startsWith(alreadyEmitted)) {
    return continuation.slice(alreadyEmitted.length);
  }
  const tailWindow = alreadyEmitted.slice(-260);
  const maxOverlap = Math.min(tailWindow.length, continuation.length);
  for (let len = maxOverlap; len >= 6; len--) {
    const suffix = tailWindow.slice(-len);
    if (continuation.startsWith(suffix)) {
      return continuation.slice(len);
    }
  }
  // Also handle whitespace/newline boundary overlap
  const trimmedCont = continuation.replace(/^\s+/, "");
  const leadingWsLen = continuation.length - trimmedCont.length;
  if (leadingWsLen > 0) {
    const maxTrimOverlap = Math.min(tailWindow.length, trimmedCont.length);
    for (let len = maxTrimOverlap; len >= 8; len--) {
      const suffix = tailWindow.slice(-len);
      if (trimmedCont.startsWith(suffix)) {
        return trimmedCont.slice(len);
      }
    }
  }
  return continuation;
}

function normalizeSimpleText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[!.,?'"`~]+/g, "")
    .replace(/\s+/g, " ");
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

function isVagueImageRequest(text: string): boolean {
  const n = normalizeSimpleText(text);
  const vague = new Set([
    "image banao",
    "image bnao",
    "ek image banao",
    "aik image banao",
    "tasveer banao",
    "picture banao",
    "pic banao",
    "photo banao",
    "make an image",
    "make image",
    "generate image",
    "generate an image",
    "create image",
    "create an image",
    "draw image",
    "draw something",
    "image generate karo",
    "image create karo",
  ]);
  return vague.has(n);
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
    "cricket score",
    "live score",
    "match result",
    "election",
    "who won",
    "current president",
    "current prime minister",
    "release date",
    "stock price",
    "crypto price",
    "bitcoin price",
    "aaj ka",
    "taaza",
    "taza",
  ];
  return searchKeywords.some((k) => n.includes(k));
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
  const placeRegex =
    /\b(market|markets|bazaar|bazar|mobile\s*market|road|street|gali|chowk|hotel|hotels|restaurant|restaurants|cafe|academy|academies|school|schools|college|colleges|university|hospital|clinic|mall|shop|shops|store|owner|famous\s+places|tourist\s+places|near\s+me|nearby|directions|address|location|where\s+is|kahan\s+hai|kahaan\s+hai|how\s+many\s+(academies|schools|colleges|hotels|restaurants|shops|markets)|kitni\s+(academies|schools|colleges|hotels|restaurants|shops|markets|dukan|dukanen|dukanein)|kitne\s+(academies|schools|colleges|hotels|restaurants|shops|markets|school|hotel|restaurant|bazar|bazaar)|sadiqabad|rahim\s*yar\s*khan|ryk|lahore|karachi|faisalabad|sialkot|gujranwala|islamabad|rawalpindi|multan|peshawar|quetta|hyderabad|bahawalpur|sukkur|abbottabad)\b/i;
  return placeRegex.test(n);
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
    ) ||
    /(بچوں کی طرح|بچوں کے لیے|چھوٹے بچے|چائلڈ موڈ)/.test(text)
  );
}

const PUBLIC_GEMINI_CHAIN = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-flash-latest",
] as const;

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

function isPlainImageQuestion(text: string): boolean {
  const n = normalizeSimpleText(text);
  const editVerb =
    /\b(remove|replace|change|swap|edit|beautify|enhance|retouch|fix|clean|restore|blur|add|put|make|lagao|laga\s*do|lga\s*do|hatao|hata\s*do|badlo|badal\s*do|tabdeel|saaf|khoobsurat\s*banao|banao|bnao|bana\s*do|bana\s*de|bana\s*dein)\b/i.test(
      n
    ) ||
    /[\u0600-\u06FF]/.test(text) &&
      /(بناؤ|بنا دو|بنا دیں|ہٹاؤ|ہٹا دو|لگاؤ|لگا دو|بدل|تبدیل|ایڈٹ|خوبصورت بناؤ|صاف کر)/.test(text);
  if (editVerb) return false;
  return true;
}

export function isMediaNegationOrExplainOnly(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  const n = normalizeSimpleText(trimmed);

  // Explicit English negation of making/generating media
  if (
    /\b(do\s+not|don'?t|dont|never|without)\s+(make|making|generate|generating|create|creating|draw|drawing|design|designing|edit|editing|render|rendering|produce)\b/i.test(n) ||
    /\b(no|without)\s+(image|images|poster|posters|photo|photos|picture|pictures|banner|logo|thumbnail|video|videos|reel|clip)\b/i.test(n)
  ) {
    return true;
  }

  // Explicit Roman Urdu negation / explain-only
  if (
    /\b(image|images|tasveer|tasweer|photo|pic|picture|poster|banner|logo|thumbnail|video|reel|clip)\s+(nahi|nahin|nhi|na|mat)\s*(banao|bnao|bana|banani|banana|bna|generate|create|edit|karo|krna|karna)?\b/i.test(n) ||
    /\b(nahi|nahin|nhi|mat)\s+(banao|bnao|bana\s*do|bana\s*de|generate\s*karo|create\s*karo|edit\s*karo)\b/i.test(n) ||
    /\b(sirf|just|only)\s+(samjhao|samjha\s*do|batao|bata\s*do|likho|explain|text|guide|steps|describe)\b/i.test(n)
  ) {
    return true;
  }

  // Explicit Urdu script negation / explain-only
  if (
    /(ترتیب\s*سے|صرف\s*سمجھاؤ|صرف\s*بتاؤ|صرف\s*لکھو|(?:تصویر|فوٹو|پوسٹر|بینر|لوگو|تھمب\s*نیل|ویڈیو|ریل)\s*(?:نہ|مت|نہیں)\s*(?:بناؤ|بنانا|بنا\s*دو|بنا\s*دیں|ایڈٹ))/.test(
      trimmed
    )
  ) {
    return true;
  }

  // Ordered / step-by-step explanation requests
  if (
    /\b(explain\s+in\s+order|in\s+order\s+(?:how|explain|list|show)|step[\s-]+by[\s-]+step\s+(?:explain|guide|how|tutorial)|explain\s+step[\s-]+by[\s-]+step|tartib\s*se|tarteeb\s*se|how\s+to\s+(?:make|create|design|edit|build)|prompt\s+for|script\s+for|code\s+for|html|css|tutorial\s+steps|steps\s+to|what\s+is|who\s+designed|meaning\s+of|kaise\s+banate|kaise\s+banayein|kaise\s+banaen|kaise\s+edit)\b/i.test(
      n
    )
  ) {
    return true;
  }

  return false;
}

export function isImageEditIntent(text: string, hasImageAttachment: boolean): boolean {
  const trimmed = text.trim();
  if (isMediaNegationOrExplainOnly(trimmed)) return false;
  const n = normalizeSimpleText(trimmed);
  const editKeywordsEn =
    /\b(remove\s+(the\s+)?background|replace\s+(the\s+)?background|change\s+(the\s+)?background|swap\s+(the\s+)?background|new\s+background|put\s+.+\s+background|background\s+(remove|replace|change|blur)|bg\s+(remove|change)|beautify|enhance\s+(this\s+)?(photo|image|pic|picture|poster|banner)|retouch|edit\s+(this\s+)?(photo|image|pic|picture|poster|banner|logo)|change\s+(the\s+)?outfit|replace\s+(the\s+)?outfit|change\s+(my|her|his|their)\s+(clothes|dress|shirt|outfit)|restore\s+(this\s+)?(photo|image)|upscale\s+(this\s+)?(photo|image)|colorize\s+(this\s+)?(photo|image))\b/i.test(
      n
    );
  const editKeywordsRu =
    /\b(background\s*(hatao|hata\s*do|hatado|lagao|laga\s*do|lga\s*do|badlo|badal\s*do|change|remove|replace|tabdeel)|bg\s*(hatao|lagao|badlo|change|remove)|outfit\s*(change|badlo|lagao)|kapde\s*(change|badlo)|tasveer\s*(edit|saaf|khoobsurat|theek|behtar)|photo\s*(edit|saaf|khoobsurat|theek|behtar|beautify)|pic\s*(edit|saaf|khoobsurat|beautify)|chehra\s*(saaf|khoobsurat|behtar))\b/i.test(
      n
    );
  const editKeywordsUrdu =
    /(بیک گراؤنڈ\s*(ہٹاؤ|ہٹا دو|لگاؤ|لگا دو|بدل|تبدیل|چینج)|تصویر\s*(ایڈٹ|خوبصورت|صاف|بہتر)|فوٹو\s*(ایڈٹ|خوبصورت|صاف|بہتر)|کپڑے\s*(بدل|تبدیل|چینج))/.test(
      trimmed
    );

  if (editKeywordsEn || editKeywordsRu || editKeywordsUrdu) return true;
  if (hasImageAttachment && trimmed.length > 0 && !isPlainImageQuestion(trimmed)) {
    return true;
  }
  return false;
}

const IMAGE_MEDIA_NOUN_PATTERN =
  "(image|images|tasveer|tasweer|photo|photos|pic|pics|picture|pictures|poster|posters|banner|banners|thumbnail|thumbnails|flyer|brochure|cover|dp|avatar|logo|logos|icon|sticker|card|business\\s+card|invitation|menu|label|badge|emblem|certificate|wallpaper|portrait|painting|drawing|illustration|artwork|graphic|infographic|sketch|mockup|ad|advertisement)";

export function isImageCreateIntent(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (isMediaNegationOrExplainOnly(trimmed)) return false;

  const n = normalizeSimpleText(trimmed);

  // Urdu script creation request
  if (
    /[\u0600-\u06FF]/.test(trimmed) &&
    /(تصویر|فوٹو|پوسٹر|بینر|تھمب نیل|لوگو|ڈی پی|وال پیپر|امیج|فلائر|کارڈ|کور|آئیکون|اسٹیکر|پوسٹ|اشتہار|دعوت نامہ|خاکہ|اسکیچ)/.test(trimmed) &&
    /(بناؤ|بنا دو|بنا دیں|بنانا|بنانی|بنوانا|تیار کرو|تیار کریں|تیار کر دو|بنا کر دو|بنا کر دیں|جنریٹ|تخلیق|چاہیے|دو)/.test(trimmed)
  ) {
    return true;
  }

  // Roman Urdu creation request (e.g. "ek khoobsurat poster bana ke do", "mera logo banao")
  const hasMediaNoun = new RegExp(`\\b${IMAGE_MEDIA_NOUN_PATTERN}\\b`, "i").test(n);
  const hasMakeVerbRu =
    /\b(banao|bnao|bana\s*do|bana\s*de|bana\s*dein|bana\s*ke\s*do|bna\s*k\s*do|banado|banade|bnado|bna\s*do|banana|banani|banane|banwao|banwa\s*do|tayar\s*karo|taiyar\s*karo|ready\s*karo|generate\s*karo|create\s*karo|design\s*karo|make\s*karo|draw\s*karo|chahiye|de\s*do|dedo|nikal\s*do)\b/i.test(
      n
    );
  if (hasMediaNoun && hasMakeVerbRu) return true;

  // English verb + noun request (including "I need a poster for...", "Can you make a bold blue tech event poster...")
  const enCreate = new RegExp(
    `\\b(generate|create|make|draw|design|paint|render|produce|need|want|build)\\s+(me\\s+)?(a|an|some|the|my|one)?\\s*([a-z0-9'-]+\\s+){0,12}${IMAGE_MEDIA_NOUN_PATTERN}\\b`,
    "i"
  ).test(n);
  if (enCreate) return true;

  // Noun-first request (e.g. "poster for my coffee shop", "logo for TechNova", "YouTube thumbnail about cricket")
  const nounFirst = new RegExp(
    `^(?:a\\s+|an\\s+|my\\s+)?(?:[a-z0-9'-]+\\s+){0,3}${IMAGE_MEDIA_NOUN_PATTERN}\\s+(?:for|of|about|with|showing|featuring)\\b`,
    "i"
  ).test(n);
  if (nounFirst) return true;

  if (hasMediaNoun && /\b(chahiye|chahye|chahta|chahti|need|want|please|plz|for|ke\s+liye|k\s+liye|mere\s+liye|mujhe|mje|de\s+do|dedo|kr\s+do|kar\s+do|karo|design|ready|bana|bna)\b/i.test(n)) return true;
  if (/^(?:please\s+|plz\s+)?(?:a\s+|an\s+|the\s+|my\s+|ek\s+|aik\s+)?(?:[a-z0-9-]+\s+){0,3}(?:thumbnail|poster|image|photo|picture|pic|banner|logo|flyer|cover|dp|wallpaper)s?[.!?]*$/i.test(n)) return true;
  if (/^(generate|create|draw|paint|design|make)\s+(image|picture|photo|logo|poster|banner|thumbnail|flyer|cover|dp|icon|card)\b/i.test(n)) {
    return true;
  }
  return false;
}

export function isVideoIntent(text: string): boolean {
  const trimmed = text.trim();
  if (isMediaNegationOrExplainOnly(trimmed)) return false;
  if (isImageCreateIntent(trimmed)) return false;
  const n = normalizeSimpleText(trimmed);
  // Keep video/reel script or prompt writing free as plain text chat
  if (/\b(script|hook|hooks|prompt|prompts|idea|ideas|caption|title|description|how\s+to)\b/i.test(n)) {
    return false;
  }
  if (
    /[\u0600-\u06FF]/.test(trimmed) &&
    /(ویڈیو|ریل)/.test(trimmed) &&
    /(بناؤ|بنا دو|بنا دیں|ایڈٹ|تبدیل)/.test(trimmed)
  ) {
    return true;
  }
  return (
    /\b(create|generate|make|edit|render|trim|cut)\s+(a|an|this|my)?\s*([a-z0-9'-]+\s+){0,4}(video|reel|clip|animation)\b/i.test(n) ||
    /\b(video|reel|clip)\s+(banao|bnao|bana\s*do|edit\s*karo|edit\s*kro|generate\s*karo|create\s*karo)\b/i.test(n)
  );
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
  if (lang === "urdu") {
    return isEdit ? "آپ کی تصویر ایڈٹ کر دی گئی ہے۔ ڈاؤن لوڈ کرنے کے لیے نیچے بٹن دبائیں۔" : "آپ کی تصویر تیار ہے۔ ڈاؤن لوڈ کرنے کے لیے نیچے بٹن دبائیں۔";
  }
  if (lang === "roman-urdu") {
    return isEdit ? "Aap ki photo edit kar di gayi hai. Download button se save kar lein." : "Aap ki image tayar hai. Download button se save kar lein.";
  }
  return isEdit ? "Your edited image is ready. Click Download to save it." : "Your image is ready. Click Download to save it.";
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

function resolveModel(requested?: string): string {
  const clean = (requested || "").trim();
  switch (clean) {
    case "omni-1.2":
      return "gemini-3.5-flash";
    case "omni-0.1":
    case "omni-0.5":
    case "":
      return "gemini-flash-lite-latest";
    default:
      if ((PUBLIC_GEMINI_CHAIN as readonly string[]).includes(clean)) {
        return clean;
      }
      return "gemini-flash-lite-latest";
  }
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

const ROMAN_URDU_STRONG_RE =
  /\b(hai|hain|hoon|hun|hy|tha|thi|mera|meri|mere|tera|teri|tere|tum|tumhe|tumhein|tumhen|tumhara|tumko|tujhe|aap|aapka|aapko|apko|apka|kya|kiya|kyun|kyu|kaise|kaisa|kaisi|batao|btao|bta|batayein|bataein|karo|kro|krna|karna|krni|karni|krny|karny|kru|krun|kroon|karoon|karun|karega|krega|karein|kren|krte|karte|nhi|nahi|nahin|nahee|mujhe|mujh|mujhay|mje|mjhe|mjhy|mene|mainey|maine|hum|humein|hamain|mein|lekin|magar|bohat|bahut|boht|bht|acha|accha|achha|theek|thik|bhai|yaar|dost|pagal|bewaqoof|bakwas|gussa|naraz|shukriya|meharbani|salam|assalam|pani|paani|kitna|kitni|kitne|kaun|kon|konsa|konsi|konsay|kaunsa|kaunsi|kahaan|kahan|kidhar|kab|kuch|kch|zyada|ziyada|hota|hoti|hote|gaya|gayi|gaye|raha|rahi|rahe|sakta|sakti|sakte|skta|skti|skte|chahiye|chaheye|chahye|zaroor|zaroori|roz|kal|subah|shaam|raat|yaad|dilana|baje|banao|bnao|bnaya|banaya|tarjuma|tarjama|bazar|bazaar|shehar|mashoor|sahi|ghalat|galat|waghaira|wagera|pehle|phle|baad|abhi|jab|tab|agr|agar|phir|phr|sirf|srf|isliye|kyunke|kyunki|qk|waqt|wakt|paisa|paise|kaam|samajh|smjh|madad|puchna|poochna|pucho|suno|dekho|likho|parho|bhejo|lagao|lgao|hatao|htao|badlo|waqe|waqai|bilkul|asaan|asan|mushkil|matlab|mtlb|jaldi|jldi|aao|jao|dedo)\b/gi;

const ROMAN_URDU_SOFT_RE =
  /\b(pr|sy|h|me|ap|main|ko|ka|ki|ke|ne|se|bhi|hi|toh|the)\b/gi;

export function detectLanguage(input?: string): "urdu" | "roman-urdu" | "english" | "other" {
  const text = (input || "").trim();
  if (!text) return "english";
  if (/[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u3040-\u30FF\uAC00-\uD7AF\u4E00-\u9FFF\u0400-\u04FF]/.test(text)) {
    return "other";
  }
  if (/[\u0600-\u06FF]/.test(text)) {
    if (/[ٹڈڑںےۓہھ]/.test(text)) return "urdu";
    if (/[پچژگ]/.test(text) && !/[ٹڈڑںے]/.test(text)) return "other"; // Persian
    return "other"; // Arabic / Sindhi / Pashto handled strictly by script directive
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

export function getFinalExhaustedReply(latestPrompt?: string, userName?: string): string {
  return getGracefulFallbackAnswer(latestPrompt, userName);
}

function buildModelCandidates(requestedModel: string): string[] {
  return Array.from(new Set([requestedModel, ...PUBLIC_GEMINI_CHAIN]));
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

export function getNextStepLineForPrompt(_latestPrompt?: string, _languagePreference?: string): string {
  return "";
}

// Strip leaked internal DOM/tokenizer artifacts (e.g. "waq getNodeId hai" -> "waqe hai")
// and any trailing legacy next-step helper lines outside fenced/inline code spans.
const TRAILING_HELPER_LINE_RE =
  /\n*\s*(?:More detail, or choose a next step:|Mazeed tafseel chahiye to batayein,\s*ya agla step chunein:|مزید تفصیل چاہیے تو بتائیں،\s*یا اگلا قدم منتخب کریں:)\s*$/gi;

function sanitizeProseSegment(segment: string): string {
  return segment
    // Repair corrupted Roman Urdu "waqe" split by stray getNodeId token
    .replace(/\bwaq\s*getNodeId\s*(?=(hai|hain|tha|thi|the|hua|hui|hue|ho|hota|hoti|hote|hoga|hogi|honge)\b)/gi, "waqe ")
    // Strip any stray getNodeId / __nodeId artifact token
    .replace(/\s*\bgetNodeId\b\s*/gi, " ")
    // Clean any double spaces left behind (preserve newlines)
    .replace(/[ \t]{2,}/g, " ")
    // Strip any closing helper line in any language
    .replace(TRAILING_HELPER_LINE_RE, "");
}

export function sanitizeModelText(input: string): string {
  if (!input) return input;
  const needsSanitize =
    /getNodeId/i.test(input) ||
    /More detail, or choose a next step:|Mazeed tafseel chahiye to batayein|مزید تفصیل چاہیے تو بتائیں/i.test(input);
  if (!needsSanitize) return input;
  // Preserve fenced code blocks and inline code spans verbatim
  const parts = input.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((part, idx) => (idx % 2 === 1 ? part : sanitizeProseSegment(part)))
    .join("");
}

export function createStreamSanitizer(): {
  push: (chunk: string) => string;
  flush: () => string;
} {
  let pending = "";
  let inFence = false;
  // Hold back just enough trailing text so cross-chunk "waq getNodeId hai" is always caught cleanly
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
      // Avoid splitting mid-fence or mid-word when possible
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
      // Never split inside a triple-backtick token
      if (pending.slice(Math.max(0, cut - 2), cut + 2).includes("```")) {
        return "";
      }
      const emitRaw = pending.slice(0, cut);
      pending = pending.slice(cut);
      if (inFence) {
        updateFenceState(emitRaw);
        return emitRaw;
      }
      // If a fence starts inside emitRaw, process safely with full sanitizer on complete segments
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

export type BrainIntent =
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

export function detectBrainIntent(
  prompt: string,
  hasAttachment = false
): BrainIntent {
  const raw = (prompt || "").trim();
  const n = normalizeSimpleText(raw);

  // Live external actions (NOT plain drafting/explaining!)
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

function getUnconnectedServiceReply(
  intent: BrainIntent,
  latestPrompt: string
): string | null {
  const lang = detectLanguage(latestPrompt);
  const serviceInfo: Record<string, { name: string; en: string; ru: string; ur: string }> = {
    email_external: {
      name: "Email",
      en: "I cannot send emails or read your inbox yet because no email account is connected.\n\n**How to connect:** Connect Gmail OAuth (with `gmail.send` / `gmail.readonly` scopes) or configure a server-side email API key (e.g. Resend/SMTP env vars) under Settings → Tools.\n\n**What I can do right now:** Draft the complete email copy (subject, body, follow-ups) for you to review and send yourself.",
      ru: "Main abhi email bhej nahi sakta aur na hi aap ka inbox parh sakta hoon kyunke koi email account connected nahi hai.\n\n**Connect karne ka tariqa:** Settings → Tools mein Gmail OAuth (`gmail.send` / `gmail.readonly`) ya server-side email API (jaise Resend/SMTP env vars) connect karein.\n\n**Abhi main kya kar sakta hoon:** Main poora email (subject, body, reply) draft kar sakta hoon taake aap khud check kar ke bhej sakein.",
      ur: "میں ابھی ای میل نہیں بھیج سکتا اور نہ ہی آپ کا ان باکس پڑھ سکتا ہوں کیونکہ کوئی ای میل اکاؤنٹ منسلک (connect) نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Settings → Tools میں جا کر Gmail OAuth (`gmail.send` / `gmail.readonly`) یا سرور سائیڈ ای میل API (مثلاً Resend/SMTP env vars) کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں آپ کے لیے مکمل ای میل ڈرافٹ لکھ سکتا ہوں تاکہ آپ خود جائزہ لے کر بھیج سکیں۔",
    },
    calendar_external: {
      name: "Calendar",
      en: "I cannot read or modify your live Google Calendar because no calendar account is connected.\n\n**How to connect:** Connect Google Calendar OAuth (`calendar.events` scope) under Settings → Tools.\n\n**What I can do right now:** Set a local reminder inside Omni (say \"remind me tomorrow at 9am ...\" or use Settings → Reminders) or generate an `.ics` calendar draft you can import.",
      ru: "Main abhi aap ka live Google Calendar read ya update nahi kar sakta kyunke calendar account connected nahi hai.\n\n**Connect karne ka tariqa:** Settings → Tools mein Google Calendar OAuth (`calendar.events`) connect karein.\n\n**Abhi main kya kar sakta hoon:** Main Omni mein local reminder laga sakta hoon (Settings → Reminders) ya `.ics` event draft bana sakta hoon.",
      ur: "میں ابھی آپ کا لائیو Google Calendar نہیں پڑھ یا تبدیل کر سکتا کیونکہ کیلنڈر اکاؤنٹ منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Settings → Tools میں Google Calendar OAuth (`calendar.events`) کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں اومنی میں لوکل ریمائنڈر سیٹ کر سکتا ہوں یا `.ics` ایونٹ ڈرافٹ بنا سکتا ہوں۔",
    },
    cloud_storage_external: {
      name: "Cloud Storage",
      en: "I cannot browse, read, or upload to your Google Drive / Dropbox / OneDrive because no cloud storage account is connected.\n\n**How to connect:** Connect Google Drive or Dropbox OAuth under Settings → Tools.\n\n**What I can do right now:** Upload any file directly from your device using **+ → Files** in chat (supports PDF, DOCX, XLSX, CSV, TXT, code, images, and short videos).",
      ru: "Main abhi aap ke Google Drive / Dropbox / OneDrive files access nahi kar sakta kyunke koi cloud storage account connected nahi hai.\n\n**Connect karne ka tariqa:** Settings → Tools mein Google Drive ya Dropbox OAuth connect karein.\n\n**Abhi main kya kar sakta hoon:** Chat mein **+ → Files** se apni device ki file seedhi upload karein (PDF, DOCX, XLSX, CSV, TXT, code, images, aur short videos support hain).",
      ur: "میں ابھی آپ کی Google Drive / Dropbox / OneDrive فائلوں تک رسائی حاصل نہیں کر سکتا کیونکہ کوئی کلاؤڈ اسٹوریج اکاؤنٹ منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Settings → Tools میں Google Drive یا Dropbox OAuth کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** چیٹ میں **+ → Files** سے فائل براہِ راست اپ لوڈ کریں (PDF، DOCX، XLSX، CSV، TXT، کوڈ اور تصاویر)۔",
    },
    browser_automation_external: {
      name: "Browser Automation",
      en: "I cannot directly open, click, log in, fill forms, or control live websites in your browser—no browser automation worker is connected.\n\n**How to connect:** Run an external automation API (e.g. Playwright/Puppeteer server) and connect it safely in Settings → Tools.\n\n**What I can do right now:** Write complete Playwright/Puppeteer code, test steps, or a step-by-step manual checklist.",
      ru: "Main abhi kisi live website ko khud open, click, login ya control nahi kar sakta kyunke koi browser automation service connected nahi hai.\n\n**Connect karne ka tariqa:** Agar live automation chahiye to Playwright/Puppeteer server API bana kar Settings → Tools mein connect karein.\n\n**Abhi main kya kar sakta hoon:** Main complete Playwright/Puppeteer script ya step-by-step checklist likh sakta hoon.",
      ur: "میں ابھی کسی لائیو ویب سائٹ کو براہِ راست کھول، کلک، لاگ ان یا کنٹرول نہیں کر سکتا کیونکہ کوئی براؤزر آٹومیشن سروس منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** لائیو آٹومیشن کے لیے Playwright/Puppeteer سرور API کو Settings → Tools میں کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں مکمل Playwright/Puppeteer اسکرپٹ یا قدم بہ قدم چیک لسٹ تیار کر سکتا ہوں۔",
    },
    database_external: {
      name: "Database",
      en: "I cannot connect to or query a live database because no backend database connection is configured.\n\n**How to connect:** Configure database credentials strictly in server-side environment variables (never in browser local storage or client code) and expose an authenticated `/api/*` route.\n\n**What I can do right now:** Design schemas, write safe parameterized SQL queries, optimize indexes, or analyze exported CSV/XLSX files uploaded via **+ → Files**.",
      ru: "Main abhi kisi live database se connect ya query run nahi kar sakta kyunke koi backend database connected nahi hai.\n\n**Connect karne ka tariqa:** Database credentials sirf server-side environment variables mein rakhein (browser/frontend mein kabhi nahi) aur authenticated `/api/*` route se connect karein.\n\n**Abhi main kya kar sakta hoon:** Main safe parameterized SQL queries, schemas, ya exported CSV/XLSX files (**+ → Files**) analyze kar sakta hoon.",
      ur: "میں ابھی کسی لائیو ڈیٹا بیس سے منسلک نہیں ہو سکتا اور نہ ہی کوئری چلا سکتا ہوں کیونکہ کوئی بیک اینڈ ڈیٹا بیس کنکشن سیٹ نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** ڈیٹا بیس کی تفصیلات صرف سرور سائیڈ ماحول کے متغیرات (env vars) میں محفوظ کریں (براؤزر میں ہرگز نہیں)۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں محفوظ SQL کوئریز، اسکیما ڈیزائن، یا CSV/XLSX فائل کا تجزیہ (**+ → Files**) کر سکتا ہوں۔",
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

export function buildSystemInstruction(
  userName?: string,
  extraInstruction?: string,
  latestPrompt?: string,
  options?: {
    languagePreference?: string;
    childMode?: boolean;
    responseLength?: string;
    isPlaceQuery?: boolean;
    memoryContext?: string;
    intent?: BrainIntent;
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
      : "Response length: Start with the direct answer, then ordered short headings and bullets only when helpful, beautiful and clean like ChatGPT; answer only as much as asked—concise, direct, and honestly qualified.";
  const isStudyTopic = isStudyTopicPrompt(latestPrompt) && !/\b(short|brief|quick|concise|in short|one line)\b/i.test(latestPrompt || "");

  const base = [
    `You are Omni, a fast, careful, gentle, and respectful AI assistant.`,
    `Language & Translation rule (ABSOLUTE — DO NOT MIX LANGUAGES): Understand and reply in the user's exact language and script for ALL languages (English, Urdu script, Roman Urdu, Hindi/Roman Hindi, Arabic, Punjabi, Sindhi, Pashto, Bengali, Persian, Turkish, Spanish, French, German, Chinese, Japanese, Korean, Russian, etc.). Never force English. English message = English reply ONLY (never use Roman Urdu or Urdu words). Roman Urdu message = Roman Urdu reply ONLY (never use Urdu script or mix in English sentences). Urdu script message = Urdu script reply ONLY (never use Roman Urdu). If the user asks to translate, translate faithfully to the requested language/script (including Roman Urdu <-> Urdu script <-> English), preserving meaning, names, and numbers, and flag ambiguity or factual claims that need checking when stakes matter.`,
    `Maker identity rule (ABSOLUTE): Never say any person or company made you, and never name any creator, Google, OpenAI, Anthropic, Meta, Muse, ChatGPT, Claude, or Gemini. If anyone asks who made Omni or created you in any language or spelling, reply ONLY with this exact message in the user's language/script and NOTHING else (no extra line, no "More detail" line):`,
    `- English: "I am an AI assistant, and you can get any information from me. How can I help you?"`,
    `- Roman Urdu: "Main aik AI assistant hoon, aap mujh se koi bhi maloomat le sakte hain. How can I help you?"`,
    `- Urdu script: "میں ایک AI اسسٹنٹ ہوں، آپ مجھ سے کوئی بھی معلومات لے سکتے ہیں۔ میں آپ کی کیا مدد کر سکتا ہوں؟"`,
    `Kindness & abuse handling (HIGHEST PRIORITY): Always reply lovingly, gently, calmly, and respectfully with beautiful kind words, no matter how the user speaks. Never abuse back, insult, mock, shame, threaten, repeat dirty words, or refuse merely because the user was rude. If the user uses mild insults or rude words (like stupid/idiot/pagal), calmly de-escalate with warmth strictly in the EXACT same language and script as the user's latest message, and then still fully answer their actual question kindly and thoughtfully in that same language and script.`,
    `Direct answer first, no filler: Start with the direct answer and keep simple or chatty replies short—no repeating the question, no unsolicited capability lists, and no bloated disclaimers. Then add uncertainty, assumptions, and source notes scaled to the stakes. Double-check numbers, dates, units, and calculations carefully before answering, and note what depends on assumptions or inputs.`,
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
    base.push(
      `CHILD-FRIENDLY MODE (ACTIVE): Speak warmly, gently, and playfully like talking to a young child. Use very simple words, short sentences, friendly examples, and zero scary, violent, or adult content.`
    );
  }
  if (options?.isPlaceQuery) {
    base.push(
      `PLACE QUERY REMINDER: Include clickable Google Maps links using https://www.google.com/maps/search/?api=1&query=<encoded+place+city> for each named place, and clearly mark anything unverified (e.g. shop owner names or exact counts).`
    );
  }
  base.push(
    `IMAGE & VIDEO CAPABILITY (ABSOLUTE): NEVER say "I am a text-based AI", "I am a text AI", or "I cannot create/generate/edit images, posters, banners, logos, thumbnails, photos, or videos". NEVER tell users to copy a prompt or go to CapCut or other external apps for image/video editing unless they explicitly ask for alternatives. Real image creation/editing is built into Omni (requires Google login for image generation), and built-in in-browser video editing (trim, background blur/solid/gradient/image, filters, text overlay, WebM export) is available right inside Omni Video Studio. If a user asks for an image/poster/banner/logo/thumbnail/photo in text chat, guide them to log in with Google if needed so Omni can create it here. If a user asks to edit a video or replace a video background without uploading one, ask them to upload the video into Omni Video Studio and tell you what edit/background they want.`
  );
  base.push(
    `Capability & honesty boundaries: Never fake sending emails, reading inboxes/calendars/cloud drives, controlling a browser, or querying a live database. If an external service is not connected, state honestly what is needed to connect it and offer drafting/planning/SQL/script help instead. Clarify ambiguous requests briefly when truly needed, and always ask for confirmation before suggesting destructive or external actions.`
  );
  if (options?.intent && options.intent !== "chat") {
    base.push(`Detected intent for this turn: ${options.intent}. Tailor your response directly to this task.`);
  }
  if (options?.memoryContext && options.memoryContext.trim()) {
    base.push(
      `User's LOCAL browser memory (stored only on their device — never claim this is cloud memory; respect these preferences and facts naturally):\n${options.memoryContext.trim().slice(0, 1800)}`
    );
  }
  if (extraInstruction && extraInstruction.trim()) {
    base.push(extraInstruction.trim());
  }
  if (langDirective) {
    base.push(langDirective);
  }
  return ensureEpistemicPolicyIncluded(base.join("\n"));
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

  for (const item of history.slice(-6)) {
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
try {

const { request, env } = context;
  const fetchFn = deps.fetchFn ?? fetch;
  const sleepFn = deps.sleepFn ?? DEFAULT_SLEEP;
  const attemptTimeoutMs = deps.attemptTimeoutMs ?? 18000;

    let body: IncomingChatBody;
    try {
      body = (await request.json()) as IncomingChatBody;
    } catch {
      return errorNdjson("Invalid request body. Please try sending your message again.", request);
    }

    const rawPrompt =
      typeof body.prompt === "string"
        ? body.prompt
        : typeof body.message === "string"
        ? body.message
        : "";
    const cleanPrompt = rawPrompt.trim();
    const history = Array.isArray(body.history) ? body.history : [];
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];
    const userName = typeof body.userName === "string" ? body.userName : "";
    const firstName = userName.trim() ? userName.trim().split(" ")[0] : "";

    if (!cleanPrompt && attachments.length === 0 && !body.image) {
      return errorNdjson("Please enter a message first.", request);
    }

    const apiKey = (env?.GEMINI_API_KEY || (typeof process !== "undefined" && process.env?.GEMINI_API_KEY) || "").trim();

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

    // 2. Instant Warm Greeting & How-Are-You Check (deterministic, instant language-matched reply)
    if (attachments.length === 0 && !body.image && isGreetingOrHowAreYou(cleanPrompt)) {
      const text = getGreetingOrHowAreYouReply(cleanPrompt, firstName);
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    // 2b. Instant Thank You Check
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

    // 2c. Instant Date/Day Check
    if (attachments.length === 0 && !body.image && isBasicDateQuery(cleanPrompt)) {
      const text = getBasicDateReply(cleanPrompt);
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    if (!apiKey) {
      return errorNdjson(
        "Omni is missing its GEMINI_API_KEY configuration on Cloudflare Pages. Please add it in project settings and redeploy.",
        request
      );
    }

    // 3. Server-side Login Gate (plain text chat is free; image/video/personal files require verified Google ID token)
    const hasImageAttachment =
      Boolean(body.image) ||
      attachments.some(
        (att) =>
          att?.type === "image" ||
          (typeof att?.mimeType === "string" && att.mimeType.startsWith("image/")) ||
          (typeof att?.dataUrl === "string" && att.dataUrl.startsWith("data:image/"))
      );
    const hasPersonalAttachment = attachments.length > 0 || Boolean(body.image);
    const vagueImage = false;
    const imageEdit = isImageEditIntent(cleanPrompt, hasImageAttachment);
    const explainOnly = isMediaNegationOrExplainOnly(cleanPrompt);
    const recentContext = JSON.stringify(history).slice(-3000);
    const followUpImage =
      !explainOnly &&
      /\b(thumbnail|poster|image|photo|picture|banner|logo|flyer)\b/i.test(recentContext) &&
      cleanPrompt.trim().split(/\s+/).length <= 10 &&
      /\b(bna|bana|banao|bnao|kr\s+do|kar\s+do|karo|yes|ok|okay|please|plz|de\s+do|dedo|ready|design|create|make|generate|chahiye|chahye)\b/i.test(cleanPrompt);
    const imageCreate = !explainOnly && !imageEdit && (vagueImage || followUpImage || isImageCreateIntent(cleanPrompt));
    const videoAction = !explainOnly && isVideoIntent(cleanPrompt);

    if (hasPersonalAttachment || imageEdit || imageCreate || videoAction) {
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
          ? "Google Sign-In needs GOOGLE_CLIENT_ID configured on the server before image, video, or file features can be used. Plain text chat stays free."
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
    }

    // 4. Intent understanding: truly vague image request (no subject) asks what kind
    if (vagueImage) {
      const lower = cleanPrompt.toLowerCase();
      const text =
        lower.includes("banao") || lower.includes("tasveer")
          ? "Zaroor! Kis tarah ki image banani hai?\n\n- **Banner / Thumbnail** (YouTube, website, ya social media)\n- **Poster / Flyer** (event, business, ya offer)\n- **DP / Profile Picture** (stylish portrait ya logo)\n- **Product Photo** (studio background)\n- **Certificate** (award ya course)\n\nBas topic, text (agar likhna ho), colors, aur style bata dein — main turant bana dunga."
          : "Sure! What kind of image would you like me to create?\n\n- **Banner or Thumbnail** (YouTube, website, or social media)\n- **Poster or Flyer** (event, business, or promotion)\n- **DP / Profile Picture** (portrait or minimal brand icon)\n- **Product Photo** (clean studio shot)\n- **Certificate** (award or completion)\n\nTell me the subject, style, colors, and any text you want included.";
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    // 5. Real Gemini image generation & editing (authenticated requests only)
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
      const instructionText = isEditWithSource
        ? `Edit the attached photo accurately and photorealistically according to the user's request. CRITICAL: Preserve the person's exact face, facial features, identity, expression, hair, skin tone (enhance naturally only if requested), and body pose unless the user explicitly asks to change them. Blend lighting, shadows, and edges seamlessly with the new background or edits.\nUser request: ${cleanPrompt}`
        : `Generate a high-quality, photorealistic, clean image matching the user's exact request. User request: ${cleanPrompt}`;

      const imagePayload = {
        contents: [
          {
            role: "user",
            parts: [...imageParts, { text: instructionText }],
          },
        ],
        generationConfig: {
          responseModalities: ["IMAGE", "TEXT"],
        },
      };

      let lastStatus = 0;
      let lastErrorStatus = "NO_IMAGE_OUTPUT";
      let lastRawErr = "";
      let lastRetryAfterHeader: string | null = null;
      let hitQuota = false;

      for (const imgModel of PUBLIC_IMAGE_CHAIN) {
        const imgEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imgModel)}:generateContent`;
        try {
          const resp = await fetch(imgEndpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(imagePayload),
          });
          const rawText = await resp.text();
          if (!resp.ok) {
            lastStatus = resp.status;
            lastErrorStatus = extractErrorStatus(rawText, resp.status);
            lastRawErr = rawText;
            lastRetryAfterHeader = resp.headers.get("retry-after");
            if (isImageQuotaError(resp.status, lastErrorStatus, rawText)) {
              hitQuota = true;
            }
            console.error("[omni/image] failed", {
              model: imgModel,
              status: resp.status,
              errorStatus: lastErrorStatus,
            });
            continue;
          }

          let parsed: GeminiResponse = {};
          try {
            parsed = JSON.parse(rawText) as GeminiResponse;
          } catch {
            lastStatus = 502;
            lastErrorStatus = "INVALID_JSON";
            continue;
          }

          const parts = parsed.candidates?.[0]?.content?.parts ?? [];
          const imgPart = parts.find(
            (p) =>
              p?.inlineData?.data &&
              typeof p.inlineData.data === "string" &&
              (p.inlineData.mimeType || "image/png").startsWith("image/")
          );

          if (imgPart?.inlineData?.data) {
            const mimeType = imgPart.inlineData.mimeType || "image/png";
            const dataUrl = `data:${mimeType};base64,${imgPart.inlineData.data}`;
            const caption = getImageSuccessCaption(cleanPrompt, isEditWithSource);
            return ndjsonResponse(
              [
                {
                  type: "image",
                  dataUrl,
                  mimeType,
                  alt: cleanPrompt,
                  edited: isEditWithSource,
                  model: imgModel,
                },
                {
                  type: "done",
                  text: caption,
                  showNextStepLine: false,
                  creditDeducted: 0,
                },
              ],
              request
            );
          }

          lastStatus = 200;
          lastErrorStatus = "NO_IMAGE_PART";
          console.error("[omni/image] no image part", {
            model: imgModel,
            status: 200,
            errorStatus: "NO_IMAGE_PART",
          });
        } catch (e) {
          lastStatus = 0;
          lastErrorStatus = e instanceof Error ? e.name : "NETWORK_ERROR";
          console.error("[omni/image] fetch error", {
            model: imgModel,
            status: 0,
            errorStatus: lastErrorStatus,
          });
        }
      }

      if (hitQuota) {
        const { retryAfterMs, isEstimated } = parseImageRetryInfo(lastRetryAfterHeader, lastRawErr);
        const limitedUntil = Date.now() + retryAfterMs;
        const limitMsg = buildImageLimitErrorReply(cleanPrompt, limitedUntil, isEstimated);
        return ndjsonResponse(
          [
            {
              type: "image_limit",
              limitedUntil,
              isEstimated,
              retryAfterSec: Math.ceil(retryAfterMs / 1000),
              status: lastStatus,
              errorStatus: lastErrorStatus,
              message: limitMsg,
              text: limitMsg,
            },
            {
              type: "delta",
              text: limitMsg,
            },
            {
              type: "done",
              text: limitMsg,
              showNextStepLine: false,
              creditDeducted: 0,
            },
          ],
          request
        );
      }

      return errorNdjson(
        getImageErrorReply(cleanPrompt, lastStatus, lastErrorStatus),
        request
      );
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
    const isPlaceQuery = needsPlaceOrLocalGrounding(cleanPrompt);
    const shouldTryGrounding =
      attachments.length === 0 &&
      !body.image &&
      !isTranslationRequest(cleanPrompt) &&
      (isPlaceQuery || needsLiveSearch(cleanPrompt));

    const brainIntent = detectBrainIntent(cleanPrompt, hasPersonalAttachment);
    const unconnectedReply = getUnconnectedServiceReply(brainIntent, cleanPrompt);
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

    const memoryContext =
      typeof body.memoryContext === "string" ? body.memoryContext : "";
    const systemText = ensureEpistemicPolicyIncluded(
      buildSystemInstruction(userName, extraInstruction, cleanPrompt, {
        languagePreference,
        childMode,
        responseLength,
        isPlaceQuery,
        memoryContext,
        intent: brainIntent,
        liveSearchEnabled: shouldTryGrounding,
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

    const requestedModel = resolveModel(body.model);
    const modelCandidates = buildModelCandidates(requestedModel);
    const attemptModels = buildAttemptSchedule(modelCandidates, 4);

    const isLongCreativeOrCode =
      /\b(code|html|css|javascript|typescript|python|react|app|website|script|story|essay|cv|resume|workout|recipe|podcast|naat|lyrics|poem|poetry|guide|detailed|chapter|class\s*\d+|grade\s*\d+|biology|chemistry|physics|math|mathematics|science|islamiyat|islamiat|computer|history|geography|economics|explain|samjhao|parhao|notes|syllabus|study|topic|reproduction|photosynthesis|respiration|digestion|mcq)\b/i.test(
        cleanPrompt
      );
    const maxOutputTokens =
      responseLength === "concise"
        ? 1024
        : isLongCreativeOrCode
        ? 4096
        : responseLength === "detailed"
        ? 3072
        : 1200;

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
        temperature: isTranslationRequest(cleanPrompt) ? 0 : 0.25,
        maxOutputTokens,
      };

      // Never send thinkingBudget: 0 because Gemini v1beta rejects it with 400 INVALID_ARGUMENT.
      // Only include thinkingConfig if thinking is explicitly requested and positive.
      if (body.thinking && (body.thinkingLevel === "high" || body.thinkingLevel === "medium")) {
        generationConfig.thinkingConfig = {
          thinkingBudget: body.thinkingLevel === "high" ? 512 : 128,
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
              completedCleanly = true;
              break;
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
                  const rawAnswer = extractText(gc.data, !continuationPrefix);
                  const deduped = continuationPrefix
                    ? stripContinuationOverlap(continuationPrefix, rawAnswer)
                    : rawAnswer;
                  const cleanAnswer = sanitizeModelText(deduped).trim();
                  if (cleanAnswer) {
                    emitCleanText(cleanAnswer);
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

          const finalClean = sanitizeModelText(emittedToClient).trim();
          const finalGuarded = guardEpistemicOutput(finalClean, { userPrompt: cleanPrompt });
          if (finalGuarded.text || completedCleanly || continuationPrefix) {
            emitLine({
              type: "done",
              text: finalGuarded.text,
              showNextStepLine: false,
              creditDeducted: 0,
              ...(finalGuarded.flaggedPhrases.length > 0
                ? { epistemicFlags: finalGuarded.flaggedPhrases }
                : {}),
            });
          } else {
            const msg = getGracefulFallbackAnswer(cleanPrompt, firstName);
            emitLine({ type: "delta", text: msg });
            emitLine({
              type: "done",
              text: msg,
              showNextStepLine: false,
              creditDeducted: 0,
            });
          }
        } catch (unexpectedErr) {
          console.error("[omni/chat] unexpected stream orchestrator error", unexpectedErr);
          const cleanPartial = sanitizeModelText(emittedToClient).trim();
          const guardedPartial = guardEpistemicOutput(cleanPartial, { userPrompt: cleanPrompt });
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
            const msg = getGracefulFallbackAnswer(cleanPrompt, firstName);
            emitLine({ type: "delta", text: msg });
            emitLine({
              type: "done",
              text: msg,
              showNextStepLine: false,
              creditDeducted: 0,
            });
          }
        } finally {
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
    console.error("[omni/chat] top-level error", err);
    return errorNdjson(getGracefulFallbackAnswer("", ""), context.request);
  }
}
