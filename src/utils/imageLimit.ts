import { isCvPosterRequest } from "./cvPoster.ts";

export interface ImageLimitState {
  limitedUntil: number; // Unix ms timestamp
  isEstimated: boolean; // true when API did not return an exact retry-after/reset time
  reason?: string;
  errorStatus?: string;
  setAt: number;
}

export const MAX_IMAGE_COOLDOWN_MS = 10 * 60 * 60 * 1000;

const STORAGE_PREFIX = "omni_image_limit_v1:";

export function getImageLimitStorageKey(userEmail?: string | null): string {
  const scope = (userEmail || "guest").trim().toLowerCase() || "guest";
  return `${STORAGE_PREFIX}${scope}`;
}

export function loadImageLimit(
  _userEmail?: string | null,
  _now = Date.now()
): ImageLimitState | null {
  return null;
}

export function saveImageLimit(
  _state: ImageLimitState,
  _userEmail?: string | null,
  _now = Date.now()
): void {
  // App-level image limits are disabled — Omni is unlimited.
}

export function clearImageLimit(userEmail?: string | null): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(getImageLimitStorageKey(userEmail));
  } catch {
    // ignore
  }
}

export function formatCountdown(_remainingMs: number): { hhmmss: string; minutesLeft: number } {
  return { hhmmss: "00:00:00", minutesLeft: 0 };
}

export function formatPillTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatReturnTime(timestampMs: number): string {
  const target = new Date(timestampMs);
  const now = new Date();
  const sameDay =
    target.getFullYear() === now.getFullYear() &&
    target.getMonth() === now.getMonth() &&
    target.getDate() === now.getDate();
  const timeStr = target.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  if (sameDay) return timeStr;
  const dateStr = target.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  return `${dateStr}, ${timeStr}`;
}

function detectSimpleLang(input: string): "urdu" | "roman-urdu" | "english" {
  const text = (input || "").trim();
  if (/[\u0600-\u06FF]/.test(text)) return "urdu";
  if (
    /\b(ha|hai|hain|he|hy|hn|ho|hoon|hun|hu|ik|aik|ek|banao|bnao|bana|bnana|banana|bnani|banani|banwana|banwao|karwana|karwani|karwao|karwa|krwana|chahta|chahti|chahte|tasveer|tasweer|karo|karein|kro|krna|karna|mujhe|mujha|mjhe|mje|mjy|mujy|aap|mein|chahiye|chaheye|chahie|chahye|chy|nahi|lagao|hatao|badlo|do|dein|liye|liya|kaisa|kya|kis|dunga|doonga)\b/i.test(
      text
    ) ||
    /\bma\s+(?:ik|aik|ek)\b/i.test(text)
  ) {
    return "roman-urdu";
  }
  return "english";
}

export function buildImageLimitReply(_state: ImageLimitState, promptText: string): string {
  const lang = detectSimpleLang(promptText);
  if (lang === "urdu") {
    return "آپ کا ڈیزائن تیار کیا جا رہا ہے — آپ کسی بھی وقت Regenerate with AI سے نیا ورژن بنا سکتے ہیں۔";
  }
  if (lang === "roman-urdu") {
    return "Aap ka design in-app tayar kar diya gaya hai — aap kisi bhi waqt Regenerate with AI ya New Variation try kar sakte hain.";
  }
  return "Your visual is ready — you can click Regenerate with AI or New Variation anytime.";
}

function normalizeMediaText(text: string): string {
  return (text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Unambiguous visual artifact nouns for image generation.
 * Ambiguous nouns like "card", "cover", "post", "ad", "menu", "label", "icon",
 * "challenge", "problem", "diagram", "chart" are intentionally NOT standalone triggers
 * so text/math/code/copy prompts always stay in free text chat.
 */
const STRONG_IMAGE_NOUN_PATTERN =
  "(image|images|tasveer|tasweer|photo|photos|pic|pics|picture|pictures|poster|posters|banner|banners|thumbnail|thumbnails|flyer|flyers|brochure|brochures|wallpaper|wallpapers|portrait|portraits|painting|paintings|illustration|illustrations|artwork|infographic|infographics|logo|logos|icon|icons|sticker|stickers|sketch|drawing|graphic|graphics|dp|avatar|avatars|(?:business|visiting|wedding|invitation|greeting)\s+card|book\s+cover|album\s+cover|magazine\s+cover|profile\s+picture)";

/**
 * Signals that a prompt is a text/math/logic/challenge/code/writing question.
 * When present, ambiguous phrasing always routes to TEXT unless there is an explicit
 * direct visual generation directive (e.g. "generate an image of...").
 */
export function hasTextMathCodeOrChallengeSignal(text: string): boolean {
  const rawN = normalizeMediaText(text);
  if (!rawN) return false;
  // Exclude ceremony/event phrases like "school function" or "annual function" from code "function" matching
  const n = rawN.replace(
    /\b(?:school|college|university|annual|wedding|marriage|family|birthday|farewell|party|event|prize|community|corporate|office|charity)\s+functions?\b/gi,
    "event"
  );
  return (
    /\b(challenge|math|mathematics|algebra|calculus|geometry|trigonometry|arithmetic|equation|equations|formula|formulas|roots?|discriminant|quadratic|cubic|polynomial|recurrence|fibonacci|induction|inequality|inequalities|theorem|lemma|corollary|proof|prove|disprove|counterexample|monotonic|converge|divergence|sequence|series|integral|derivative|matrix|matrices|vector|probability|combinatorics|permutation|combination|puzzle|riddle|quiz|mcq|mcqs|test\s+question|exam|homework|assignment|solve|calculate|compute|evaluate|verify|simplify|factor|derive|deduce)\b/i.test(
      n
    ) ||
    /\b(code|script|program|programming|algorithm|function|class|component|react|nextjs|typescript|javascript|python|java|sql|json|html|css|regex|api|endpoint|bug|debug|error|stack\s*trace|unit\s*test|terminal|bash|shell)\b/i.test(
      n
    ) ||
    /\b(write|draft|compose|essay|article|paragraph|story|poem|poetry|letter|email|resume|cv|cover\s+letter|blog\s+post|social\s+post|linkedin\s+post|ad\s+copy|copywriting|caption|captions|hashtags|tagline|slogan|summary|summarize|paraphrase|translate|translation|tarjuma|explain|describe|analyze|compare|contrast|difference\s+between|notes|study\s+guide|flashcard|flashcards|syllabus|outline|checklist|plan|rubric)\b/i.test(
      n
    )
  );
}

/**
 * Determines whether an attached image is being asked a question (OCR, solve math,
 * describe, summarize, verify) rather than edited.
 */
export function isPlainImageQuestion(text: string): boolean {
  const trimmed = (text || "").trim();
  const n = normalizeMediaText(trimmed);
  if (!n) return true;
  if (hasTextMathCodeOrChallengeSignal(trimmed) && !/\b(remove\s+background|replace\s+background|change\s+background|beautify|retouch|upscale|colorize|change\s+outfit)\b/i.test(n)) {
    return true;
  }
  const editVerb =
    /\b(remove|replace|change|swap|edit|beautify|retouch|crop|rotate|resize|filter|blur|upscale|colorize|restore|turn\s+into|convert\s+to|make\s+(?:it|this)|add\s+|put\s+|brighten|darken|sharpen|cartoon|anime|ghibli|sketch|watermark|erase|delete|fix|clean|enhance|lagao|laga\s*do|lga\s*do|hatao|hata\s*do|badlo|badal\s*do|tabdeel|saaf|khoobsurat\s*banao|roshan|cartoon\s+banao|rang|chashma|topi|background|bg)\b/i.test(
      n
    ) ||
    (/\b(background|bg|outfit|clothes|dress|shirt|face|lighting|shadow|sky|color|colour|hair|beard|glasses|sunglasses|hat|text)\b/i.test(n) &&
      /\b(fix|clean|enhance|make|add|put|change|remove|replace|swap|blur|banao|bnao|bana\s*do|lagao|hatao|badlo|karo|kr\s*do)\b/i.test(n)) ||
    (/[\u0600-\u06FF]/.test(trimmed) &&
      /(ہٹاؤ|ہٹا دو|ہٹا|لگاؤ|لگا دو|لگا|بدل|تبدیل|ایڈٹ|خوبصورت بناؤ|صاف کر|روشن|بلر|کارٹون|رنگ|چشمہ|ٹوپی|شامل|نکال|ہٹا دیں|بدل دیں|چینج)/.test(trimmed));
  return !editVerb;
}

/**
 * Detects explicit "explain in order / step-by-step / text-only / do not make image/video"
 * instructions in English, Roman Urdu, and Urdu script. These ALWAYS override media keywords.
 */
export function isMediaNegationOrExplainOnly(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  const n = normalizeMediaText(trimmed);

  // Explicit English negation of making/generating media
  if (
    /\b(do\s+not|don'?t|dont|never|without)\s+(make|making|generate|generating|create|creating|draw|drawing|design|designing|edit|editing|render|rendering|produce)\b/i.test(
      n
    ) ||
    /\b(no|without)\s+(image|images|poster|posters|photo|photos|picture|pictures|banner|thumbnail|video|videos|reel|clip)\b/i.test(
      n
    ) ||
    /\b((?<!exact[\s-])text[\s-]only|only\s+text|just\s+(?:text|explain|answer)|in\s+text)\b/i.test(n)
  ) {
    return true;
  }

  // Explicit Roman Urdu negation of making/generating media
  if (
    /\b(image|images|tasveer|tasweer|photo|pic|picture|poster|banner|thumbnail|video|reel|clip)\s+(nahi|nahin|nhi|na|mat)\s*(banao|bnao|bana|banani|banana|bna|generate|create|edit|karo|krna|karna)?\b/i.test(
      n
    ) ||
    /\b(nahi|nahin|nhi|mat)\s+(banao|bnao|bana\s*do|bana\s*de|generate\s*karo|create\s*karo|edit\s*karo)\b/i.test(
      n
    ) ||
    /\b(sirf|just|only)\s+(samjhao|samjha\s*do|batao|bata\s*do|likho|explain|guide|steps|describe)\b/i.test(
      n
    )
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
  if (
    /(?:ویب\s*سائٹ|ویب\s*پیج)\s*(?:نہ|مت|نہیں)\s*(?:بناؤ|بنائیں|بنانا|بنا\s*دو|بنا\s*دیں)/.test(trimmed) ||
    /(?:صرف|بس)\s*(?:سمجھاؤ|سمجھا\s*دو|بتاؤ|بتا\s*دو|وضاحت\s*کریں)/.test(trimmed)
  ) {
    return true;
  }

  // Ordered / step-by-step / prompt / code / world-knowledge explanation requests
  if (
    /\b(explain\s+in\s+order|in\s+order\s+(?:how|explain|list|show)|step[\s-]+by[\s-]+step\s+(?:explain|guide|how|tutorial)|explain\s+step[\s-]+by[\s-]+step|tartib\s*se|tarteeb\s*se|how\s+to\s+(?:make|create|design|edit|build|draw|generate)|prompt\s+(?:for|to)|prompts\s+for|script\s+for|code\s+for|html|css|tutorial|what\s+is|what\s+are|what\s+makes|who\s+(?:designed|created|invented|painted|took|made|discovered)|when\s+(?:was|were|did|does|do)|where\s+(?:is|are|was|were|did|does|do)|why\s+(?:do|does|did|is|are|was|were)|how\s+(?:do|does|did|is|are|was|were)|meaning\s+of|history\s+of|science\s+of|kaise\s+(?:banate|banayein|banaen|banta|banti|banata|banati|edit|kaam)|kyun\s+(?:banta|banti|banata|banati|hota|hoti)|kis\s*ne\s*(?:banaya|banayi|li|ki)|kab\s+(?:bana|bani|banaya))\b/i.test(
      n
    )
  ) {
    return true;
  }

  // Urdu script world-knowledge / explanation questions about visual topics
  if (
    /(کیسے\s*(?:بنتا|بنتی|بناتا|بناتی|بنائیں|کام)|کیوں\s*(?:بنتا|بنتی|بناتا|بناتی|ہوتا|ہوتی)|کس\s*نے\s*(?:بنایا|بنائی)|کب\s*(?:بنا|بنی|بنایا)|کیا\s*ہوتا\s*ہے|تاریخ\s*کیا)/.test(
      trimmed
    )
  ) {
    return true;
  }

  return false;
}

export function isImageEditIntent(text: string, hasImageAttachment = false): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed && !hasImageAttachment) return false;
  if (isMediaNegationOrExplainOnly(trimmed)) return false;
  if (isCvPosterRequest(trimmed)) return false;

  const n = normalizeMediaText(trimmed);
  const editKeywordsEn =
    /\b(remove\s+(the\s+)?background|replace\s+(the\s+)?background|change\s+(the\s+)?background|swap\s+(the\s+)?background|blur\s+(the\s+)?background|new\s+background|put\s+.+\s+background|background\s+(remove|replace|change|blur)|bg\s+(remove|change|blur)|beautify\s+(this\s+)?(photo|image|pic|picture|selfie|portrait)|retouch\s+(this\s+)?(photo|image|pic|picture|selfie|portrait)|enhance\s+(this\s+)?(photo|image|pic|picture|poster|banner)|edit\s+(this\s+)?(photo|image|pic|picture|poster|banner|logo|icon)|change\s+(the\s+)?(outfit|color|colour|sky|shirt|dress|clothes|hair|background)|replace\s+(the\s+)?(outfit|sky|shirt|dress|clothes|background)|change\s+(my|her|his|their)\s+(clothes|dress|shirt|outfit|hair)|restore\s+(this\s+)?(photo|image)|upscale\s+(this\s+)?(photo|image)|colorize\s+(this\s+)?(photo|image)|turn\s+this\s+(photo|image|pic|picture)?\s*into)\b/i.test(
      n
    );
  const editKeywordsRu =
    /\b(background\s*(hatao|hata\s*do|hatado|lagao|laga\s*do|lga\s*do|badlo|badal\s*do|change|remove|replace|tabdeel|blur)|bg\s*(hatao|lagao|badlo|change|remove|blur)|outfit\s*(change|badlo|lagao)|kapde\s*(change|badlo)|tasveer\s*(edit|saaf|khoobsurat|theek|behtar|badlo|change)|photo\s*(edit|saaf|khoobsurat|theek|behtar|beautify|badlo|change)|pic\s*(edit|saaf|khoobsurat|beautify|badlo|change)|chehra\s*(saaf|khoobsurat|behtar))\b/i.test(
      n
    );
  const editKeywordsUrdu =
    /(بیک گراؤنڈ\s*(ہٹاؤ|ہٹا دو|لگاؤ|لگا دو|بدل|تبدیل|چینج|بلر)|تصویر\s*(ایڈٹ|خوبصورت|صاف|بہتر|بدل|تبدیل|چینج)|فوٹو\s*(ایڈٹ|خوبصورت|صاف|بہتر|بدل|تبدیل|چینج)|کپڑے\s*(بدل|تبدیل|چینج))/.test(
      trimmed
    );

  if (editKeywordsEn || editKeywordsRu || editKeywordsUrdu) return true;
  if (hasImageAttachment && trimmed.length > 0 && !isPlainImageQuestion(trimmed)) {
    return true;
  }
  return false;
}

export type VisualArtifactKind =
  | "poster"
  | "image"
  | "thumbnail"
  | "logo"
  | "banner"
  | "wallpaper"
  | "flyer";

const VISUAL_CLARIFY_FILLER_TOKENS = new Set([
  // Greetings & conversational openings
  "hi",
  "hii",
  "hello",
  "hey",
  "salam",
  "assalam",
  "assalamualaikum",
  "walaikum",
  "alaikum",
  "aoa",
  "yo",
  "ok",
  "okay",
  "acha",
  "achha",
  "accha",
  "listen",
  "suno",
  // Pronouns, possessives & prepositions
  "i",
  "me",
  "my",
  "mine",
  "we",
  "us",
  "our",
  "you",
  "your",
  "for",
  "to",
  "of",
  "with",
  "on",
  "in",
  "at",
  "from",
  "into",
  "mujhe",
  "mujha",
  "mujhko",
  "mjhe",
  "mje",
  "mjy",
  "mj",
  "mujy",
  "mera",
  "meri",
  "mere",
  "mare",
  "hum",
  "humein",
  "hume",
  "hamare",
  "hamara",
  "aap",
  "ap",
  "apne",
  "mein",
  "main",
  "mn",
  "ma",
  "m",
  "man",
  "ko",
  "ke",
  "ka",
  "ki",
  "k",
  "liya",
  "liye",
  "laye",
  "lie",
  "par",
  "pe",
  "se",
  "sa",
  "si",
  // Articles, quantifiers & polite/generic fluff
  "a",
  "an",
  "the",
  "one",
  "some",
  "any",
  "something",
  "anything",
  "this",
  "that",
  "these",
  "ek",
  "ik",
  "aik",
  "ak",
  "1",
  "koi",
  "kuch",
  "kch",
  "bhi",
  "yeh",
  "ye",
  "wo",
  "woh",
  "please",
  "plz",
  "pls",
  "kindly",
  "just",
  "only",
  "also",
  "too",
  "right",
  "now",
  "today",
  "here",
  "asap",
  "abhi",
  "ab",
  "zara",
  "jara",
  "thoda",
  "thora",
  "jaldi",
  "bhai",
  "bro",
  "yar",
  "yaar",
  "dost",
  "sir",
  "madam",
  "mam",
  "ji",
  "g",
  "han",
  "haan",
  "nice",
  "good",
  "great",
  "cool",
  "best",
  "awesome",
  "amazing",
  "pretty",
  "beautiful",
  "simple",
  "new",
  "accha",
  "achha",
  "acha",
  "achy",
  "achay",
  "achi",
  "pyara",
  "pyari",
  "khoobsurat",
  "behtareen",
  "zabardast",
  "naya",
  "nayi",
  "hd",
  "4k",
  // Creation / need / auxiliary verbs
  "need",
  "want",
  "would",
  "like",
  "can",
  "could",
  "will",
  "would",
  "help",
  "make",
  "making",
  "create",
  "creating",
  "generate",
  "generating",
  "design",
  "designing",
  "designed",
  "created",
  "made",
  "generated",
  "built",
  "done",
  "draw",
  "drawing",
  "paint",
  "render",
  "produce",
  "build",
  "get",
  "give",
  "do",
  "hv",
  "have",
  "has",
  "got",
  "am",
  "is",
  "are",
  "be",
  "ha",
  "hai",
  "he",
  "hy",
  "hain",
  "hn",
  "ho",
  "hu",
  "h",
  "hun",
  "hoon",
  "tha",
  "the",
  "thay",
  "bana",
  "banao",
  "bnao",
  "bnana",
  "banana",
  "bnani",
  "banani",
  "bna",
  "bnado",
  "banado",
  "banade",
  "bnade",
  "banwao",
  "banwana",
  "banwani",
  "banwa",
  "bnwana",
  "karwana",
  "karwani",
  "karwao",
  "karwa",
  "karwaen",
  "karwain",
  "krwana",
  "krwani",
  "krwao",
  "krwa",
  "krwaen",
  "chahta",
  "chahti",
  "chahte",
  "chahtay",
  "chahata",
  "chahati",
  "chahate",
  "chahun",
  "chahoon",
  "chahunga",
  "chahungi",
  "tayar",
  "taiyar",
  "ready",
  "karna",
  "krna",
  "karni",
  "krni",
  "karo",
  "kro",
  "kr",
  "kar",
  "de",
  "dein",
  "den",
  "dijiye",
  "dena",
  "dedo",
  "chahiye",
  "chaheye",
  "chahie",
  "chahye",
  "chy",
  "chaiye",
  "chaye",
  "mangta",
  "zaroorat",
  "zarurat",
  "madad",
  "phr",
  "phir",
  "toh",
  "ya",
  "or",
  "and",
  "aur",
  "plzz",
  "humne",
  "hamne",
  // Visual artifact nouns themselves
  "image",
  "images",
  "picture",
  "pictures",
  "pic",
  "pics",
  "photo",
  "photos",
  "tasveer",
  "tasweer",
  "poster",
  "posters",
  "banner",
  "banners",
  "thumbnail",
  "thumbnails",
  "flyer",
  "flyers",
  "wallpaper",
  "wallpapers",
  "logo",
  "logos",
  "icon",
  "icons",
  "graphic",
  "graphics",
  "artwork",
  "illustration",
  "illustrations",
  "sketch",
  "sticker",
  // Urdu script equivalents
  "السلام",
  "علیکم",
  "ہیلو",
  "ہائے",
  "پلیز",
  "مہربانی",
  "بھائی",
  "مجھے",
  "میرے",
  "میرا",
  "میری",
  "ہمیں",
  "ہمارے",
  "لیے",
  "لئے",
  "کا",
  "کی",
  "کے",
  "کو",
  "ایک",
  "کوئی",
  "کچھ",
  "یہ",
  "وہ",
  "اچھا",
  "اچھی",
  "نیا",
  "نئی",
  "بناؤ",
  "بنانا",
  "بنانی",
  "بنا",
  "بنائیں",
  "بنواؤ",
  "بنوانا",
  "تیار",
  "کرو",
  "کریں",
  "کرنا",
  "کرنی",
  "کر",
  "دو",
  "دیں",
  "دے",
  "دیجیے",
  "چاہیے",
  "چاہیئے",
  "ہے",
  "ہیں",
  "ہوں",
  "تھا",
  "میں",
  "مدد",
  "پر",
  "پوسٹر",
  "تصویر",
  "فوٹو",
  "پکچر",
  "تھمب",
  "نیل",
  "تھمبنیل",
  "لوگو",
  "وال",
  "پیپر",
  "والپیپر",
  "بینر",
  "فلائر",
  "آئیکن",
  "امیج",
  "گرافک",
]);

export function detectVisualArtifactKind(text: string): VisualArtifactKind | null {
  const raw = (text || "").trim();
  const n = normalizeMediaText(raw);
  if (/\bposters?\b|پوسٹر/.test(n) || /پوسٹر/.test(raw)) return "poster";
  if (/\bthumbnails?\b|تھمب\s*نیل|تھمبنیل/.test(n) || /تھمب\s*نیل|تھمبنیل/.test(raw)) return "thumbnail";
  if (/\blogos?\b|لوگو/.test(n) || /لوگو/.test(raw)) return "logo";
  if (/\bbanners?\b|بینر/.test(n) || /بینر/.test(raw)) return "banner";
  if (/\bwallpapers?\b|وال\s*پیپر|والپیپر/.test(n) || /وال\s*پیپر|والپیپر/.test(raw)) return "wallpaper";
  if (/\bflyers?\b|فلائر/.test(n) || /فلائر/.test(raw)) return "flyer";
  if (
    /\b(images?|pictures?|pics?|photos?|tasveer|tasweer|icons?|artworks?|illustrations?|sketches?|stickers?|drawings?)\b/.test(
      n
    ) ||
    /(تصویر|فوٹو|پکچر|امیج|آئیکن)/.test(raw)
  ) {
    return "image";
  }
  return null;
}

function hasVisualCreationOrNeedVerb(rawText: string, normalized: string): boolean {
  if (/[\u0600-\u06FF]/.test(rawText)) {
    if (/(بناؤ|بنا دو|بنا دیں|بنانا|بنانی|بنوانا|بنوانی|بنواؤ|بنوا دیں|بنائیں|تیار کرو|تیار کریں|چاہیے|چاہیئے|بنا)/.test(rawText)) {
      return true;
    }
  }
  return /\b(make|making|create|creating|generate|generating|design|designing|designed|draw|drawing|paint|render|need|want|give|bana|banao|bnao|bnana|banana|bnani|banani|bna|bnado|banado|banade|bnade|banwao|banwana|banwani|banwa|bnwana|karwana|karwani|karwao|karwa|krwana|krwani|krwao|krwa|chahta|chahti|chahte|tayar|taiyar|ready|chahiye|chaheye|chahie|chahye|chy|chaiye|chaye)\b/i.test(
    normalized
  );
}

const NATURE_MOUNTAIN_RE =
  /\b(pahad|pahar|pahadon|paharon|mountain|mountains|peak|peaks|alps|hills?|valleys?|wadi|kashmir|murree|swat|hunza|naran|kaghan)\b|پہاڑ|کوہ/i;
const NATURE_WATER_RE =
  /\b(chashma|chashme|spring|springs|waterfall|waterfalls|abshar|aabshar|pani|paani|stream|river|darya|daryah|lake|jheel|canal|nehar|nahar)\b|چشمہ|آبشار|جھیل|دریا|نہر/i;
const NATURE_FLORA_RE =
  /\b(darakht|drakht|darakhton|drakhton|ped|podhe|trees?|forest|forests|jungle|pine|pines|cedar|cedars|greenery|foliage|plants?)\b|درخت|جنگل/i;

/**
 * Recognizes concrete multi-element landscape scene descriptions (e.g. "pahad chashma darakht",
 * "mountain spring trees", "pahar jheel darakht") in Roman Urdu, English, and Urdu script.
 * When at least two distinct nature landscape elements are present without question words,
 * this must generate immediately as a real photo scene without asking options.
 */
export function isSpecificNatureScenePrompt(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  if (isMediaNegationOrExplainOnly(trimmed)) return false;
  if (hasTextMathCodeOrChallengeSignal(trimmed)) return false;

  const n = normalizeMediaText(trimmed);
  if (!n) return false;

  // Do not hijack world questions or inquiries (e.g. "what is chashma?", "pahad kaise banta hai?")
  if (
    /\b(what|why|how|when|where|who|which|is|are|was|were|can|kya|kyun|kaise|kab|kis|kahan)\b/i.test(n) ||
    /\?$/.test(trimmed)
  ) {
    return false;
  }

  const hasMountain = NATURE_MOUNTAIN_RE.test(trimmed);
  const hasWater = NATURE_WATER_RE.test(trimmed);
  const hasFlora = NATURE_FLORA_RE.test(trimmed);

  const distinctCount = Number(hasMountain) + Number(hasWater) + Number(hasFlora);
  return distinctCount >= 2;
}

/**
 * Returns true when a message asks to make/create/get a visual artifact
 * (poster, image, picture, thumbnail, logo, wallpaper, banner, flyer)
 * WITHOUT providing any subject, topic, purpose, text, brand/name, or style details.
 * Must NEVER catch specific prompts, explain/how-to questions, or photo edits.
 */
export function isVagueBusinessCreationRequest(text: string): boolean { const tokens = normalizeMediaText(text || "").split(/\s+/).filter(Boolean); const biz = new Set(["restaurant", "resturant", "cafe", "cafeteria", "hotel", "dhaba", "bakery", "shop", "store", "salon", "gym", "clinic", "school", "academy", "business"]); const verb = new Set(["banwana", "banvana", "banana", "banani", "bana", "banao", "banado", "chahiye", "chahie", "chaiye", "make", "create", "design", "need", "want"]); const filler = new Set(["mujhe", "mujha", "mujhko", "hamen", "hamein", "humein", "aik", "ek", "one", "something", "it", "ka", "ke", "ki", "liya", "liye", "lia", "waste", "wasty", "ha", "hai", "he", "please", "i", "for", "my", "a", "an", "the", "kuch"]); return tokens.some((t) => biz.has(t)) && tokens.some((t) => verb.has(t)) && tokens.every((t) => biz.has(t) || verb.has(t) || filler.has(t)); }

export function posterMissingFields(text: string): string[] { const t = (text || "").toLowerCase(); const fields: Array<[string, RegExp]> = [["heading", /heading|naam|name|title/], ["items", /items|products|item|product|biryani|kebab|burger|pizza|shoes|bags/], ["theme", /theme|color|colour|green|blue|red|gold|black|white/], ["location", /location|address|karachi|lahore|islamabad|clifton/], ["contact", /contact|whatsapp|phone|03\d{2}/]]; return fields.filter(([, re]) => !re.test(t)).map(([k]) => k); } export function isUnderspecifiedVisualRequest(text: string, hasImageAttachment = false): boolean { const t = (text || "").toLowerCase(); if (!hasImageAttachment && /poster/.test(t) && !/text sirf|text only|exact text/.test(t)) { const missing = posterMissingFields(t); if (missing.length > 0 && missing.length <= 3) return true; } return isUnderspecifiedVisualRequestBase(text, hasImageAttachment); } function isUnderspecifiedVisualRequestBase(text: string, hasImageAttachment = false): boolean { const trimmed = (text || "").trim(); if (!trimmed || hasImageAttachment) return false; if (isMediaNegationOrExplainOnly(trimmed) || hasTextMathCodeOrChallengeSignal(trimmed)) return false; const kind = detectVisualArtifactKind(trimmed); if (isVagueBusinessCreationRequest(trimmed)) return true; if (kind !== "poster") return false; const n = normalizeMediaText(trimmed); if (!hasVisualCreationOrNeedVerb(trimmed, n)) return false; const meaningful = n.split(/\s+/).filter((t) => t && !VISUAL_CLARIFY_FILLER_TOKENS.has(t)); if (meaningful.length === 0) return true; const hasPosterDetails = /\b(heading|naam|name|title|text|likha|items?|products?|theme|color|colour|rang|location|address|pata|contact|whatsapp|phone|number)\b/i.test(n) || /\d{4,}/.test(n); return kind === "poster" && meaningful.length <= 2 && !hasPosterDetails && !/\b(blue|red|green|black|white|yellow|pink|purple|orange|golden|silver|neela|laal|hara|kala|safed|peela)\b/i.test(n); //
  // Rule: Always generate immediately for every image, poster, banner, or logo request — never block or defer for details.
  return false;
}

export function buildUnderspecifiedVisualReply(text: string): string {
  const lang = detectSimpleLang(text);
  if (lang === "urdu") {
    return "پوسٹر بنانے سے پہلے کچھ سوال، ترتیب سے جواب دیں: 1) اوپر heading/نام کیا لکھنا ہے؟ 2) کون سے items/products بیچ میں اصل تصویروں جیسے ڈالنے ہیں؟ 3) Color theme کون سی ہو؟ 4) نیچے location کیا لکھنی ہے؟ 5) نیچے contact/WhatsApp کیا لکھنا ہے؟ Exact text ویسا ہی لکھیں جیسا پوسٹر پر چاہیے۔";
  }
  if (lang === "roman-urdu") {
    const missing = posterMissingFields(text); const qs: Record<string,string> = { heading: "Upar heading/naam kya likhna hai?", items: "Kon kon se items/products beech mein real tasveeron jaise daalne hain?", theme: "Color theme konsi ho?", location: "Neeche location kya likhni hai?", contact: "Neeche contact/WhatsApp kya likhna hai?" }; return ["Poster banane se pehle kuch sawal, tartib se jawab dein (jo pehle bata chuke hain woh dobara nahi):", ...(missing.length ? missing : Object.keys(qs)).map((k, i) => `${i + 1}) ${qs[k]}`),





"Exact text waisa hi likhein jaisa poster par chahiye."].join(String.fromCharCode(10));
  }
  return "Before I make the poster, please answer a few questions in order: 1) Heading/name at the top? 2) Which items/products in the middle, as real photos? 3) Color theme? 4) Location at the bottom? 5) Contact/WhatsApp at the bottom? Write exact text exactly as it should appear.";
}

export function isVisualClarificationAssistantMessage(text: string): boolean {
  const t = (text || "").trim();
  if (!t) return false;
  return (
    /poster banane se pehle kuch sawal/i.test(t) || /before i make the poster, please answer/i.test(t) || /پوسٹر بنانے سے پہلے کچھ سوال/.test(t) ||    /kis topic par .* chahiye.*kya text likhna hai/i.test(t) ||
    /aap ko kaisa .* design karwana hai/i.test(t) ||
    /کس موضوع \(topic\) پر .* چاہیے.*کیا ٹیکسٹ لکھنا ہے/.test(t) ||
    /what topic or subject should it show.*what text/i.test(t)
  );
}

/**
 * When the immediately preceding assistant turn asked for missing visual details
 * (poster/image/thumbnail/logo clarification) and the user replies with concrete details
 * (without repeating the artifact noun), promote it cleanly to a specific visual prompt.
 * Never promotes unrelated questions, negations, or bare yes/no messages.
 */
export function isPreviousWorkRequest(t:string){return /(pichl[ae]|previous|last message|پچھلا|پچھلے)/i.test(t||"")&&/(message|jawab|kaam|data|poster|text|dobara|edit|bhejo|do|کام|پیغام|دوبارہ)/i.test(t||"");} export function resolvePreviousWorkReply(t:string,h:Array<{role:string;content:string}>){if(!isPreviousWorkRequest(t))return null; if(/\b(edit|tabdil|change|badal)/i.test(t))return null; const a=[...(h||[])].reverse().find(m=>m?.role==="assistant"&&String(m.content||"").trim()); const c=String(a?.content||"").trim(); if(!c||/^(here is your|ye raha|ye rahi|آپ کا|آپ کی)/i.test(c))return null; return c;} export function resolveVisualFollowUpPrompt(
  currentText: string,
  history?: Array<{ role?: string; content?: string }> | null
): string | null {
  const trimmed = (currentText || "").trim();
  if (!trimmed || !Array.isArray(history) || history.length === 0) return null;
  if (isMediaNegationOrExplainOnly(trimmed) || (hasTextMathCodeOrChallengeSignal(trimmed) && !/poster|exact text|address|contact|order|company|business/i.test(trimmed))) return null;
  if (isUnderspecifiedVisualRequest(trimmed) && !/\b(poster|image|tasveer|banner|thumbnail)\b/i.test(trimmed)) return null;

  // Locate the latest assistant message and optional preceding user message
  let lastAssistantIdx = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i]?.role === "assistant") {
      lastAssistantIdx = i;
      break;
    }
  }
  if (lastAssistantIdx < 0) return null;
  const lastAssistantText = String(history[lastAssistantIdx]?.content || "");
  const priorPoster=[...history].reverse().find((m)=>m?.role==="user"&&/heading\s*:/i.test(String(m.content||""))&&/(poster|banner|thumbnail|logo)/i.test(String(m.content||""))); if (priorPoster && /(aurat|larki|ladki|admi|aadmi|mard|larka|ladka)[ ]+(nahi|nhi|na|mat)/i.test(trimmed)) { const prior = String(priorPoster.content || ""); const heading = ((prior.match(/heading[ ]*:[ ]*([^,]+)/i) || [])[1] || "Poster").trim(); const kind = ((prior.match(/(poster|banner|thumbnail|logo)/i) || [])[1] || "poster").toLowerCase(); const theme = ((prior.match(/theme[ ]+([a-z]+)/i) || [])[1] || "").trim(); const scene = trimmed.replace(/,?[ ]*heading[ ]+wahi[^,]*rakho/i, ""); return "Ek " + kind + " banao, heading: " + heading + ", background mein " + scene + (theme ? ", theme " + theme : ""); } if(priorPoster&&/\b(edit|change|badlo|badal|kar do|kardo|larka|larki|ladka|ladki|admi|aurat|theme|heading|background)\b/i.test(trimmed)){let merged=String(priorPoster.content); const th=trimmed.match(/theme\s+([a-z]+)/i); if(th)merged=merged.replace(/theme\s*:\s*[^,]+/i,`theme: ${th[1]}`); const hd=trimmed.match(/heading\s+(.+?)\s+kar do/i); if(hd)merged=merged.replace(/heading\s*:\s*[^,]+/i,`heading: ${hd[1].trim()}`); const bg=trimmed.match(/background mein\s+([^,]+)/i); if(bg)merged+=`. Background: ${bg[1].trim()}`; return merged;} const complaintText = trimmed.toLowerCase(); if (!isVisualClarificationAssistantMessage(lastAssistantText) && (/profissnal|professional|profesional|acha nahi|accha nahi|theek nahi|thik nahi|pasand nahi|dobara|improve|better|behtar|khoobsurat|clipart/.test(complaintText))) { const priorDetails = history.filter((m) => m?.role === "user").map((m) => String(m.content || "")).join(" "); const priorDetailsOld = [...history].reverse().find((m) => m?.role === "user" && /heading|items|products|location|contact|poster/i.test(String(m.content || "")))?.content || ""; if (priorDetails) return `poster: ${priorDetails.replace(/\bheading\s+/i, "Heading: ").replace(/\btheme\s+/i, "Theme: ")}. User feedback: ${trimmed}. Regenerate as a PROFESSIONAL poster image banao: IMPORTANT base image photorealistic real items large center, NO text letters words menu checklist signage in base photo, blank top/bottom bands for exact overlay text. heading large at top, real photorealistic items/products in the middle (no clipart, no burger/pizza/fries unless those are the requested items), theme colors as given, location and contact at bottom, exact text only.`; } if (priorPoster && /(aurat|larki|ladki|admi|aadmi|mard|larka|ladka)[ ]+(nahi|nhi|na|mat)/i.test(trimmed)) { const prior = String(priorPoster.content || ""); const heading = ((prior.match(/heading[ ]*:[ ]*([^,]+)/i) || [])[1] || "Poster").trim(); const kind = ((prior.match(/(poster|banner|thumbnail|logo)/i) || [])[1] || "poster").toLowerCase(); const theme = ((prior.match(/theme[ ]+([a-z]+)/i) || [])[1] || "").trim(); const scene = trimmed.replace(/,?[ ]*heading[ ]+wahi[^,]*rakho/i, ""); return "Ek " + kind + " banao, heading: " + heading + ", background mein " + scene + (theme ? ", theme " + theme : ""); } if (!isVisualClarificationAssistantMessage(lastAssistantText)) return null;

  // Don't hijack obvious new topic questions or bare greetings/acknowledgements
  const n = normalizeMediaText(trimmed);
  if (!n) return null;
  if (/^(what|who|where|when|why|how|tell me|explain|can you explain|kya|kyun|kaise|kab|kaun)\b/i.test(n) || /\?$/.test(trimmed)) {
    return null;
  }
  const tokens = n.split(/\s+/).filter(Boolean);
  const meaningful = tokens.filter((t) => !VISUAL_CLARIFY_FILLER_TOKENS.has(t));
  if (meaningful.length === 0) return null;

  let priorUserText = "";
  for (let i = lastAssistantIdx - 1; i >= 0; i--) {
    if (history[i]?.role === "user") {
      priorUserText = String(history[i]?.content || "");
      break;
    }
  }
  const categoryMatch = n.match(/\b(poster|banner|logo|flyer|thumbnail|wallpaper|menu|video|reel|image)\b/); const kind = (categoryMatch ? categoryMatch[1] : null) || detectVisualArtifactKind(trimmed) || detectVisualArtifactKind(priorUserText) || "poster"; const ratio = /\b(21|16|9|4|3|5|2|1)\s*[:x]\s*(9|16|4|3|5|2|1)\b/.test(trimmed) ? "" : kind === "banner" || kind === "thumbnail" ? "16:9" : kind === "logo" ? "1:1" : kind === "video" || kind === "reel" ? "9:16" : "3:4";
  return `${kind === "video" || kind === "reel" ? "video banao" : kind}: ${priorUserText.replace(/\bheading\s+/i, "Heading: ").replace(/\btheme\s+/i, "Theme: ")}  ${trimmed}. IMPORTANT base image: photorealistic real items/products large in center, bright appetizing, theme colors, absolutely NO text, NO letters, NO words, NO menu, NO checklist, NO signage in the generated base photo; leave clean blank top and bottom bands because exact heading/items/location/contact text is overlaid later. Master prompt rules bundle (all selected): professional theme, clean premium layout, correct ratio ${ratio || "as specified by user"}, no watermark, high resolution, safe margins, readable typography, exact text only with no extra or misspelled words. Professional design. Render ONLY the exact company name, headline, address/location and contact/order text the user provided, spelled letter-for-letter correctly in clean professional typography. Do not invent, add, distort or misspell any words; absolutely no gibberish, placeholder, lorem ipsum, watermark or extra text. If a detail was not provided, leave it out instead of inventing it.`;
}

export function isVagueImageRequest(text: string): boolean {
  return isUnderspecifiedVisualRequest(text);
}

/**
 * Strict, unambiguous image-creation classifier shared by client, Cloudflare Pages,
 * and Express. Defaults to TEXT when ambiguous or when math/logic/challenge/code/text
 * signals are present, and returns false for underspecified visual requests so Omni
 * asks for details first instead of generating a random image.
 */
export function isImageCreateIntent(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  if (isMediaNegationOrExplainOnly(trimmed)) return false;
  if (/profile pic|profile picture|display picture|avatar/.test(trimmed.toLowerCase()) && /banao|banwani|banwana|banwa|make|create|chahiye/.test(trimmed.toLowerCase())) return true; if (isCvPosterRequest(trimmed)) return true;
  if (/\b(poster|image|tasveer|banner|thumbnail|logo|flyer)\b[^.!?\n]{0,40}\b(generate\s*(karo|karke|kar\s*do|kar\s*dein))\b/i.test(trimmed) && !/\b(do not|don't|never|mat|nahi|nahin|nhi)\s+(?:\w+\s+){0,2}(generate|banao|bana)\b/i.test(trimmed)) return true;
  if (isUnderspecifiedVisualRequest(trimmed)) return false; if (isVagueBusinessCreationRequest(trimmed)) return true;
  if (isSpecificNatureScenePrompt(trimmed)) return true;

  // Evaluate per-clause so "create" in sentence 1 cannot pair with a noun in sentence 2
  const clauses = trimmed
    .split(/[.!?\n;:]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const clause of clauses) {
    const n = normalizeMediaText(clause);
    if (!n) continue;

    // Urdu script creation request (strictly visual media nouns + create verbs)
    if (
      /[\u0600-\u06FF]/.test(clause) &&
      /(تصویر|فوٹو|پوسٹر|بینر|تھمب نیل|تھمبنیل|لوگو|آئیکن|ڈی پی|وال پیپر|امیج|فلائر|پکچر|اسکیچ|ڈرائنگ|سٹیکر)/.test(clause) &&
      /(بناؤ|بنا دو|بنا دیں|بنانا|بنانی|بنوانا|بنائیں|تیار کرو|تیار کریں|تیار کر دو|بنا کر دو|بنا کر دیں|جنریٹ|تخلیق|بنا|چاہیے|چاہیئے)/.test(
        clause
      )
    ) {
      return true;
    }

    // Roman Urdu creation request (strictly strong visual media noun + explicit make verb)
    const hasStrongMediaNoun = new RegExp(`\\b${STRONG_IMAGE_NOUN_PATTERN}\\b`, "i").test(n);
    const hasMakeVerbRu =
      /\b(banao|bnao|bnana|banana|bnani|banani|bana\s*do|bana\s*de|bana\s*dein|bana\s*ke\s*do|bna\s*k\s*do|banado|banade|bnado|bna\s*do|banwao|banwa\s*do|banwana|banwani|bnwana|karwana|karwani|karwao|karwa|krwana|krwani|krwao|krwa|tayar\s*karo|taiyar\s*karo|ready\s*karo|generate\s*karo|create\s*karo|design\s*karo|make\s*karo|draw\s*karo)\b/i.test(
        n
      );
    // Common direct requests in Roman Urdu and English, including "poster chahiye"
    // and "image bana kar de do". Keep these explicit so ordinary writing requests
    // continue to route to text chat.
    const directNeedRequest =
      /\b(?:i\s+want|i\s+need|make\s+me|please\s+make|please\s+create|can\s+you\s+(?:make|create|design)|generate\s+me)\s+(?:a|an|the|my|one)?\s*(?:[a-z0-9'-]+\s+){0,4}(?:image|photo|picture|poster|banner|thumbnail|flyer|logo|icon|wallpaper|illustration|sketch|drawing|sticker)\b/i.test(n) ||
      /\b(?:mujhe|mujha|mjhe|mje|mjy|ma|main|mein|mere\s+liye|humein|hamare\s+liye)\s+(?:ek\s+|aik\s+|ik\s+)?(?:[a-z0-9'-]+\s+){0,6}(?:image|tasveer|tasweer|photo|picture|poster|banner|thumbnail|flyer|logo|icon|wallpaper)\b.*\b(?:chahiye|chaheye|chahie|chahye|chy|bana|bna|bnana|banana|banwa|karwana|karwani|karwao|design)\b/i.test(n) ||
      /\b(?:image|tasveer|tasweer|photo|picture|poster|banner|thumbnail|flyer|logo|icon|wallpaper)\b.*\b(?:chahiye|chaheye|chahie|chahye|chy)\b/i.test(n) ||
      /\b(?:image|tasveer|tasweer|photo|picture|poster|banner|thumbnail|flyer|logo|icon|wallpaper)\s+(?:bana|bna|bnana|banana)(?:\s+(?:kar|ke))?\s*(?:do|de|dein|den|dijiye|ha|hai|hy)?\b/i.test(n) ||
      (/(?:مجھے|میرے لیے|ہمیں)/.test(clause) &&
        /(تصویر|فوٹو|پوسٹر|بینر|تھمب نیل|تھمبنیل|لوگو|آئیکن|فلائر|وال پیپر|پکچر)/.test(clause) &&
        /(چاہیے|چاہیئے|بنا کر دیں|بنا دیں|بنا دو|بنانا|تیار کر دیں|تیار کرو)/.test(clause));
    if (directNeedRequest && !hasTextMathCodeOrChallengeSignal(clause)) {
      return true;
    }

    if (hasStrongMediaNoun && hasMakeVerbRu && !hasTextMathCodeOrChallengeSignal(clause)) {
      return true;
    }

    // Direct English image creation verb + strong visual noun within 0..5 words in same clause
    const directVisualVerbNoun = new RegExp(
      `\\b(generate|create|make|draw|design|paint|render)\\s+(?:me\\s+)?(?:a|an|the|my|one|this)?\\s*(?:[a-z0-9'-]+\\s+){0,5}${STRONG_IMAGE_NOUN_PATTERN}\\b`,
      "i"
    ).test(n);
    if (directVisualVerbNoun) {
      // Ensure phrases like "write text to create an image" / "create a challenge..." don't misfire:
      // if clause has text/math/code signals, require strong visual noun within 0..3 words and not inside a question about text
      if (!hasTextMathCodeOrChallengeSignal(clause)) {
        return true;
      }
      const ultraExplicitVisual = new RegExp(
        `\\b(generate|create|make|draw|paint|render|design)\\s+(?:me\\s+)?(?:a|an|the|my|one)?\\s*(?:[a-z0-9'-]+\\s+){0,2}(?:image|images|photo|photos|pic|picture|pictures|poster|banner|thumbnail|wallpaper|portrait|painting|illustration|artwork|logo|icon|icons|sketch|drawing|sticker)\\b`,
        "i"
      ).test(n);
      if (
        ultraExplicitVisual &&
        !/\b(?:text|caption|copy|prompt|html|css|svg|code|script|description)\s+(?:for|of)\b/i.test(n) &&
        !/\b(?:component|react|nextjs|vue|svelte|jsx|tsx)\b/i.test(n)
      ) {
        return true;
      }
    }

    // Short noun-first image request only when purely visual (e.g. "poster for my coffee shop", "16:9 poster pahad park neeli nehar")
    const wordCount = n.split(/\s+/).length;
    if (wordCount <= 14 && !hasTextMathCodeOrChallengeSignal(clause)) {
      const nounFirst = new RegExp(
        `^(?:please\\s+|plz\\s+)?(?:a\\s+|an\\s+|my\\s+|ek\\s+|aik\\s+)?(?:(?:\\d+\\s+\\d+\\s+)|(?:[a-z0-9'-]+\\s+){0,2})${STRONG_IMAGE_NOUN_PATTERN}(?:\\s+(?:for|of|about|with|showing|featuring|:)\\b|\\s+[a-z0-9'-]{2,}|\\s*$)`,
        "i"
      ).test(n);
      if (nounFirst && !/\b(what|why|how|when|where|who|which|is|are|was|were|can\s+an|should|does|do|did|mean|meaning|makes|good|better|best)\b/i.test(n)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Mirrors backend image/poster/banner/logo/thumbnail/edit intent detection.
 */
export function isClientImageIntent(text: string, hasImageAttachment = false): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  if (isMediaNegationOrExplainOnly(trimmed)) return false;
  return isImageEditIntent(trimmed, hasImageAttachment) || isImageCreateIntent(trimmed);
}

export function isVideoIntent(text: string, hasVideoAttachment = false): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  if (isMediaNegationOrExplainOnly(trimmed)) return false;
  if (isImageCreateIntent(trimmed)) return false;

  const n = normalizeMediaText(trimmed);
  // Keep video/reel script, prompt, caption, math, or code writing free as plain text chat
  if (
    /\b(script|hook|hooks|prompt|prompts|idea|ideas|caption|title|description|how\s+to|explain|summarize|summary|transcribe)\b/i.test(
      n
    ) ||
    hasTextMathCodeOrChallengeSignal(trimmed)
  ) {
    return false;
  }
  if (
    hasVideoAttachment &&
    /\b(edit|trim|cut|filter|overlay|text|blur|replace|remove|background|export|color)\b/i.test(n)
  ) {
    return true;
  }
  if (
    /[\u0600-\u06FF]/.test(trimmed) &&
    /(ویڈیو|ریل)/.test(trimmed) &&
    /(بناؤ|بنا دو|بنا دیں|ایڈٹ|تبدیل)/.test(trimmed)
  ) {
    return true;
  }
  return (
    /\b(create|generate|make|edit|render|trim|cut)\s+(?:a|an|this|my)?\s*(?:[a-z0-9'-]+\s+){0,3}(video|reel|clip|animation)\b/i.test(
      n
    ) ||
    /\b(video|reel|clip)\s+(banao|bnao|bana\s*do|edit\s*karo|edit\s*kro|generate\s*karo|create\s*karo|background\s*(?:blur|replace|remove|change|hatao|badlo|lagao))\b/i.test(
      n
    )
  );
}

export function isVideoGenerationIntent(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed || isMediaNegationOrExplainOnly(trimmed) || isImageCreateIntent(trimmed)) return false;
  const n = normalizeMediaText(trimmed);
  if (hasTextMathCodeOrChallengeSignal(trimmed)) return false;
  const hasVideoNoun = /\b(video|videos|reel|reels|clip|clips|movie|animation)\b/i.test(n) ||
    /(ویڈیو|ریل|کلپ)/.test(trimmed);
  const hasCreateVerb = /\b(create|generate|make|render|produce|banao|bnao|bna\s*do|bna\s*kar\s*do|bana\s*do|bana\s*kar\s*do|banado|bnado|banwao|banwa\s*do)\b/i.test(n) ||
    /(بناؤ|بنا دو|بنا دیں|بنا کر دو|بنا کر دیں|تیار کرو|جنریٹ)/.test(trimmed);
  return hasVideoNoun && hasCreateVerb;
}

export function isClientVideoIntent(text: string, hasVideoAttachment = false): boolean {
  return isVideoIntent(text, hasVideoAttachment);
}

export type LimitPillPool = "images" | "video" | "chat";

export interface ActiveLimitPillState {
  pool: LimitPillPool;
  limitedUntil: number;
}

export interface VisibleLimitPillInput {
  surface: "chat" | "images" | "video";
  activeLimitPill: ActiveLimitPillState | null;
  imageLimit: ImageLimitState | null;
  chatRemaining: number;
  explicitMediaLimitJustHit?: boolean;
  isStreamingText?: boolean;
  now?: number;
}

/**
 * Determines whether and which countdown timer pill may be displayed.
 * Guarantees:
 * - Plain text chat NEVER displays stale/exhausted media timers passively or while answering text.
 * - Image/Video timers appear ONLY in their relevant media view (Images/Video) or right after
 *   an explicit media generation/edit request in chat directly hit the media quota limit
 *   (and clear as soon as chat text is edited or sent).
 */
const SUPPORTED_ASPECT_RATIOS = new Set([
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
]);

export function inferImageAspectRatio(prompt: string): string {
  const lower = (prompt || "").toLowerCase();

  // Explicit ratio notation ALWAYS overrides generic noun defaults (e.g. "16:9 poster" -> "16:9")
  const explicitMatch = lower.match(/\b(21|16|9|4|3|5|2|1)\s*[:x×/]\s*(9|16|4|3|5|2|1)\b/);
  if (explicitMatch) {
    const candidate = `${explicitMatch[1]}:${explicitMatch[2]}`;
    if (SUPPORTED_ASPECT_RATIOS.has(candidate)) {
      return candidate;
    }
  }

  const wantsLogo =
    (/\b(logo|logos|monogram|emblem|brand\s*mark)\b|لوگو/i.test(lower)) &&
    !/\b(no\s+logos?|without\s+logos?|bina\s+logos?|baghair\s+logos?|logos?\s+nahi)\b|بغیر\s*لوگو|لوگو\s*نہیں/i.test(
      lower
    );

  if (wantsLogo && !/\b(poster|banner|thumbnail|flyer)\b|پوسٹر|بینر|فلائر/i.test(lower)) {
    return "1:1";
  }

  if (isSpecificNatureScenePrompt(lower)) {
    return "16:9";
  }

  if (/\b(widescreen|wide\s+screen|landscape|horizontal)\b/.test(lower)) {
    return "16:9";
  }
  if (/\b(vertical|portrait\s+mode|tall\s+poster)\b/.test(lower)) {
    return "9:16";
  }
  if (/\b(square)\b/.test(lower)) {
    return "1:1";
  }

  if (/(banner|thumbnail|youtube|header|desktop\s+wallpaper|بینر|تھمب نیل)/.test(lower)) {
    return "16:9";
  }
  if (/(wallpaper|phone\s+wallpaper|mobile\s+wallpaper|story|reel\s+cover|وال پیپر)/.test(lower)) {
    return "9:16";
  }
  if (/profile pic|profile picture|display picture|avatar/.test(lower)) return "1:1"; if (/(poster|flyer|brochure|پوسٹر|فلائر)/.test(lower)) {
    return "3:4";
  }
  if (/(product\s+photo|product\s+shot)/.test(lower)) {
    return "4:3";
  }
  return "1:1";
}

export function getVisibleLimitPill(_input: VisibleLimitPillInput): ActiveLimitPillState | null {
  return null;
}
