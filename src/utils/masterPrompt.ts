/**
 * Exact media-intent + advanced master-prompt builder.
 *
 * Goal: every user can write a short, easy prompt (English, Roman Urdu or
 * Urdu) and Omni understands exactly whether they want an image, a video,
 * an image-to-video conversion, an edit, only a written prompt, or chat.
 * The builder keeps the user's original request verbatim as the source of
 * truth, then adds professional structure the media model can follow.
 *
 * Token counts here are pre-flight estimates for the prompt text only.
 * Image/video generation is not billed to the user as text tokens in Omni;
 * the exact provider count, when returned, is usageMetadata. Estimates use
 * ~4 Latin characters/token and denser counting for Urdu/non-Latin script.
 */
export type MasterMedium = "image" | "video";
export type ExactIntentKind =
  | "image"
  | "video"
  | "image-to-video"
  | "edit-image"
  | "prompt-only"
  | "chat";

export interface TokenReport {
  inputTokens: number;
  masterTokens: number;
  addedTokens: number;
  inputWords: number;
  inputCharacters: number;
  /** Human-readable, honest label: this is an estimate, not a bill. */
  label: string;
}

export interface ExactMediaIntent {
  kind: ExactIntentKind;
  medium: MasterMedium | null;
  confidence: "exact" | "likely" | "none";
  reason: string;
}

export interface MasterPromptResult {
  intent: ExactMediaIntent;
  /** The user's words, unchanged. Nothing below may contradict them. */
  originalPrompt: string;
  masterPrompt: string;
  negativePrompt: string;
  aspectRatio: string | null;
  durationSeconds: number | null;
  exactText: string[];
  /** One easy line any user can understand before generating. */
  easySummary: string;
  tokens: TokenReport;
}

const VIDEO_NOUN = /\b(videos?|clips?|reels?|animations?|animate|animated|movies?|films?)\b|ویڈیو|کلپ/i;
const IMAGE_NOUN = /\b(images?|pictures?|photos?|photographs?|posters?|wallpapers?|illustrations?|drawings?|paintings?|logos?|thumbnails?|banners?|icons?|tasveer|tasveerein)\b|تصویر|فوٹو|پوسٹر/i;
const ROMAN_MEDIA = /\b(video|clip)\b/i;
const MAKE_VERB =
  /\b(make|create|generate|draw|paint|sketch|illustrate|design|render|produce|banao|bana|banado|banayein|banadein|banaen|chahiye|convert|turn|transform|animate)\b|بناؤ|بنا|چاہیے|تبدیل/i;
const EXPLAIN_ONLY =
  /^\s*(explain|describe|analy[sz]e|what is|what's|tell me about|samjhao|batao)\b|سمجھاؤ|بتاؤ/i;
const PROMPT_ONLY =
  /\b(write|give|batao|likho|likh)\b[^.]{0,40}\bprompt\b|\bprompt\b[^.]{0,30}\b(likho|likh|do|batao)\b|پرامپٹ لکھ/i;
const EDIT_VERB =
  /\b(edit|change|replace|remove|add|fix|improve|background|color|colour|badlo|hatao|lagao)\b|بدلو|ہٹاؤ|لگاؤ/i;

export function estimatePromptTokens(text: string): number {
  const value = String(text || "");
  if (!value.trim()) return 0;
  let latin = 0;
  let nonLatin = 0;
  let digitsAndPunctuation = 0;
  for (const char of value) {
    if (/\s/.test(char)) continue;
    if (/[A-Za-z]/.test(char)) latin += 1;
    else if (/[\u0600-\u06FF\u0750-\u077F\u4E00-\u9FFF]/.test(char)) nonLatin += 1;
    else digitsAndPunctuation += 1;
  }
  return Math.max(1, Math.ceil(latin / 4 + nonLatin / 2 + digitsAndPunctuation / 2));
}

export function detectExactMediaIntent(
  prompt: string,
  options: { hasImage?: boolean } = {},
): ExactMediaIntent {
  const text = String(prompt || "").trim();
  const lower = text.toLowerCase();
  if (!text) return { kind: "chat", medium: null, confidence: "none", reason: "Empty prompt" };
  const negated = /(?:don't|do not|dont|never|no need to)\s+(?:\w+\s+){0,2}(?:make|create|generate|draw|paint|banao|bana)\b/i.test(text) || /\b(?:image|video|photo|tasveer|poster)\s+(?:mat|nahi|nahin)\b/i.test(text) || /\bmat\s+(?:banao|bana|banana)\b/i.test(text);
  const positiveAfterBut = /\b(?:but|lekin|magar|instead)\b[^.]*\b(?:make|create|generate|draw|paint|banao|bana)\b/i.test(text);
  if (negated && !positiveAfterBut) return { kind: "chat", medium: null, confidence: "exact", reason: "User said not to generate" };
  if (PROMPT_ONLY.test(text) && !/\b(then|phir|aur phir|and then)\b/i.test(text) && !/\b(and|aur)\s+(generate|make|create|draw|banao|bana)\b/i.test(text)) {
    return { kind: "prompt-only", medium: null, confidence: "exact", reason: "User asked for a written prompt only" };
  }
  if (EXPLAIN_ONLY.test(text) && !MAKE_VERB.test(lower.replace(EXPLAIN_ONLY, ""))) {
    return { kind: "chat", medium: null, confidence: "exact", reason: "User asked to explain, not generate" };
  }
  const wantsVideo = VIDEO_NOUN.test(text) || /\bvideo\s+(banao|bana|banado)\b/i.test(text);
  const wantsImage = IMAGE_NOUN.test(text) || /\btasveer\s+(banao|bana|banado)\b/i.test(text);
  const converts = /\b(convert|turn|transform|animate|badlo)\b|تبدیل/i.test(text);
  if (wantsVideo && (wantsImage || options.hasImage) && converts) {
    return { kind: "image-to-video", medium: "video", confidence: "exact", reason: "Image must be converted/animated into a video" };
  }
  const videoIsSubject = wantsImage && !/\b(video|clip|reel|animation)\s+(banao|bana|chahiye)\b/i.test(text) && !/\b(make|create|generate|banao|bana)\s+(\w+\s+){0,3}(video|clip|reel|animation)\b/i.test(text);
  if (wantsVideo && MAKE_VERB.test(text) && !videoIsSubject) {
    return { kind: "video", medium: "video", confidence: "exact", reason: "Explicit video request" };
  }
  if (options.hasImage && EDIT_VERB.test(text) && !wantsVideo) {
    return { kind: "edit-image", medium: "image", confidence: "exact", reason: "Attached image plus an edit instruction" };
  }
  if ((wantsImage || /\b(draw|paint|sketch|illustrate)\b/i.test(text)) && MAKE_VERB.test(text)) {
    return { kind: "image", medium: "image", confidence: "exact", reason: "Explicit image request" };
  }
  return { kind: "chat", medium: null, confidence: "none", reason: "No explicit media-generation request" };
}

function extractAspectRatio(text: string): string | null {
  const match = text.match(/\b(21:9|16:9|9:16|4:5|5:4|4:3|3:4|3:2|2:3|1:1)\b/);
  if (match) return match[1];
  if (/\b(vertical|portrait mode|portrait orientation|reel|shorts|instagram story|whatsapp status|mobile wallpaper)\b/i.test(text)) return "9:16";
  if (/\b(widescreen|landscape mode|landscape orientation|youtube)\b/i.test(text)) return "16:9";
  if (/\b(square|profile picture|dp)\b/i.test(text)) return "1:1";
  return null;
}

function extractDurationSeconds(text: string): number | null {
  const match = text.match(/\b(\d{1,3})\s*(seconds?|secs?|s|second|secand)\b/i);
  const minutes = text.match(/\b(\d{1,2})\s*(minutes?|mins?)\b/i);
  if (!match && minutes) return Math.min(Number(minutes[1]) * 60, 60);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? Math.min(value, 60) : null;
}

function extractExactText(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/["“]([^"”]{1,120})["”]/g)) found.push(match[1]);
  for (const match of text.matchAll(/'([^']{2,120})'/g)) found.push(match[1]);
  return [...new Set(found)];
}

export function buildMasterPrompt(
  prompt: string,
  options: { hasImage?: boolean; medium?: MasterMedium } = {},
): MasterPromptResult {
  const originalPrompt = String(prompt || "").trim();
  const detected = detectExactMediaIntent(originalPrompt, options);
  const medium: MasterMedium =
    options.medium || detected.medium || "image";
  const aspectRatio = extractAspectRatio(originalPrompt);
  const durationSeconds = medium === "video" ? extractDurationSeconds(originalPrompt) : null;
  const exactText = extractExactText(originalPrompt);
  const negativeParts = ["no extra limbs or fingers", "no distorted face", "nothing that contradicts the original request"];
  if (!/\b(crowd|people|group|family|friends|bheed|log)\b/i.test(originalPrompt)) negativeParts.push("no extra people");
  if (!/\b(watermark|logo)\b/i.test(originalPrompt)) negativeParts.push("no watermark");
  if (!/\b(text|graffiti|sign|poster|banner|likha)\b/i.test(originalPrompt)) negativeParts.push("no random text");
  if (!/\b(blur|blurry|bokeh|dhundla)\b/i.test(originalPrompt)) negativeParts.push("no blurry subject");
  if (!/\b(collage|duplicate|duplicated|mirror|reflection)\b/i.test(originalPrompt)) negativeParts.push("no duplicated objects");
  const negativePrompt = negativeParts.join(", ");
  const shared = [
    "MASTER PROMPT — follow the original request exactly; do not change its subject, count, identity, language, or meaning.",
    `Original user request (source of truth): ${originalPrompt}`,
    "Subject and action: exactly as requested, clearly readable at first glance.",
    "Composition: one clear focal subject, balanced framing, clean background unless the user asked for a detailed scene.",
    "Style and quality: use the style the user named; if none was named, choose polished, natural, high-detail realism.",
    "Lighting and colour: intentional, flattering light; coherent colours; no accidental overexposure.",
    aspectRatio ? `Aspect ratio: ${aspectRatio}.` : "Aspect ratio: choose the natural ratio for the requested use.",
    exactText.length
      ? `Exact visible text, spelled character-for-character: ${exactText.map((t) => JSON.stringify(t)).join(", ")}. No other text.`
      : "Visible text: none unless the original request explicitly asks for text.",
  ];
  const mediumLines =
    medium === "video"
      ? [
          "Motion: one continuous, physically believable action with a clear beginning, middle, and end; keep the same subject and scene throughout.",
          "Camera: smooth, motivated movement only (slow push-in, gentle pan, or locked shot as the scene needs); no sudden cuts or morphing.",
          durationSeconds
            ? `Duration: about ${durationSeconds} seconds.`
            : "Duration: one short, complete clip.",
          detected.kind === "image-to-video"
            ? "Source image: preserve its subject, identity, colours, and composition; animate it, do not replace it with a different scene."
            : "Continuity: consistent face, clothes, objects, lighting, and background in every frame.",
        ]
      : [
          "Detail: sharp focus on the subject, correct anatomy and proportions, realistic materials and shadows.",
          detected.kind === "edit-image"
            ? "Edit rule: change only what the user asked to change; keep everything else in the attached image the same."
            : "Uniqueness: one finished image, not a collage or contact sheet, unless requested.",
        ];
  const masterPrompt = [...shared, ...mediumLines, `Avoid: ${negativePrompt}.`].join("\n");
  const inputTokens = estimatePromptTokens(originalPrompt);
  const masterTokens = estimatePromptTokens(masterPrompt);
  const tokens: TokenReport = {
    inputTokens,
    masterTokens,
    addedTokens: Math.max(0, masterTokens - inputTokens),
    inputWords: originalPrompt ? originalPrompt.split(/\s+/).length : 0,
    inputCharacters: originalPrompt.length,
    label: `Prompt ~${inputTokens} tokens; advanced master prompt ~${masterTokens} tokens (estimate)`,
  };
  const easySummary =
    detected.kind === "chat" || detected.kind === "prompt-only"
      ? `Omni understood this as ${detected.kind === "chat" ? "chat" : "a written-prompt request"} — no image/video will be generated. ${tokens.label}.`
      : `Omni understood: make ${detected.kind === "image-to-video" ? "a video from the image" : detected.kind === "edit-image" ? "an edited image" : `a ${medium}`}${aspectRatio ? ` (${aspectRatio})` : ""}${durationSeconds ? `, about ${durationSeconds}s` : ""}. ${tokens.label}.`;
  return {
    intent: detected,
    originalPrompt,
    masterPrompt,
    negativePrompt,
    aspectRatio,
    durationSeconds,
    exactText,
    easySummary,
    tokens,
  };
}
