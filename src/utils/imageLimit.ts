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
  userEmail?: string | null,
  now = Date.now()
): ImageLimitState | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const key = getImageLimitStorageKey(userEmail);
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ImageLimitState>;
    const reasonText = typeof parsed?.reason === "string" ? parsed.reason : "";
    const isLegacy24hBug =
      /24\s*(?:hours?|hrs?|h)\b|24\s*گھنٹے/i.test(reasonText) ||
      (typeof parsed?.limitedUntil === "number" &&
        Number.isFinite(parsed.limitedUntil) &&
        parsed.limitedUntil - now > MAX_IMAGE_COOLDOWN_MS);
    if (
      typeof parsed?.limitedUntil !== "number" ||
      !Number.isFinite(parsed.limitedUntil) ||
      now >= parsed.limitedUntil ||
      isLegacy24hBug
    ) {
      localStorage.removeItem(key);
      return null;
    }
    return {
      limitedUntil: Math.min(parsed.limitedUntil, now + MAX_IMAGE_COOLDOWN_MS),
      isEstimated: Boolean(parsed.isEstimated),
      reason: reasonText || undefined,
      errorStatus: typeof parsed.errorStatus === "string" ? parsed.errorStatus : undefined,
      setAt: typeof parsed.setAt === "number" && Number.isFinite(parsed.setAt) ? parsed.setAt : now,
    };
  } catch {
    return null;
  }
}

export function saveImageLimit(
  state: ImageLimitState,
  userEmail?: string | null,
  now = Date.now()
): void {
  if (typeof localStorage === "undefined") return;
  try {
    const capped: ImageLimitState = {
      ...state,
      limitedUntil: Math.min(state.limitedUntil, now + MAX_IMAGE_COOLDOWN_MS),
    };
    localStorage.setItem(getImageLimitStorageKey(userEmail), JSON.stringify(capped));
  } catch {
    // ignore storage quota errors
  }
}

export function clearImageLimit(userEmail?: string | null): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(getImageLimitStorageKey(userEmail));
  } catch {
    // ignore
  }
}

export function formatCountdown(remainingMs: number): { hhmmss: string; minutesLeft: number } {
  const safeMs = Math.min(MAX_IMAGE_COOLDOWN_MS, Math.max(0, remainingMs));
  const totalSec = Math.ceil(safeMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    hhmmss: `${pad(hours)}:${pad(mins)}:${pad(secs)}`,
    minutesLeft: Math.ceil(safeMs / 60000),
  };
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
    /\b(hai|hain|hoon|banao|bnao|bana|tasveer|tasweer|karo|karein|mujhe|aap|mein|chahiye|nahi|lagao|hatao|badlo|do|dein)\b/i.test(
      text
    )
  ) {
    return "roman-urdu";
  }
  return "english";
}

export function buildImageLimitReply(state: ImageLimitState, promptText: string): string {
  const pillTime = formatPillTime(state.limitedUntil);
  const lang = detectSimpleLang(promptText);

  if (lang === "urdu") {
    return state.isEstimated
      ? `ابھی امیج کی حد مکمل ہے — برائے مہربانی تقریباً ${pillTime} (زیادہ سے زیادہ 15 گھنٹے) کے بعد دوبارہ کوشش کریں۔`
      : `ابھی امیج کی حد مکمل ہے — برائے مہربانی ${pillTime} کے بعد دوبارہ کوشش کریں۔`;
  }
  if (lang === "roman-urdu") {
    return state.isEstimated
      ? `Abhi image limit full hai — meharbani karke taqreeban ${pillTime} (max 10 hours) ke baad dobara koshish karein.`
      : `Abhi image limit full hai — meharbani karke ${pillTime} ke baad dobara koshish karein.`;
  }
  return state.isEstimated
    ? `Your image limit is full for now — please try again around ${pillTime} (10-hour refill cycle).`
    : `Your image limit is full for now — please try again at ${pillTime}.`;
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
  "(image|images|tasveer|tasweer|photo|photos|pic|pics|picture|pictures|poster|posters|banner|banners|thumbnail|thumbnails|flyer|flyers|brochure|brochures|wallpaper|wallpapers|portrait|portraits|painting|paintings|illustration|illustrations|artwork|infographic|infographics|logo|logos|dp|avatar|avatars|(?:business|visiting|wedding|invitation|greeting)\s+card|book\s+cover|album\s+cover|magazine\s+cover|profile\s+picture)";

/**
 * Signals that a prompt is a text/math/logic/challenge/code/writing question.
 * When present, ambiguous phrasing always routes to TEXT unless there is an explicit
 * direct visual generation directive (e.g. "generate an image of...").
 */
export function hasTextMathCodeOrChallengeSignal(text: string): boolean {
  const n = normalizeMediaText(text);
  if (!n) return false;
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
    /\b(remove|replace|change|swap|edit|beautify|retouch|crop|rotate|resize|filter|blur|upscale|colorize|restore|lagao|laga\s*do|lga\s*do|hatao|hata\s*do|badlo|badal\s*do|tabdeel|saaf|khoobsurat\s*banao)\b/i.test(
      n
    ) ||
    (/\b(background|bg|outfit|clothes|dress|shirt|face|lighting|shadow)\b/i.test(n) &&
      /\b(fix|clean|enhance|make|add|put|banao|bnao|bana\s*do)\b/i.test(n)) ||
    (/[\u0600-\u06FF]/.test(trimmed) &&
      /(ہٹاؤ|ہٹا دو|لگاؤ|لگا دو|بدل|تبدیل|ایڈٹ|خوبصورت بناؤ|صاف کر)/.test(trimmed));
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
    /\b(no|without)\s+(image|images|poster|posters|photo|photos|picture|pictures|banner|logo|thumbnail|video|videos|reel|clip)\b/i.test(
      n
    ) ||
    /\b(text[\s-]only|only\s+text|just\s+(?:text|explain|answer)|in\s+text)\b/i.test(n)
  ) {
    return true;
  }

  // Explicit Roman Urdu negation of making/generating media
  if (
    /\b(image|images|tasveer|tasweer|photo|pic|picture|poster|banner|logo|thumbnail|video|reel|clip)\s+(nahi|nahin|nhi|na|mat)\s*(banao|bnao|bana|banani|banana|bna|generate|create|edit|karo|krna|karna)?\b/i.test(
      n
    ) ||
    /\b(nahi|nahin|nhi|mat)\s+(banao|bnao|bana\s*do|bana\s*de|generate\s*karo|create\s*karo|edit\s*karo)\b/i.test(
      n
    ) ||
    /\b(sirf|just|only)\s+(samjhao|samjha\s*do|batao|bata\s*do|likho|explain|text|guide|steps|describe)\b/i.test(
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

  const n = normalizeMediaText(trimmed);
  const editKeywordsEn =
    /\b(remove\s+(the\s+)?background|replace\s+(the\s+)?background|change\s+(the\s+)?background|swap\s+(the\s+)?background|new\s+background|put\s+.+\s+background|background\s+(remove|replace|change|blur)|bg\s+(remove|change)|beautify\s+(this\s+)?(photo|image|pic|picture|selfie|portrait)|retouch\s+(this\s+)?(photo|image|pic|picture|selfie|portrait)|enhance\s+(this\s+)?(photo|image|pic|picture|poster|banner)|edit\s+(this\s+)?(photo|image|pic|picture|poster|banner|logo)|change\s+(the\s+)?outfit|replace\s+(the\s+)?outfit|change\s+(my|her|his|their)\s+(clothes|dress|shirt|outfit)|restore\s+(this\s+)?(photo|image)|upscale\s+(this\s+)?(photo|image)|colorize\s+(this\s+)?(photo|image))\b/i.test(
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

export function isVagueImageRequest(text: string): boolean {
  const n = normalizeMediaText(text);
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

/**
 * Strict, unambiguous image-creation classifier shared by client, Cloudflare Pages,
 * and Express. Defaults to TEXT when ambiguous or when math/logic/challenge/code/text
 * signals are present. Never matches bare words like "challenge", "card", "cover",
 * "post", "ad", "menu", "label", or generic "show/create ...".
 */
export function isImageCreateIntent(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  if (isMediaNegationOrExplainOnly(trimmed)) return false;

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
      /(تصویر|فوٹو|پوسٹر|بینر|تھمب نیل|لوگو|ڈی پی|وال پیپر|امیج|فلائر)/.test(clause) &&
      /(بناؤ|بنا دو|بنا دیں|بنانا|بنانی|بنوانا|تیار کرو|تیار کریں|تیار کر دو|بنا کر دو|بنا کر دیں|جنریٹ|تخلیق)/.test(
        clause
      )
    ) {
      return true;
    }

    // Roman Urdu creation request (strictly strong visual media noun + explicit make verb)
    const hasStrongMediaNoun = new RegExp(`\\b${STRONG_IMAGE_NOUN_PATTERN}\\b`, "i").test(n);
    const hasMakeVerbRu =
      /\b(banao|bnao|bana\s*do|bana\s*de|bana\s*dein|bana\s*ke\s*do|bna\s*k\s*do|banado|banade|bnado|bna\s*do|banwao|banwa\s*do|tayar\s*karo|taiyar\s*karo|ready\s*karo|generate\s*karo|create\s*karo|design\s*karo|make\s*karo|draw\s*karo)\b/i.test(
        n
      );
    // Common direct requests in Roman Urdu and English, including "poster chahiye"
    // and "image bana kar de do". Keep these explicit so ordinary writing requests
    // continue to route to text chat.
    const directNeedRequest =
      /\b(?:i\s+want|i\s+need|make\s+me|please\s+make|please\s+create|can\s+you\s+(?:make|create|design)|generate\s+me)\s+(?:a|an|the|my|one)?\s*(?:[a-z0-9'-]+\s+){0,4}(?:image|photo|picture|poster|banner|thumbnail|flyer|logo|wallpaper|illustration)\b/i.test(n) ||
      /\b(?:mujhe|mere\s+liye|humein|hamare\s+liye)\s+(?:ek\s+|aik\s+)?(?:image|tasveer|tasweer|photo|picture|poster|banner|thumbnail|flyer|logo|wallpaper)\b.*\b(?:chahiye|chaheye|chahie|bana|bna|banwa)\b/i.test(n) ||
      /\b(?:image|tasveer|tasweer|photo|picture|poster|banner|thumbnail|flyer|logo|wallpaper)\b.*\b(?:chahiye|chaheye|chahie)\b/i.test(n) ||
      /\b(?:image|tasveer|tasweer|photo|picture|poster|banner|thumbnail|flyer|logo|wallpaper)\s+(?:bana|bna)(?:\s+(?:kar|ke))?\s+(?:do|de|dein|den|dijiye)\b/i.test(n) ||
      (/(?:مجھے|میرے لیے|ہمیں)/.test(clause) &&
        /(تصویر|فوٹو|پوسٹر|بینر|تھمب نیل|لوگو|فلائر|وال پیپر)/.test(clause) &&
        /(چاہیے|چاہیئے|بنا کر دیں|بنا دیں|بنا دو|تیار کر دیں|تیار کرو)/.test(clause));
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
        `\\b(generate|create|make|draw|paint|render|design)\\s+(?:me\\s+)?(?:a|an|the|my|one)?\\s*(?:[a-z0-9'-]+\\s+){0,2}(?:image|images|photo|photos|pic|picture|pictures|poster|banner|thumbnail|wallpaper|portrait|painting|illustration|artwork|logo)\\b`,
        "i"
      ).test(n);
      if (ultraExplicitVisual && !/\b(?:text|caption|copy|prompt|html|css|svg|code|script|description)\s+(?:for|of)\b/i.test(n)) {
        return true;
      }
    }

    // Short noun-first image request only when purely visual (e.g. "poster for my coffee shop", "logo for TechNova")
    const wordCount = n.split(/\s+/).length;
    if (wordCount <= 12 && !hasTextMathCodeOrChallengeSignal(clause)) {
      const nounFirst = new RegExp(
        `^(?:please\\s+|plz\\s+)?(?:a\\s+|an\\s+|my\\s+|ek\\s+|aik\\s+)?(?:[a-z0-9'-]+\\s+){0,2}${STRONG_IMAGE_NOUN_PATTERN}(?:\\s+(?:for|of|about|with|showing|featuring)\\b|\\s*$)`,
        "i"
      ).test(n);
      if (nounFirst && !/\b(what|why|how|when|where|who|which|is|are|was|were|can\s+an)\b/i.test(n)) {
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
export function getVisibleLimitPill({
  surface,
  activeLimitPill,
  imageLimit,
  chatRemaining,
  explicitMediaLimitJustHit = false,
  isStreamingText = false,
  now = Date.now(),
}: VisibleLimitPillInput): ActiveLimitPillState | null {
  if (surface === "images") {
    if (activeLimitPill?.pool === "images" && activeLimitPill.limitedUntil > now) {
      return activeLimitPill;
    }
    if (imageLimit && imageLimit.limitedUntil > now) {
      return { pool: "images", limitedUntil: imageLimit.limitedUntil };
    }
    return null;
  }

  if (surface === "video") {
    if (activeLimitPill?.pool === "video" && activeLimitPill.limitedUntil > now) {
      return activeLimitPill;
    }
    return null;
  }

  // Main text chat surface
  if (isStreamingText) {
    return null;
  }

  if (
    activeLimitPill?.pool === "chat" &&
    chatRemaining <= 0 &&
    activeLimitPill.limitedUntil > now
  ) {
    return activeLimitPill;
  }

  if (
    explicitMediaLimitJustHit &&
    activeLimitPill &&
    (activeLimitPill.pool === "images" || activeLimitPill.pool === "video") &&
    activeLimitPill.limitedUntil > now
  ) {
    return activeLimitPill;
  }

  return null;
}
