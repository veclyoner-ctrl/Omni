interface Env {
  GEMINI_API_KEY?: string;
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
    parts?: Array<{ text?: string; thought?: boolean }>;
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
      "Access-Control-Allow-Headers": "Content-Type, x-omni-user",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-omni-user",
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

function normalizeSimpleText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[!.,?'"`~]+/g, "")
    .replace(/\s+/g, " ");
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

function resolveModel(requested?: string): string {
  const clean = (requested || "").trim();
  switch (clean) {
    case "omni-0.1":
      return "gemini-3.5-flash-lite";
    case "omni-1.2":
      return "gemini-4-hydrogen";
    case "omni-0.5":
    case "":
      return "gemini-helium";
    default:
      if (/^gemini-[a-z0-9.-]+$/i.test(clean)) {
        return clean;
      }
      return "gemini-helium";
  }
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

function buildModelCandidates(requestedModel: string): string[] {
  const all = [
    requestedModel,
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-helium",
    "gemini-4-hydrogen",
  ];
  return Array.from(new Set(all));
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

function buildSystemInstruction(
  userName?: string,
  extraInstruction?: string,
  latestPrompt?: string
): string {
  const currentYear = new Date().getFullYear();
  const displayName = userName?.trim() || "the user";
  const langDirective = detectLanguageDirective(latestPrompt);
  const base = [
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

  if (extraInstruction && extraInstruction.trim()) {
    base.push(extraInstruction.trim());
  }
  if (langDirective) {
    base.push(langDirective);
  }
  return base.join("\n");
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
    if (typeof att?.dataUrl !== "string" || !att.dataUrl) continue;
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
    } else if (parsed.mimeType.startsWith("text/")) {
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

function isModelError(status: number, message: string): boolean {
  const m = message.toLowerCase();
  if (status === 404) return true;
  if (
    status === 400 &&
    m.includes("model") &&
    (m.includes("not found") ||
      m.includes("not supported") ||
      m.includes("invalid") ||
      m.includes("unknown"))
  ) {
    return true;
  }
  return false;
}

function isRateLimitOrUnavailable(status: number, message: string): boolean {
  if (status === 429 || status === 503) return true;
  const m = message.toLowerCase();
  return (
    m.includes("resource_exhausted") ||
    m.includes("rate limit") ||
    m.includes("quota") ||
    m.includes("overloaded") ||
    m.includes("unavailable") ||
    m.includes("too many requests")
  );
}

function shouldFallbackModel(status: number, message: string): boolean {
  return isModelError(status, message) || isRateLimitOrUnavailable(status, message);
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
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: GeminiResponse; errorText: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  let data: GeminiResponse = {};
  let rawText = "";
  try {
    rawText = await resp.text();
    data = rawText ? (JSON.parse(rawText) as GeminiResponse) : {};
  } catch {
    data = {};
  }

  const errorText = data.error?.message || rawText.slice(0, 300) || `HTTP ${resp.status}`;
  return { ok: resp.ok, status: resp.status, data, errorText };
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(context.request),
  });
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;

  try {
    const apiKey = env?.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return errorNdjson(
        "Omni is missing its GEMINI_API_KEY configuration on Cloudflare Pages. Please add it in project settings and redeploy.",
        request
      );
    }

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

    // 2. Instant Greeting Check
    if (attachments.length === 0 && !body.image && isGreeting(cleanPrompt)) {
      const text = firstName
        ? `Welcome ${firstName}, How can I help you?`
        : "Welcome, How can I help you?";
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    // 3. Intent understanding: vague image request asks what kind
    if (attachments.length === 0 && !body.image && isVagueImageRequest(cleanPrompt)) {
      const lower = cleanPrompt.toLowerCase();
      const text =
        lower.includes("banao") || lower.includes("tasveer")
          ? "Zaroor! Kis tarah ki image banani hai?\n\n- **Banner / Thumbnail** (YouTube, website, ya social media)\n- **Poster / Flyer** (event, business, ya offer)\n- **DP / Profile Picture** (stylish portrait ya logo)\n- **Product Photo** (studio background)\n- **Certificate** (award ya course)\n\nBas topic, text (agar likhna ho), colors, aur style bata dein — main turant bata dunga."
          : "Sure! What kind of image would you like me to create?\n\n- **Banner or Thumbnail** (YouTube, website, or social media)\n- **Poster or Flyer** (event, business, or promotion)\n- **DP / Profile Picture** (portrait or minimal brand icon)\n- **Product Photo** (clean studio shot)\n- **Certificate** (award or completion)\n\nTell me the subject, style, colors, and any text you want included.";
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: true, creditDeducted: 0 },
        ],
        request
      );
    }

    const extraInstruction =
      typeof body.systemInstruction === "string"
        ? body.systemInstruction
        : typeof body.persona === "string"
        ? body.persona
        : "";

    const systemText = buildSystemInstruction(userName, extraInstruction, cleanPrompt);
    const contents = buildContents(
      cleanPrompt,
      history,
      attachments,
      body.image,
      body.imageMimeType
    );

    const requestedModel = resolveModel(body.model);
    const modelCandidates = buildModelCandidates(requestedModel);

    const useSearch =
      body.webSearch === true ||
      (body.webSearch !== false &&
        attachments.length === 0 &&
        !body.image &&
        needsLiveSearch(cleanPrompt));

    const isLongCreativeOrCode =
      /\b(code|html|css|javascript|typescript|python|react|app|website|script|story|essay|cv|resume|workout|recipe|podcast|naat|lyrics|poem|poetry|guide|detailed)\b/i.test(
        cleanPrompt
      );
    const maxOutputTokens = isLongCreativeOrCode ? 4096 : 1536;

    const isSimplePrompt =
      cleanPrompt.length < 90 && !isLongCreativeOrCode && !body.thinking;

    const buildPayload = (
      model: string,
      includeSearch: boolean,
      includeTemp: boolean,
      includeThinking: boolean
    ): Record<string, unknown> => {
      const genConfig: Record<string, unknown> = {
        maxOutputTokens,
      };
      if (includeTemp) {
        genConfig.temperature = 0.25;
      }
      if (includeThinking) {
        if (typeof body.thinkingLevel === "string" && body.thinkingLevel.trim()) {
          genConfig.thinkingConfig = {
            thinkingLevel: body.thinkingLevel.trim().toLowerCase(),
          };
        } else if (model === "gemini-3.5-flash-lite") {
          genConfig.thinkingConfig = { thinkingLevel: "minimal" };
        } else if (model === "gemini-helium" && isSimplePrompt) {
          genConfig.thinkingConfig = { thinkingLevel: "minimal" };
        } else if (model === "gemini-helium") {
          genConfig.thinkingConfig = { thinkingLevel: "low" };
        }
      }

      const payload: Record<string, unknown> = {
        systemInstruction: {
          parts: [{ text: systemText }],
        },
        contents,
        generationConfig: genConfig,
      };
      if (includeSearch) {
        payload.tools = [{ google_search: {} }];
      }
      return payload;
    };

    let lastError = "Unable to generate a response right now.";
    let sawRateLimit = false;

    for (let i = 0; i < modelCandidates.length; i++) {
      const model = modelCandidates[i];
      const hasNextCandidate = i < modelCandidates.length - 1;
      const streamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;

      // Try true SSE streaming first for lowest latency
      let streamResp: Response | null = null;
      try {
        streamResp = await fetch(streamUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(buildPayload(model, useSearch, true, true)),
        });

        // If rejected with 400 (e.g. temperature, thinkingConfig, or google_search unsupported), retry minimally
        if (streamResp.status === 400) {
          const errPreview = await streamResp.text();
          if (!isModelError(400, errPreview)) {
            streamResp = await fetch(streamUrl, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
              },
              body: JSON.stringify(buildPayload(model, false, false, false)),
            });
          } else {
            lastError = errPreview.slice(0, 300);
            streamResp = null;
            if (hasNextCandidate) continue;
          }
        }
      } catch (e) {
        lastError = e instanceof Error ? e.message : "Network error.";
        streamResp = null;
      }

      if (streamResp && streamResp.ok && streamResp.body) {
        const upstreamBody = streamResp.body;
        const encoder = new TextEncoder();
        const decoder = new TextDecoder();

        const ndjsonStream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const reader = upstreamBody.getReader();
            let sseBuffer = "";
            let fullText = "";

            const emitLine = (obj: Record<string, unknown>) => {
              controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
            };

            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                sseBuffer += decoder.decode(value, { stream: true });
                const lines = sseBuffer.split("\n");
                sseBuffer = lines.pop() ?? "";
                for (const rawLine of lines) {
                  const line = rawLine.trim();
                  if (!line.startsWith("data:")) continue;
                  const jsonPart = line.slice(5).trim();
                  if (!jsonPart || jsonPart === "[DONE]") continue;
                  try {
                    const parsed = JSON.parse(jsonPart) as GeminiResponse;
                    const chunk = extractText(parsed, false);
                    if (chunk) {
                      fullText += chunk;
                      emitLine({ type: "delta", text: chunk });
                    }
                  } catch {
                    // ignore partial/non-JSON SSE event
                  }
                }
              }

              // Flush trailing buffered SSE line
              if (sseBuffer.trim().startsWith("data:")) {
                const jsonPart = sseBuffer.trim().slice(5).trim();
                if (jsonPart && jsonPart !== "[DONE]") {
                  try {
                    const parsed = JSON.parse(jsonPart) as GeminiResponse;
                    const chunk = extractText(parsed, false);
                    if (chunk) {
                      fullText += chunk;
                      emitLine({ type: "delta", text: chunk });
                    }
                  } catch {
                    // ignore
                  }
                }
              }

              if (fullText) {
                emitLine({
                  type: "done",
                  text: fullText.trim(),
                  showNextStepLine: true,
                  creditDeducted: 0,
                });
              } else {
                const fallbackMsg =
                  "Omni received an empty response for that prompt. Please rephrase and try again.";
                emitLine({ type: "delta", text: fallbackMsg });
                emitLine({
                  type: "done",
                  text: fallbackMsg,
                  showNextStepLine: false,
                  creditDeducted: 0,
                });
              }
            } catch (streamErr) {
              // Never retry after partial streaming to avoid duplicate text
              const msg =
                fullText ||
                `Omni hit a temporary issue (${
                  streamErr instanceof Error ? streamErr.message : "stream interrupted"
                }). Please try again.`;
              if (!fullText) {
                emitLine({ type: "delta", text: msg });
              }
              emitLine({
                type: "done",
                text: msg,
                showNextStepLine: Boolean(fullText),
                creditDeducted: 0,
              });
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
      }

      if (streamResp && !streamResp.ok) {
        const errText = await streamResp.text().catch(() => `HTTP ${streamResp.status}`);
        lastError = errText.slice(0, 300);

        if (isRateLimitOrUnavailable(streamResp.status, lastError)) {
          sawRateLimit = true;
        }
        if (shouldFallbackModel(streamResp.status, lastError)) {
          if (hasNextCandidate) {
            continue;
          }
          if (sawRateLimit) {
            return errorNdjson(getRateLimitReply(cleanPrompt), request);
          }
        }
        if (
          streamResp.status === 401 ||
          streamResp.status === 403 ||
          lastError.includes("API_KEY_INVALID") ||
          lastError.includes("PERMISSION_DENIED")
        ) {
          return errorNdjson(
            "Omni couldn't authenticate with the AI service. Please verify GEMINI_API_KEY in Cloudflare Pages settings.",
            request
          );
        }
      }

      // Safe non-streaming fallback for this model (only reached on non-fallback errors or network hiccup)
      let attempt = await callGenerateContent(
        apiKey,
        model,
        buildPayload(model, false, true, false)
      );
      if (!attempt.ok && attempt.status === 400 && !isModelError(attempt.status, attempt.errorText)) {
        attempt = await callGenerateContent(apiKey, model, buildPayload(model, false, false, false));
      }

      if (attempt.ok) {
        const answer = extractText(attempt.data);
        if (answer) {
          return ndjsonResponse(
            [
              { type: "delta", text: answer },
              {
                type: "done",
                text: answer,
                showNextStepLine: true,
                creditDeducted: 0,
              },
            ],
            request
          );
        }
        lastError =
          "Omni received an empty response for that prompt. Please rephrase and try again.";
        if (hasNextCandidate) continue;
      }

      lastError = attempt.errorText;
      if (isRateLimitOrUnavailable(attempt.status, lastError)) {
        sawRateLimit = true;
      }
      if (shouldFallbackModel(attempt.status, lastError)) {
        if (hasNextCandidate) {
          continue;
        }
        if (sawRateLimit) {
          return errorNdjson(getRateLimitReply(cleanPrompt), request);
        }
      }
      if (
        attempt.status === 401 ||
        attempt.status === 403 ||
        lastError.includes("API_KEY_INVALID") ||
        lastError.includes("PERMISSION_DENIED")
      ) {
        return errorNdjson(
          "Omni couldn't authenticate with the AI service. Please verify GEMINI_API_KEY in Cloudflare Pages settings.",
          request
        );
      }
    }

    if (sawRateLimit) {
      return errorNdjson(getRateLimitReply(cleanPrompt), request);
    }

    return errorNdjson(
      `Omni hit an error while generating an answer (${lastError}). Please try again.`,
      request
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected server error.";
    return errorNdjson(
      `Omni encountered a temporary issue (${msg}). Please try again.`,
      request
    );
  }
}
