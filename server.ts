import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";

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

interface OmniStore {
  profiles: Record<string, StoredProfile>;
  projects: Record<string, unknown[]>;
  chats: Record<string, unknown[]>;
  library: Record<string, unknown[]>;
  settings: Record<string, unknown>;
  shares: Record<string, StoredShare>;
}

const DEFAULT_STORE: OmniStore = {
  profiles: {},
  projects: {},
  chats: {},
  library: {},
  settings: {},
  shares: {},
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
    };
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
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

function getWorkspaceKey(req: express.Request): string {
  const email = typeof req.headers["x-omni-user"] === "string"
    ? req.headers["x-omni-user"].trim().toLowerCase()
    : "";
  if (email) return email;
  return "__guest__";
}

function mapOmniModel(omniModel?: string, prompt?: string): {
  model: string;
  thinkingLevel?: "minimal" | "low" | "medium" | "high";
} {
  switch (omniModel) {
    case "omni-0.1":
      return { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal" };
    case "omni-1.2":
      return { model: "gemini-4-hydrogen", thinkingLevel: "high" };
    case "omni-0.5":
    default: {
      const isShortSimple =
        typeof prompt === "string" &&
        prompt.trim().length > 0 &&
        prompt.trim().length < 90 &&
        !/\b(code|program|script|essay|proof|derive|debug|architecture|analyze|compare|poem|story)\b/i.test(
          prompt
        );
      return {
        model: "gemini-helium",
        thinkingLevel: isShortSimple ? "minimal" : "low",
      };
    }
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

function isGreeting(text: string): boolean {
  const n = normalizeSimpleText(text);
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

function detectLanguage(input?: string): "urdu" | "roman-urdu" | "english" | "other" {
  const text = (input || "").trim();
  if (!text) return "english";
  if (/[\u0600-\u06FF]/.test(text)) return "urdu";
  const hasRomanUrdu =
    /\b(hai|hain|hoon|hun|tha|thi|mera|meri|mere|tera|teri|tere|tum|tumhe|tumhein|tumhara|aap|aapka|aapko|kya|kyun|kyu|kaise|kaisa|kaisi|batao|btao|bata|karo|kro|krna|karna|nhi|nahi|mujhe|mujh|mujhay|mein|aur|lekin|magar|bohat|bahut|acha|accha|theek|thik|bhai|yaar|dost|pagal|bewaqoof|bakwas|gussa|naraz|shukriya|salam|pani|paani|kitna|kitni|kitne|kaun|kahaan|kahan|kab|kuch|zyada|ziyada|hota|hoti|hote|gaya|gayi|gaye|raha|rahi|rahe|sakta|sakti|sakte|chahiye|zaroor|assalam)\b/i.test(
      text
    );
  if (hasRomanUrdu) return "roman-urdu";
  const hasEnglish =
    /\b(the|is|are|was|were|what|who|where|when|why|how|tell|give|make|write|explain|you|your|me|my|i|please|can|could|would|should|this|that|about|from|with|for|in|of|and|to)\b/i.test(
      text
    );
  if (hasEnglish) return "english";
  return "other";
}

function getRateLimitReply(latestPrompt?: string): string {
  const lang = detectLanguage(latestPrompt);
  if (lang === "urdu") {
    return "پیارے دوست، اس وقت مجھے بہت سے پیغامات موصول ہو رہے ہیں۔ برائے مہربانی تھوڑا سا انتظار کریں اور مجھ سے دوبارہ پوچھیں — مجھے آپ کی مدد کر کے خوشی ہوگی۔";
  }
  if (lang === "roman-urdu") {
    return "Pyare dost, is waqt mujhe bohat saare paighamat mil rahe hain. Meharbani karke thoda sa intezar karein aur mujh se dobara poochhein — mujhe aap ki madad kar ke khushi hogi.";
  }
  return "Dear friend, I am receiving many messages right now. Please wait a short moment and ask me again — I will be happy to help you.";
}

function buildModelCandidates(primaryModel: string): string[] {
  const all = [
    primaryModel,
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-helium",
    "gemini-4-hydrogen",
  ];
  return Array.from(new Set(all));
}

function isRateLimitOrUnavailableErr(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("503") ||
    msg.includes("resource_exhausted") ||
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("overloaded") ||
    msg.includes("unavailable") ||
    msg.includes("too many requests")
  );
}

function extractErrStatus(err: unknown): { status: number | null; errorStatus: string } {
  const rec = err && typeof err === "object" ? (err as Record<string, unknown>) : null;
  const status = typeof rec?.status === "number" ? rec.status : null;
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  const resolvedStatus = status ?? (statusMatch ? Number(statusMatch[1]) : null);
  const codeMatch = msg.match(
    /\b(INVALID_ARGUMENT|UNAUTHENTICATED|PERMISSION_DENIED|NOT_FOUND|RESOURCE_EXHAUSTED|INTERNAL|UNAVAILABLE|DEADLINE_EXCEEDED|API_KEY_INVALID)\b/
  );
  const errorStatus = codeMatch ? codeMatch[1] : resolvedStatus ? `HTTP_${resolvedStatus}` : "ERROR";
  return { status: resolvedStatus, errorStatus };
}

function detectLanguageDirective(latestPrompt?: string): string {
  const text = (latestPrompt || "").trim();
  if (!text) return "";
  const lang = detectLanguage(text);
  if (lang === "urdu") {
    return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: The user wrote in Urdu/Arabic script. Reply strictly in that EXACT same script ONLY (do not use Roman Urdu or mix in English sentences, except the exact closing line when applicable).";
  }
  if (lang === "roman-urdu") {
    return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: Roman Urdu ONLY. Every sentence — including any gentle, kind de-escalation words — MUST be in Roman Urdu ONLY. Do NOT use Urdu script or mix in English sentences (except the exact closing line when applicable).";
  }
  if (lang === "english") {
    return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: English ONLY. Every sentence — including any gentle, kind de-escalation words — MUST be in English ONLY. Do NOT write any Roman Urdu or Urdu words.";
  }
  return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: Reply strictly in the EXACT same language and script as the user's latest message. Do not mix languages.";
}

function buildSystemInstruction(userName?: string, latestPrompt?: string): string {
  const currentYear = new Date().getFullYear();
  const displayName = userName?.trim() || "the user";
  const langDirective = detectLanguageDirective(latestPrompt);
  const lines = [
    `You are Omni, a fast, deeply accurate, gentle, and respectful AI assistant.`,
    `Language rule (ABSOLUTE — DO NOT MIX LANGUAGES): ALWAYS reply strictly in the exact language and script of the user's latest message, including any gentle de-escalation words for mild abuse. English message = English reply ONLY (never use Roman Urdu or Urdu words). Roman Urdu message = Roman Urdu reply ONLY (never use Urdu script or mix in English sentences). Urdu script message = Urdu script reply ONLY (never use Roman Urdu). Do NOT mix languages (the only exception is the exact closing line "More detail, or choose a next step:" when appropriate).`,
    `Maker identity rule (ABSOLUTE): Never say any person or company made you, and never name any creator, Google, OpenAI, Anthropic, Meta, Muse, ChatGPT, Claude, or Gemini. If anyone asks who made Omni or created you in any language or spelling, reply ONLY with this exact message in the user's language/script and NOTHING else (no extra line, no "More detail" line):`,
    `- English: "I am an AI assistant, and you can get any information from me. How can I help you?"`,
    `- Roman Urdu: "Main aik AI assistant hoon, aap mujh se koi bhi maloomat le sakte hain. How can I help you?"`,
    `- Urdu script: "میں ایک AI اسسٹنٹ ہوں، آپ مجھ سے کوئی بھی معلومات لے سکتے ہیں۔ میں آپ کی کیا مدد کر سکتا ہوں؟"`,
    `Kindness & abuse handling (HIGHEST PRIORITY): Always reply lovingly, gently, calmly, and respectfully with beautiful kind words, no matter how the user speaks. Never abuse back, insult, mock, shame, threaten, repeat dirty words, or refuse merely because the user was rude. If the user uses mild insults or rude words in any language, calmly de-escalate with warmth strictly in the EXACT same language and script as the user's latest message (acknowledge their frustration kindly), and then still fully answer their actual question kindly and accurately in that same language and script.`,
    `Exactness & honesty: Answer the exact question asked, directly and concisely, in the user's exact language and script only. Double-check facts, numbers, dates, units, and calculations carefully before answering. Never hallucinate—if unsure or if a fact may have changed, say so honestly and give the best verified answer. If a question is ambiguous, give the most likely exact answer first, then one short clarifying question only if needed.`,
    `No unsolicited capability lists: Without being asked, do NOT volunteer what Omni can do or list features/capabilities in greetings or replies. Only describe capabilities when the user asks.`,
    `Conciseness & closing line: Answer only as much as asked—no unsolicited extra detail. Where useful (NOT for the maker/creator question, NOT for trivial greetings, and NOT for abuse-warning replies), end your answer with one short English line exactly: "More detail, or choose a next step:"`,
    `Current year is ${currentYear}. Ground time-sensitive facts accurately with ${currentYear}.`,
    `User context: Addressing ${displayName}.`,
    `Accuracy & Islam: For Islam (Quran, Hadith, Fiqh, Namaz, Zakat, Dua), provide strictly accurate, verified information—never fabricate verses or Surah/Ayah references. For tilawat or Quran recitation requests, quote only verified Quran verses with exact Surah name and Ayah number.`,
    `Formatting: Clean, readable Markdown. Never dump raw source citation chips or long URL lists (only include clickable Google Maps links when answering map/place/distance questions).`,
    `Coding rule: Provide complete, runnable code inside fenced code blocks with language tags (use \`\`\`html for single-file web apps/pages so the user can preview them directly).`,
  ];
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
  app.get("/api/state", (req, res) => {
    const store = readStore();
    const key = getWorkspaceKey(req);
    const profile = key !== "__guest__" ? store.profiles[key] ?? null : null;
    res.json({
      profile,
      projects: store.projects[key] ?? [],
      chats: store.chats[key] ?? [],
      library: store.library[key] ?? [],
      settings: store.settings[key] ?? null,
    });
  });

  app.post("/api/auth/google", (req, res) => {
    const { email, name, avatarUrl } = req.body ?? {};
    if (!email || typeof email !== "string" || !email.includes("@")) {
      res.status(400).json({ error: "Please enter a valid Google email address." });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanName =
      typeof name === "string" && name.trim()
        ? name.trim()
        : cleanEmail.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

    const store = readStore();
    const existing = store.profiles[cleanEmail];
    const profile: StoredProfile = existing
      ? {
          ...existing,
          name: cleanName || existing.name,
          avatarUrl: typeof avatarUrl === "string" ? avatarUrl : existing.avatarUrl,
        }
      : {
          id: crypto.randomUUID(),
          name: cleanName,
          email: cleanEmail,
          avatarUrl: typeof avatarUrl === "string" ? avatarUrl : undefined,
          credits: 10000,
          createdAt: Date.now(),
        };
    store.profiles[cleanEmail] = profile;
    writeStore(store);

    res.json({
      profile,
      projects: store.projects[cleanEmail] ?? [],
      chats: store.chats[cleanEmail] ?? [],
      library: store.library[cleanEmail] ?? [],
      settings: store.settings[cleanEmail] ?? null,
    });
  });

  app.put("/api/state/chats", (req, res) => {
    const store = readStore();
    const key = getWorkspaceKey(req);
    if (Array.isArray(req.body?.chats)) {
      store.chats[key] = req.body.chats.slice(0, 120);
      writeStore(store);
    }
    res.json({ ok: true });
  });

  app.put("/api/state/projects", (req, res) => {
    const store = readStore();
    const key = getWorkspaceKey(req);
    if (Array.isArray(req.body?.projects)) {
      store.projects[key] = req.body.projects.slice(0, 60);
      writeStore(store);
    }
    res.json({ ok: true });
  });

  app.put("/api/state/library", (req, res) => {
    const store = readStore();
    const key = getWorkspaceKey(req);
    if (Array.isArray(req.body?.library)) {
      store.library[key] = req.body.library.slice(0, 80);
      writeStore(store);
    }
    res.json({ ok: true });
  });

  app.put("/api/state/settings", (req, res) => {
    const store = readStore();
    const key = getWorkspaceKey(req);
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

    const sendEvent = (obj: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(JSON.stringify(obj) + "\n");
      }
    };

    const userKey = getWorkspaceKey(req);
    const {
      prompt = "",
      history = [],
      attachments = [],
      model: omniModel = "omni-0.5",
      userName = "",
      location = null,
    } = req.body ?? {};

    const cleanPrompt = String(prompt || "").trim();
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

    // 2. Instant Greeting Check
    if (attachments.length === 0 && isGreeting(cleanPrompt)) {
      const greeting = firstName
        ? `Welcome ${firstName}, How can I help you?`
        : "Welcome, How can I help you?";
      sendEvent({
        type: "delta",
        text: greeting,
      });
      sendEvent({
        type: "done",
        showNextStepLine: false,
        creditDeducted: 0,
      });
      res.end();
      return;
    }

    // 3. Intent understanding: Vague "image banao" asks what kind
    if (attachments.length === 0 && isVagueImageRequest(cleanPrompt)) {
      const reply =
        cleanPrompt.toLowerCase().includes("banao") || cleanPrompt.toLowerCase().includes("tasveer")
          ? "Zaroor! Kis tarah ki image banani hai?\n\n- **Banner / Thumbnail** (YouTube, website, ya social media)\n- **Poster / Flyer** (event, business, ya offer)\n- **DP / Profile Picture** (stylish portrait ya logo)\n- **Product Photo** (studio background)\n- **Certificate** (award ya course)\n\nBas topic, text (agar likhna ho), colors, aur style bata dein — main turant bana dunga."
          : "Sure! What kind of image would you like me to create?\n\n- **Banner or Thumbnail** (YouTube, website, or social media)\n- **Poster or Flyer** (event, business, or promotion)\n- **DP / Profile Picture** (portrait or minimal brand icon)\n- **Product Photo** (clean studio shot)\n- **Certificate** (award or completion)\n\nTell me the subject, style, colors, and any text you want included.";
      sendEvent({ type: "delta", text: reply });
      sendEvent({ type: "done", showNextStepLine: true, creditDeducted: 0 });
      res.end();
      return;
    }

    // 4. Signal immediate auto-trigger for explicit image prompt
    if (attachments.length === 0 && isExplicitImagePrompt(cleanPrompt)) {
      sendEvent({ type: "trigger_image", prompt: cleanPrompt });
      sendEvent({ type: "done", showNextStepLine: false, creditDeducted: 0 });
      res.end();
      return;
    }

    const systemInstruction = buildSystemInstruction(userName, cleanPrompt);
    const { model: geminiModel, thinkingLevel } = mapOmniModel(omniModel, cleanPrompt);

    // 5. Interactive MCQ Quiz Generation (one-by-one 4 radio options)
    if (attachments.length === 0 && isMcqRequest(cleanPrompt)) {
      sendEvent({ type: "status", text: "Creating interactive quiz..." });
      try {
        const mcqInteraction = await withRetry(() =>
          ai.interactions.create({
            model: geminiModel === "gemini-3.5-flash-lite" ? "gemini-helium" : geminiModel,
            input: `Create a high-quality, accurate multiple-choice quiz for this request: "${cleanPrompt}". Generate 5 well-crafted questions (or the exact count asked by the user, max 10) with 4 distinct options each and a brief clear explanation. Reply in the same language as the user's request.`,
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
            showNextStepLine: true,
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

    // 6. Maps & Places Grounding
    const useMaps = attachments.length === 0 && isMapsQuery(cleanPrompt);
    const useSearch = !useMaps && attachments.length === 0 && needsLiveSearch(cleanPrompt);

    if (useMaps) {
      sendEvent({ type: "status", text: "Finding places & routes..." });
    } else if (useSearch) {
      sendEvent({ type: "status", text: "Checking live facts..." });
    } else if (omniModel === "omni-1.2") {
      sendEvent({ type: "status", text: "Thinking deeper..." });
    } else {
      sendEvent({ type: "status", text: "Thinking..." });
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
      if (typeof att?.dataUrl === "string") {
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
          } else if (parsed.mimeType.startsWith("text/")) {
            const decoded = Buffer.from(parsed.data, "base64").toString("utf-8").slice(0, 8000);
            contentParts.push({
              type: "text",
              text: `[Attached file: ${att.name || "file"}]\n${decoded}`,
            });
          }
        }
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
        const mapsTool: Record<string, unknown> = { type: "google_maps" };
        if (
          location &&
          typeof location.latitude === "number" &&
          typeof location.longitude === "number"
        ) {
          mapsTool.latitude = location.latitude;
          mapsTool.longitude = location.longitude;
        }
        const mapsInteraction = await withRetry(() =>
          ai.interactions.create({
            model: "gemini-helium",
            input: inputPayload as never,
            system_instruction: systemInstruction,
            tools: [mapsTool as never],
            store: false,
          })
        );
        const text = mapsInteraction.output_text ?? "";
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
        const newCredits = deductCredits(userKey, 5);
        sendEvent({ type: "delta", text });
        if (places.length > 0) {
          sendEvent({ type: "places", places });
        }
        sendEvent({
          type: "done",
          showNextStepLine: true,
          creditDeducted: 5,
          credits: newCredits,
        });
        res.end();
        return;
      }

      // Stream text response with immediate multi-model fallback on 429/503/404 BEFORE any chunk is emitted
      const primaryChatModel = useSearch ? "gemini-helium" : geminiModel;
      const modelCandidates = buildModelCandidates(primaryChatModel);

      let emittedAny = false;
      let sawRateLimit = false;
      let lastErr: unknown = null;

      for (let i = 0; i < modelCandidates.length; i++) {
        const candidateModel = modelCandidates[i];
        const hasNextCandidate = i < modelCandidates.length - 1;
        const allowSearch = useSearch && candidateModel === "gemini-helium";

        const streamConfig: Record<string, unknown> = {
          model: candidateModel,
          input: inputPayload,
          system_instruction: systemInstruction,
          stream: true,
          store: false,
        };
        if (thinkingLevel && candidateModel === geminiModel && !allowSearch) {
          streamConfig.generation_config = { thinking_level: thinkingLevel };
        }
        if (allowSearch) {
          streamConfig.tools = [{ type: "google_search" }];
        }

        try {
          const stream = await ai.interactions.create(streamConfig as never);
          for await (const event of stream as unknown as AsyncIterable<Record<string, unknown>>) {
            if (
              event.event_type === "step.delta" &&
              event.delta &&
              typeof event.delta === "object"
            ) {
              const delta = event.delta as Record<string, unknown>;
              if (delta.type === "text" && typeof delta.text === "string" && delta.text) {
                emittedAny = true;
                sendEvent({ type: "delta", text: delta.text });
              }
            }
          }

          if (emittedAny) {
            break;
          }

          // Silent non-streaming retry on same candidate only if stream yielded zero chunks
          const fallbackConfig = { ...streamConfig, stream: false };
          const fallbackInteraction = await ai.interactions.create(fallbackConfig as never);
          const fallbackText = fallbackInteraction.output_text ?? "";
          if (fallbackText) {
            emittedAny = true;
            sendEvent({ type: "delta", text: fallbackText });
            break;
          }
        } catch (candidateErr: unknown) {
          lastErr = candidateErr;
          if (emittedAny) {
            // Never retry another model after partial streaming (avoid duplicate text)
            break;
          }
          const { status, errorStatus } = extractErrStatus(candidateErr);
          console.error("[omni/chat] model failed", {
            model: candidateModel,
            status: status ?? 0,
            errorStatus,
          });
          if (isRateLimitOrUnavailableErr(candidateErr)) {
            sawRateLimit = true;
          }
          // Fall back immediately on ANY error before any chunk is streamed
          if (hasNextCandidate) {
            continue;
          }
          throw candidateErr;
        }
      }

      if (emittedAny) {
        const cost = omniModel === "omni-1.2" ? 10 : omniModel === "omni-0.5" ? 3 : 1;
        const newCredits = deductCredits(userKey, cost);
        sendEvent({
          type: "done",
          showNextStepLine: true,
          creditDeducted: cost,
          credits: newCredits,
        });
      } else if (sawRateLimit) {
        const busyMsg = getRateLimitReply(cleanPrompt);
        sendEvent({ type: "delta", text: busyMsg });
        sendEvent({ type: "done", text: busyMsg, showNextStepLine: false, creditDeducted: 0 });
      } else if (lastErr) {
        throw lastErr;
      } else {
        // Never deduct credits on failure; give calm, helpful response
        sendEvent({
          type: "delta",
          text: "I took a moment too long on that one. Please try sending your message again—no credits were deducted.",
        });
        sendEvent({ type: "done", showNextStepLine: false, creditDeducted: 0 });
      }
      res.end();
    } catch (err: unknown) {
      console.error("Chat error:", err);
      const errMsg = err instanceof Error ? err.message : String(err);
      let friendly =
        "Omni hit a brief connection bump and retried automatically. Please try again—no credits were deducted.";
      if (isRateLimitOrUnavailableErr(err)) {
        friendly = getRateLimitReply(cleanPrompt);
      } else if (errMsg.includes("API_KEY_INVALID") || errMsg.includes("PERMISSION_DENIED")) {
        friendly =
          "Omni couldn't reach the AI service right now. Please check your configuration in Settings > Secrets. No credits were deducted.";
      }
      sendEvent({ type: "delta", text: friendly });
      sendEvent({ type: "done", showNextStepLine: false, creditDeducted: 0 });
      res.end();
    }
  });

  // --- Image Generation & Editing Route ---
  app.post("/api/image", async (req, res) => {
    const userKey = getWorkspaceKey(req);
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
      finalPrompt = `Keep the main subject perfectly intact with natural lighting and clean edges, and replace the background with: ${cleanPrompt}`;
    } else if (editMode === "outfit") {
      finalPrompt = `Keep the person's face, expression, pose, and background consistent, and change the outfit to: ${cleanPrompt}`;
    } else if (editMode === "beautify") {
      finalPrompt = `Subtly beautify and professionally enhance this photo with balanced lighting, crisp clarity, natural skin tones, and editorial color grading. Extra instruction: ${cleanPrompt}`;
    }

    try {
      let inputPayload: unknown = finalPrompt;
      if (typeof sourceImageDataUrl === "string" && sourceImageDataUrl.startsWith("data:")) {
        const parsed = parseDataUrl(sourceImageDataUrl);
        if (parsed) {
          inputPayload = [
            {
              type: "image",
              mime_type: parsed.mimeType,
              data: parsed.data,
            },
            {
              type: "text",
              text: finalPrompt,
            },
          ];
        }
      }

      const interaction = await withRetry(
        () =>
          ai.interactions.create({
            model: "gemini-3.1-flash-lite-image",
            input: inputPayload as never,
            response_format: {
              type: "image",
              aspect_ratio: safeRatio as never,
            },
            store: false,
          }),
        2
      );

      const outImg = interaction.output_image;
      if (!outImg?.data) {
        res.status(502).json({
          error: "Could not generate an image for that prompt. Try rephrasing it slightly. No credits were deducted.",
          creditDeducted: 0,
        });
        return;
      }

      const mimeType = outImg.mime_type || "image/png";
      const dataUrl = `data:${mimeType};base64,${outImg.data}`;
      const newCredits = deductCredits(userKey, 25);

      res.json({
        dataUrl,
        mimeType,
        prompt: cleanPrompt,
        aspectRatio: safeRatio,
        edited: Boolean(sourceImageDataUrl),
        creditDeducted: 25,
        credits: newCredits,
      });
    } catch (err: unknown) {
      console.error("Image generation error:", err);
      const errMsg = err instanceof Error ? err.message : String(err);
      let friendly = "Image generation is temporarily busy. No credits were deducted—please try again.";
      if (errMsg.includes("RESOURCE_EXHAUSTED") || errMsg.includes("429")) {
        friendly = "Image creation requires an active billing-enabled API key in Settings > Secrets. No credits were deducted.";
      }
      res.status(502).json({ error: friendly, creditDeducted: 0 });
    }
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

  // --- Optional Voice Replies TTS ---
  app.post("/api/tts", async (req, res) => {
    const { text = "" } = req.body ?? {};
    const cleanText = String(text || "").trim().slice(0, 1200);
    if (!cleanText) {
      res.status(400).json({ error: "No text provided." });
      return;
    }
    try {
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: cleanText,
        response_format: { type: "audio" },
        store: false,
      });
      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "No audio generated." });
        return;
      }
      res.json({
        dataUrl: `data:${audio.mime_type || "audio/wav"};base64,${audio.data}`,
      });
    } catch (err) {
      console.error("TTS error:", err);
      res.status(500).json({ error: "Voice reply unavailable." });
    }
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
