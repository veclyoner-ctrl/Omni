export interface ImageLimitState {
  limitedUntil: number; // Unix ms timestamp
  isEstimated: boolean; // true when API did not return an exact retry-after/reset time
  reason?: string;
  errorStatus?: string;
  setAt: number;
}

export const MAX_IMAGE_COOLDOWN_MS = 15 * 60 * 60 * 1000;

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
      ? `Abhi image limit full hai — meharbani karke taqreeban ${pillTime} (max 15 hours) ke baad dobara koshish karein.`
      : `Abhi image limit full hai — meharbani karke ${pillTime} ke baad dobara koshish karein.`;
  }
  return state.isEstimated
    ? `Your image limit is full for now — please try again around ${pillTime} (15-hour refill cycle).`
    : `Your image limit is full for now — please try again at ${pillTime}.`;
}

/**
 * Detects explicit "explain in order / step-by-step / text-only / do not make image/video"
 * instructions in English, Roman Urdu, and Urdu script. These ALWAYS override media keywords.
 */
export function isMediaNegationOrExplainOnly(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  const n = trimmed.toLowerCase().replace(/[^\w\s'-]/g, " ").replace(/\s+/g, " ").trim();

  // Explicit English negation of making/generating media
  if (
    /\b(do\s+not|don'?t|dont|never|without)\s+(make|making|generate|generating|create|creating|draw|drawing|design|designing|edit|editing|render|rendering|produce)\b/i.test(n) ||
    /\b(no|without)\s+(image|images|poster|posters|photo|photos|picture|pictures|banner|logo|thumbnail|video|videos|reel|clip)\b/i.test(n)
  ) {
    return true;
  }

  // Explicit Roman Urdu negation of making/generating media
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
    /\b(explain\s+in\s+order|in\s+order\s+(?:how|explain|list|show)|step[\s-]+by[\s-]+step\s+(?:explain|guide|how|tutorial)|explain\s+step[\s-]+by[\s-]+step|tartib\s*se|tarteeb\s*se|how\s+to\s+(?:make|create|design|edit|build)|prompt\s+for|script\s+for|code\s+for|html|css|tutorial|what\s+is|who\s+designed|meaning\s+of|kaise\s+banate|kaise\s+banayein|kaise\s+banaen|kaise\s+edit)\b/i.test(
      n
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Mirrors backend image/poster/banner/logo/thumbnail/edit intent detection so
 * when image limit is full we respond silently with the black countdown pill.
 */
export function isClientImageIntent(text: string, hasImageAttachment = false): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  if (isMediaNegationOrExplainOnly(trimmed)) return false;

  const n = trimmed.toLowerCase().replace(/[^\w\s'-]/g, " ").replace(/\s+/g, " ").trim();

  // Edit intent
  if (
    /\b(remove\s+(the\s+)?background|replace\s+(the\s+)?background|change\s+(the\s+)?background|swap\s+(the\s+)?background|beautify|retouch|upscale|colorize|background\s*(hatao|hata\s*do|lagao|laga\s*do|badlo|badal\s*do|change|remove|replace))\b/i.test(
      n
    ) ||
    /(بیک گراؤنڈ\s*(ہٹاؤ|ہٹا دو|لگاؤ|لگا دو|بدل|تبدیل)|تصویر\s*(ایڈٹ|خوبصورت|صاف|بہتر))/.test(trimmed)
  ) {
    return true;
  }

  if (
    hasImageAttachment &&
    /\b(edit|remove|replace|change|swap|beautify|enhance|fix|clean|restore|blur|add|put|make|lagao|hatao|badlo|saaf|banao|bana\s*do)\b/i.test(n)
  ) {
    return true;
  }

  // Urdu script creation request
  if (
    /[\u0600-\u06FF]/.test(trimmed) &&
    /(تصویر|فوٹو|پوسٹر|بینر|تھمب نیل|لوگو|ڈی پی|وال پیپر|امیج|فلائر|کارڈ|کور|آئیکون|اسٹیکر|پوسٹ|اشتہار|دعوت نامہ|خاکہ|اسکیچ)/.test(trimmed) &&
    /(بناؤ|بنا دو|بنا دیں|بنانا|بنانی|بنوانا|تیار کرو|تیار کریں|تیار کر دو|بنا کر دو|بنا کر دیں|جنریٹ|تخلیق|چاہیے|دو)/.test(trimmed)
  ) {
    return true;
  }

  const mediaNoun =
    "(image|images|tasveer|tasweer|photo|photos|pic|pics|picture|pictures|poster|posters|banner|banners|thumbnail|thumbnails|flyer|brochure|cover|dp|avatar|logo|logos|icon|sticker|card|business\\s+card|invitation|menu|label|badge|emblem|certificate|wallpaper|portrait|painting|drawing|illustration|artwork|graphic|infographic|sketch|mockup|ad|advertisement)";

  if (
    new RegExp(`\\b${mediaNoun}\\b`, "i").test(n) &&
    /\b(banao|bnao|bana\s*do|bana\s*de|bana\s*dein|bana\s*ke\s*do|bna\s*k\s*do|banado|banade|bnado|bna\s*do|banana|banani|banane|banwao|banwa\s*do|tayar\s*karo|taiyar\s*karo|ready\s*karo|generate\s*karo|create\s*karo|design\s*karo|make\s*karo|draw\s*karo|chahiye|de\s*do|dedo|nikal\s*do)\b/i.test(
      n
    )
  ) {
    return true;
  }

  if (
    new RegExp(
      `\\b(generate|create|make|draw|design|paint|render|produce|need|want|build)\\s+(me\\s+)?(a|an|some|the|my|one)?\\s*([a-z0-9'-]+\\s+){0,12}${mediaNoun}\\b`,
      "i"
    ).test(n)
  ) {
    return true;
  }

  if (
    new RegExp(
      `^(?:a\\s+|an\\s+|my\\s+)?(?:[a-z0-9'-]+\\s+){0,3}${mediaNoun}\\s+(?:for|of|about|with|showing|featuring)\\b`,
      "i"
    ).test(n)
  ) {
    return true;
  }

  if (/^(generate|create|draw|paint|design|make)\s+(image|picture|photo|logo|poster|banner|thumbnail|flyer|cover|dp|icon|card)\b/i.test(n)) {
    return true;
  }

  return false;
}

export function isClientVideoIntent(text: string, hasVideoAttachment = false): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) return false;
  if (isMediaNegationOrExplainOnly(trimmed)) return false;

  const n = trimmed.toLowerCase().replace(/[^\w\s'-]/g, " ").replace(/\s+/g, " ").trim();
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
    /\b(create|generate|make|edit|render|trim|cut)\s+(a|an|this|my)?\s*([a-z0-9'-]+\s+){0,4}(video|reel|clip|animation)\b/i.test(n) ||
    /\b(video|reel|clip)\s+(banao|bnao|bana\s*do|edit\s*karo|edit\s*kro|generate\s*karo|create\s*karo|background\s*(?:blur|replace|remove|change|hatao|badlo|lagao))\b/i.test(n)
  );
}

