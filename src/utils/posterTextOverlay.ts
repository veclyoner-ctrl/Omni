// Deterministic 1080x1350 professional poster renderer.
// Image models truncate and misspell poster text, so for posters we ask
// Gemini for a text-free background artwork only (never a free fallback),
// and draw 100% of the user's exact text and graphic layout on canvas.

import {
  hasNoLogoDirective,
  hasNoTextDirective,
} from "./imagePromptEnricher.ts";
import {
  applyGenderCorrection, buildGenderLockClause, translateRomanUrduVisualCommand,
  type PosterTextPosition,
} from "./romanUrduVisualTranslator.ts";

export const POSTER_BACKGROUND_MARKER = "POSTER_BACKGROUND_ONLY_NO_TEXT";

export const POSTER_CANVAS_WIDTH = 1080;
export const POSTER_CANVAS_HEIGHT = 1350;

export interface PosterPalette {
  bgDeep: string;
  bgMid: string;
  bgAccent: string;
  cardBg: string;
  yellow: string;
  red: string;
  cyan: string;
  white: string;
  muted: string;
}

export interface PosterFields {
  brand?: string;
  tagline?: string;
  headline?: string;
  ribbon?: string;
  subtitle?: string;
  checklist: string[];
  toolsHeading?: string;
  tools: string[];
  durationLabel?: string;
  duration?: string;
  cta?: string;
  contactLabel?: string;
  contact?: string;
  addressLabel?: string;
  address?: string;
  whatsappLabel?: string;
  whatsapp?: string;
  extraLines: string[];
  palette: PosterPalette;
  hasPsSplash: boolean;
  isFastFood: boolean;
  isPizzaPress?: boolean;
  isStructuredAcademy: boolean;
  isLogoWithBrandText?: boolean; isLandscapeHeading?: boolean;
  backgroundColor?: string | null;
  isLightBackground?: boolean;
  textPosition?: PosterTextPosition | null;
  exclusions?: string[];
  translatedVisualPrompt?: string;
}

export interface PosterTextPlan {
  lines: string[];
  fields: PosterFields;
  backgroundPrompt: string;
}

const POSTER_WORDS =
  /\b(poster|banner|flyer|thumbnail|certificate|invitation|cover art|book cover|brochure|ad\s+poster)\b|پوسٹر/i;

const GENERIC_LABEL_RE =
  /^\s*(?:title|heading|headline|subheading|subtitle|sub|text|date|time|venue|location|details|contact|phone|whatsapp|mobile|tel|address|brand|company|business|academy|institute|school|tagline|slogan|ribbon|course|offer|checklist|features|points|highlights|benefits|tools(?:\s+you\s+will\s+learn)?|duration|cta|likho|likhna(?: hai)?|write|order)\s*[:\-]\s*(.+)$/i;

const KNOWN_KEY_PATTERN =
  "(?:Heading|Theme|Items|Products|Item|Product|Contact WhatsApp|Brand|Company\\s*\\/\\s*business\\s*name|Company\\s*name|Business\\s*name|Company|Business|Academy|Institute|School|Restaurant|Naam|Tagline|Slogan|Motto|Headline|Main\\s*title|Title|Heading|Ribbon|Course\\s*line|Badge|Offer|Subheading|Subtitle|Sub-heading|Sub|Checklist|Features|Points|Highlights|Benefits|Details|TOOLS\\s+YOU\\s+WILL\\s+LEARN|Tools|Software|Skills|Course\\s+duration|DURATION|Duration|Length|CTA|Action|Button|CONTACT|Contact|Phone|WhatsApp|Mobile|Tel|Call|Order|ADDRESS|Address|Location|Venue|Date|Time|Colors?|Colours?|Theme|Style|Font|Ratio|Size)";

const PHONE_RE = /(?:\+92[-\s]?|0)3\d{2}[-\s]?\d{7}\b|\+?\d{1,3}[-\s]?\d{3,4}[-\s]?\d{6,8}\b/;

const CTA_ONLY_RE =
  /^(?:Join\s+Now|Enroll\s+Now|Register\s+Now|Apply\s+Now|Order\s+Now|Book\s+Now|Call\s+Now|Visit\s+Us)[!.]?$/i;

const STYLE_OR_INSTRUCTION_LINE_RE =
  /^(?:colors?|colours?|theme|style|font(?:\s+style)?|ratio|size|background|layout|mood|palette|design\s+theme|no\s+watermark|no\s+extra|sirf\s+exact|ab\s+poster|note\s*:|make\s+it|use\s+colors?|with\s+(?:a\s+)?ps\b|ps\s*(?:paint\s*)?splash|paint\s+splash|keep\s+it|high\s+resolution|clean\s+layout)\b/i;

const INTRO_INSTRUCTION_LINE_RE =
  /^(?:create|make|generate|design|build|draw|please|plz|pls|banao|bana\s*do|aik|ek|mujhe|mujha|i\s+want|i\s+need)\b.*(?:\b(?:poster|image|banner|flyer|thumbnail|design|text|exactly|following)\b.*:?$|:+$)/i;

const DEFAULT_NAVY_PALETTE: PosterPalette = {
  bgDeep: "#061229",
  bgMid: "#0c2552",
  bgAccent: "#163d7a",
  cardBg: "rgba(5, 16, 38, 0.88)",
  yellow: "#FACC15",
  red: "#DC2626",
  cyan: "#31A8FF",
  white: "#FFFFFF",
  muted: "#E2E8F0",
};

const FAST_FOOD_PALETTE: PosterPalette = {
  bgDeep: "#240404",
  bgMid: "#5c0b0b",
  bgAccent: "#a31212",
  cardBg: "rgba(32, 6, 6, 0.90)",
  yellow: "#FACC15",
  red: "#DC2626",
  cyan: "#FB923C",
  white: "#FFFFFF",
  muted: "#FEF3C7",
};

const LIGHT_WHITE_PALETTE: PosterPalette = {
  bgDeep: "#FFFFFF",
  bgMid: "#FFFFFF",
  bgAccent: "#F8FAFC",
  cardBg: "rgba(255, 255, 255, 0.94)",
  yellow: "#111827",
  red: "#DC2626",
  cyan: "#1F2937",
  white: "#111827",
  muted: "#374151",
};

const FAST_FOOD_RE =
  /\b(fast\s*food|burgers?|pizzas?|fries|french\s*fries|combo(?:\s+deal)?|shawarma|biryani|wraps?|sandwiches?|nuggets|wings|tacos?|hot\s*dogs?|zinger|broast|crispy\s+chicken|meal\s+deal|food\s+deal|food\s+poster)\b/i;

const EXACT_TEXT_DIRECTIVE_RE =
  /\b(?:exact(?:ly)?\s+this\s+text|with\s+exact(?:ly)?\s+text|following\s+text|sirf\s+exact\s+text|text\s+sirf|sirf\s+text)\b/i;

function clean(value: string): string {
  return value
    .trim()
    .replace(/^["“”'`]+|["“”'`]+$/g, "")
    .replace(/[.;,]+$/g, (m) => (/\d$/.test(value.trim()) ? m : ""))
    .trim();
}

function cleanStrict(value: string): string {
  return value
    .trim()
    .replace(/^["“”'`•\-*✓✔]+\s*/, "")
    .replace(/["“”'`]+$/g, "")
    .replace(/[,.;:]+$/g, "")
    .trim();
}

function isInstructionOrStyleLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (STYLE_OR_INSTRUCTION_LINE_RE.test(trimmed)) return true;
  if (INTRO_INSTRUCTION_LINE_RE.test(trimmed)) return true;
  if (/^(?:exactly\s+this\s+text|with\s+exact(?:ly)?\s+this\s+text|exact\s+text)\s*:?$/i.test(trimmed)) {
    return true;
  }
  if (/\b(?:with\s+(?:a\s+)?ps\s+paint\s+splash|no\s+watermark|no\s+gibberish|do\s+not\s+invent|ab\s+poster\s+generate)\b/i.test(trimmed)) {
    return true;
  }
  return false;
}

function resolvePalette(raw: string): PosterPalette {
  const lower = raw.toLowerCase();
  if (/dark\s*red|maroon|crimson|burgundy/.test(lower) && !/\bnavy\b/.test(lower)) {
    return {
      bgDeep: "#1c0507",
      bgMid: "#3b0a10",
      bgAccent: "#6b111c",
      cardBg: "rgba(26, 5, 8, 0.88)",
      yellow: "#FACC15",
      red: "#EF4444",
      cyan: "#F59E0B",
      white: "#FFFFFF",
      muted: "#FDE8E8",
    };
  }
  if (/\bemerald\b|\bgreen\b|\bteal\b|\bturquoise\b|\bcyan\b/.test(lower) && !/\bnavy\b/.test(lower)) {
    return {
      bgDeep: "#041c14",
      bgMid: "#093828",
      bgAccent: "#0f5c41",
      cardBg: "rgba(4, 24, 17, 0.88)",
      yellow: "#FACC15",
      red: "#D97706",
      cyan: "#34D399",
      white: "#FFFFFF",
      muted: "#D1FAE5",
    };
  }
  if (/\bpurple\b|\bviolet\b/.test(lower) && !/\bnavy\b|\bred\b/.test(lower)) {
    return {
      bgDeep: "#120624",
      bgMid: "#240d4a",
      bgAccent: "#3b1775",
      cardBg: "rgba(18, 6, 36, 0.88)",
      yellow: "#FACC15",
      red: "#F43F5E",
      cyan: "#A78BFA",
      white: "#FFFFFF",
      muted: "#EDE9FE",
    };
  }
  if (
    /\b(safed|sufaid|chitta|plain\s+white|white\s+background|cream\s+background|ivory\s+background|light\s+background)\b|سفید/i.test(
      raw
    ) &&
    !/\b(navy|dark\s+background|black\s+background|kala\s+background)\b/i.test(lower)
  ) {
    return { ...LIGHT_WHITE_PALETTE };
  }
  if (FAST_FOOD_RE.test(raw) && !/\bnavy\b|\bblue\b/.test(lower)) {
    return { ...FAST_FOOD_PALETTE };
  }
  return { ...DEFAULT_NAVY_PALETTE };
}

/**
 * Strips trailing directive lines/clauses (Join Now, Colors..., Call us at...,
 * Ab poster...) whether separated by a newline OR a period.
 */
function stripTrailingPromptDirectives(value: string): string {  value = value.replace(/,?\s*\bbackground\s+(?:mein|main|me|par)?\b.*$/i, "");
  // Always keep only the first line for single-line labelled fields in multiline prompts
  const firstLine = value.split(/\r?\n/)[0] || value;
  return firstLine
    .replace(/\.\s*(?:Join\s+Now|Enroll\s+Now|Register\s+Now|Apply\s+Now|Order\s+Now|Book\s+Now|Call\s+Now|Visit\s+Us)\b.*$/i, "")
    .replace(/\s+(?:Join\s+Now|Enroll\s+Now|Register\s+Now|Apply\s+Now|Order\s+Now|Book\s+Now)\s*[!.]?$/i, "")
    .replace(/\.\s*(?:Call(?:\s+us)?(?:\s+at)?|Contact(?:\s+us)?(?:\s+at)?|WhatsApp(?:\s+us)?(?:\s+at)?)\s*(?:\+?\d[\d\s\-]{7,}).*$/i, "")
    .replace(/\.\s*(?:Colors?|Colours?|Theme|Style|Font|Ratio|Size|With\s+a?\s*Ps|Ps\s+paint\s+splash|Ab\s+poster|No\s+watermark)\b.*$/i, "")
    .replace(/[,.;:]+$/g, "")
    .trim();
}

/**
 * Splits a prompt into labelled key/value segments whether separated by
 * newlines, semicolons, or periods on a single line.
 */
function parseStructuredSegments(raw: string): Array<{ key: string; value: string }> {
  const re = new RegExp(`(?:^|[\\n;.]|\\s+)\\s*(${KNOWN_KEY_PATTERN})\\s*:\\s*`, "gi");
  const matches: Array<{ key: string; start: number; valueStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    matches.push({
      key: m[1].trim().toLowerCase().replace(/\s+/g, " "),
      start: m.index,
      valueStart: re.lastIndex,
    });
  }

  const segments: Array<{ key: string; value: string }> = [];
  for (let i = 0; i < matches.length; i++) {
    const end = i + 1 < matches.length ? matches[i + 1].start : raw.length;
    const rawVal = raw.slice(matches[i].valueStart, end).trim();
    const cleaned = rawVal.replace(/\s+\d+\)\s*$/, "").replace(/^[.;\s]+/, "").replace(/[;\s]+$/, "").trim();
    if (cleaned) {
      segments.push({ key: matches[i].key, value: cleaned });
    }
  }
  return segments;
}

function splitChecklistValue(value: string): string[] {
  const stripped = cleanStrict(value);
  if (/[\/|•,]/.test(stripped)) {
    return stripped
      .split(/\s*[\/|•,]\s*/)
      .map((s) => cleanStrict(s))
      .filter((s) => s.length >= 2 && !/\b(theme|colou?r|style)\b/i.test(s));
  }
  return [stripped].filter((s) => s.length >= 2);
}

function splitToolsValue(value: string): { tools: string[]; note?: string } {
  // Strip any trailing lines first so Colors/Duration never leak into tools
  const firstLine = value.split(/\r?\n/)[0] || value;
  const [mainPart, notePart] = firstLine.split(/\s+[—–]\s+|\s+--\s+/);
  const cleanedMain = cleanStrict(mainPart || firstLine)
    .replace(/\bcolors?\b.*$/i, "")
    .replace(/\bcolours?\b.*$/i, "")
    .trim();
  const tools = cleanedMain
    .split(/\s*,\s*|\s*\/\s*|\s*\+\s*/)
    .map((t) => cleanStrict(t))
    .filter((t) => t.length >= 2 && !/^and$/i.test(t));
  return { tools, note: notePart };
}

function extractStandaloneCta(raw: string): string | undefined {
  const lines = raw.split(/\r?\n/).map((l) => l.trim());
  for (const line of lines) {
    if (CTA_ONLY_RE.test(line)) {
      return line.replace(/[.!]+$/g, "").trim();
    }
  }
  const match = raw.match(
    /(?:^|[.\n;]\s*)(Join\s+Now|Enroll\s+Now|Register\s+Now|Apply\s+Now|Order\s+Now|Book\s+Now|Call\s+Now|Visit\s+Us)(?=[.\n;!]|$)/i
  );
  return match?.[1]?.trim();
}

function isLabelledPosterLine(line: string): boolean {
  const re = new RegExp(`^\\s*${KNOWN_KEY_PATTERN}\\s*:`, "i");
  return re.test(line.trim());
}

/**
 * Extracts unlabelled poster copy lines in exact order, skipping:
 * - intro instruction lines ("Create a professional poster image with exactly this text:")
 * - labelled lines (already parsed into fields)
 * - standalone CTAs ("Join Now")
 * - style/color/watermark directive lines ("Colors navy, yellow, red, white with Ps paint splash.")
 */
function extractUnlabelledCopyLines(raw: string, fields: PosterFields): string[] {
  const rawLines = raw.split(/\r?\n/);
  if (rawLines.length < 3) return [];

  const result: string[] = [];
  const seenLower = new Set<string>();
  const alreadyUsed = [
    fields.brand,
    fields.tagline,
    fields.headline,
    fields.ribbon,
    fields.subtitle,
    fields.duration,
    fields.cta,
    fields.contact,
    fields.address,
    ...fields.checklist,
    ...fields.tools,
  ]
    .filter(Boolean)
    .map((s) => String(s).trim().toLowerCase());
  alreadyUsed.forEach((s) => seenLower.add(s));

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (isLabelledPosterLine(trimmed)) continue;
    if (CTA_ONLY_RE.test(trimmed)) continue;
    if (isInstructionOrStyleLine(trimmed)) continue;
    // Skip pure phone number lines if already captured as contact
    if (fields.contact && trimmed.replace(/[\s\-]/g, "") === fields.contact.replace(/[\s\-]/g, "")) {
      continue;
    }
    // Strip leading bullets/quotes only, preserve exact words and casing
    const cleanedLine = cleanStrict(trimmed);
    if (cleanedLine.length < 2) continue;
    const lower = cleanedLine.toLowerCase();
    if (seenLower.has(lower)) continue;
    seenLower.add(lower);
    result.push(cleanedLine);
  }
  return result;
}

export function extractPosterDetails(prompt: string): PosterTextPlan | null {
  return extractPosterTextPlan(prompt);
}

export function extractPosterTextPlan(prompt: string): PosterTextPlan | null {
  const raw = String(prompt || "").split(/\bIMPORTANT base image\b|\bMaster prompt rules\b|\bRegenerate as a PROFESSIONAL\b|\bUser feedback:/i)[0].replace(/\bDone,?\s*ab poster bana kar do\.?/gi, "").trim().replace(/\bheading\s+(?!:|large\b|at\b)/gi, "Heading: ").replace(/\btheme\s+(?!:)/gi, "Theme: ").replace(/\bitems\s+(?!:)/gi, "Items: ").replace(/\bproducts\s+(?!:)/gi, "Products: ").replace(/\blocation\s+(?!:)/gi, "Location: ").replace(/\bcontact\s+(?!:)/gi, "Contact: ");
  if (!raw) return null;

  // HARD RULE: If the user asks for no text ("no text", "bina text", "text nahi", etc.),
  // NEVER create a text overlay plan or invent any text.
  const isLandscapeHeading = /\b(thumbnails?|banners?)\b/i.test(raw) && !/\bposters?\b/i.test(raw); if (!isLandscapeHeading && hasNoTextDirective(raw) && !/\b(?:Heading|Items|Products|Location|Contact WhatsApp)\s*:/i.test(raw)) return null;

  const segments = parseStructuredSegments(raw);
  const hasAllFivePizzaPressItems =
    /\bpizza\b/i.test(raw) &&
    /\bburger\b/i.test(raw) &&
    /\bfries\b/i.test(raw) &&
    /\bshawarma\b/i.test(raw) &&
    /\b(?:cold\s*drink|drink|soda|cola|beverage)\b/i.test(raw);
  const isPizzaPress = /\bpizza\s*press\b/i.test(raw) || hasAllFivePizzaPressItems;
  const isFastFood = isPizzaPress || FAST_FOOD_RE.test(raw);
  const fields: PosterFields = {
    checklist: [],
    tools: [],
    extraLines: [],
    palette: resolvePalette(raw), isLandscapeHeading,
    hasPsSplash: /\bps\s*(?:paint\s*)?splash\b|\bpaint\s*splash\b|\bphotoshop\b|\bgraphic\s+design/i.test(raw),
    isFastFood,
    isPizzaPress,
    isStructuredAcademy: false,
  };

  let structuredFieldCount = 0;

  for (const seg of segments) {
    const k = seg.key;
    // For checklist, allow multiline slashes/bullets across lines if no style line follows;
    // for all other fields keep strictly clean line without leaking into Join Now / Colors.
    const rawVal =
      k === "items" || k === "products" || k === "item" || k === "product" || k === "checklist" || k === "features" || k === "points" || k === "highlights" || k === "benefits"
        ? seg.value
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l && !isInstructionOrStyleLine(l) && !CTA_ONLY_RE.test(l))
            .join(" / ")
        : stripTrailingPromptDirectives(seg.value);
    const val = cleanStrict(rawVal);
    if (!val) continue;

    if (
      k === "brand" ||
      k === "company" ||
      k === "company name" ||
      k === "business" ||
      k === "business name" ||
      k === "company / business name" ||
      k === "academy" ||
      k === "institute" ||
      k === "school" ||
      k === "restaurant" ||
      k === "naam"
    ) {
      fields.brand = val;
      structuredFieldCount++;
    } else if (k === "tagline" || k === "slogan" || k === "motto") {
      fields.tagline = val;
      structuredFieldCount++;
    } else if (k === "headline" || k === "title" || k === "heading" || k === "main title") {
      fields.headline = val.split(",")[0].trim();
      structuredFieldCount++;
    } else if (k === "ribbon" || k === "course line" || k === "badge" || k === "offer") {
      fields.ribbon = val;
      structuredFieldCount++;
    } else if (k === "sub" || k === "subtitle" || k === "subheading" || k === "sub-heading") {
      fields.subtitle = val;
      structuredFieldCount++;
    } else if (
      k === "items" || k === "products" || k === "item" || k === "product" || k === "checklist" ||
      k === "features" ||
      k === "points" ||
      k === "highlights" ||
      k === "benefits"
    ) {
      const items = splitChecklistValue(rawVal);
      for (const item of items) {
        if (!isInstructionOrStyleLine(item) && !fields.checklist.includes(item)) {
          fields.checklist.push(item.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()));
        }
      }
      structuredFieldCount++;
    } else if (k === "details") {
      if (/[\/|•]/.test(rawVal)) {
        const items = splitChecklistValue(rawVal);
        for (const item of items) {
          if (!isInstructionOrStyleLine(item) && !fields.checklist.includes(item)) {
            fields.checklist.push(item.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()));
          }
        }
      } else {
        fields.extraLines.push(val);
      }
      structuredFieldCount++;
    } else if (k === "tools you will learn" || k === "tools" || k === "software" || k === "skills") {
      const parsedTools = splitToolsValue(seg.value);
      fields.toolsHeading = "TOOLS YOU WILL LEARN";
      for (const tool of parsedTools.tools) {
        if (!fields.tools.includes(tool)) fields.tools.push(tool);
      }
      if (parsedTools.note && /\b(ps|photoshop|ai)\b/i.test(parsedTools.note)) {
        fields.hasPsSplash = true;
      }
      structuredFieldCount++;
    } else if (k === "duration" || k === "course duration" || k === "length") {
      fields.durationLabel = "DURATION";
      // Double-ensure Join Now / CTA words can never appear in duration
      fields.duration = val
        .replace(/\b(?:Join\s+Now|Enroll\s+Now|Register\s+Now|Apply\s+Now|Order\s+Now|Book\s+Now)\b.*$/i, "")
        .trim();
      structuredFieldCount++;
    } else if (k === "cta" || k === "action" || k === "button") {
      fields.cta = val;
      structuredFieldCount++;
    } else if (k === "whatsapp" || k === "contact whatsapp") {
      const lowerVal = val.toLowerCase();
      if (!/^(?:contact|location|address|venue|whatsapp|icons?|and|footer|none|n\/a)$/i.test(lowerVal)) {
        fields.whatsappLabel = "WHATSAPP";
        const phoneHit = rawVal.match(PHONE_RE);
        fields.whatsapp = phoneHit ? phoneHit[0].trim() : val;
        structuredFieldCount++;
      }
    } else if (
      k === "contact" ||
      k === "phone" ||
      k === "mobile" ||
      k === "tel" ||
      k === "call" ||
      k === "order"
    ) {
      const lowerVal = val.toLowerCase();
      if (!/^(?:contact|location|address|venue|whatsapp|icons?|and|footer|none|n\/a)$/i.test(lowerVal)) {
        fields.contactLabel = "CONTACT";
        const phoneHit = rawVal.match(PHONE_RE);
        fields.contact = phoneHit ? phoneHit[0].trim() : val;
        structuredFieldCount++;
      }
    } else if (k === "address" || k === "location" || k === "venue") {
      const lowerVal = val.toLowerCase();
      if (!/^(?:contact|location|address|venue|whatsapp|icons?|and|footer|none|n\/a)$/i.test(lowerVal)) {
        fields.addressLabel =
          k === "location" ? "LOCATION" : k === "venue" ? "VENUE" : "ADDRESS";
        // Double-ensure Colors/style/footer key words never leak into address
        const cleanAddr = val
          .replace(/\s*(?:Colors?|Colours?|Theme|Style|Font|Ratio|Size|WhatsApp|Contact)\b.*$/i, "")
          .replace(/[,.;]+$/g, "")
          .trim();
        if (cleanAddr && !/^(?:contact|location|address|whatsapp|icons?|and|footer)$/i.test(cleanAddr)) {
          fields.address = cleanAddr;
          structuredFieldCount++;
        }
      }
    } else if (k === "date" || k === "time") {
      fields.extraLines.push(val);
      structuredFieldCount++;
    } else if (k === "color" || k === "colors" || k === "colour" || k === "colours" || k === "theme") {
      fields.palette = resolvePalette(`${rawVal} ${raw}`);
      if (/\bps\b|\bsplash\b/i.test(rawVal)) fields.hasPsSplash = true;
    }
  }

  // Parse inline un-colonized WhatsApp / Contact / Location values when provided
  if (!fields.whatsapp) {
    const waInline = raw.match(
      /\bwhatsapp(?:\s+number|\s+no\.?)?\s*(?:is|=|-)?\s*(\+?\d[\d\s\-]{6,18}\d)\b/i
    );
    if (waInline?.[1]) {
      fields.whatsappLabel = "WHATSAPP";
      fields.whatsapp = waInline[1].trim();
      structuredFieldCount++;
    }
  }
  if (!fields.contact) {
    const contactInline = raw.match(
      /\b(?:contact|phone|mobile|tel|call)(?:\s+number|\s+no\.?)?\s*(?:is|=|-)?\s*(\+?\d[\d\s\-]{6,18}\d)\b/i
    );
    if (contactInline?.[1]) {
      fields.contactLabel = "CONTACT";
      fields.contact = contactInline[1].trim();
      structuredFieldCount++;
    }
  }
  if (!fields.address) {
    const locInline = raw.match(
      /\b(?:location|address|venue)\s*(?:is|=|-)\s*([^,\n;]{3,80}?)(?=\s*(?:[,;\n]|whatsapp\b|contact\b|phone\b|$))/i
    );
    const locCandidate = (locInline?.[1] || "").replace(/[.,;]+$/g, "").trim();
    if (
      locCandidate &&
      !/^(?:icons?|footer|bottom|bar|and|whatsapp|contact|here|below)$/i.test(locCandidate)
    ) {
      fields.addressLabel = /\blocation\b/i.test(raw) ? "LOCATION" : "ADDRESS";
      fields.address = locCandidate;
      structuredFieldCount++;
    }
  }

  // Fallback standalone CTA & phone detection (do not copy WhatsApp-only number into Contact)
  if (!fields.cta) {
    fields.cta = extractStandaloneCta(raw);
  }
  if (!fields.contact) {
    const phoneMatch = raw.match(PHONE_RE);
    const candidatePhone = phoneMatch?.[0]?.trim() || "";
    if (
      candidatePhone &&
      (!fields.whatsapp ||
        candidatePhone.replace(/[\s\-]/g, "") !== fields.whatsapp.replace(/[\s\-]/g, ""))
    ) {
      fields.contactLabel = "CONTACT";
      fields.contact = candidatePhone;
    }
  }

  if (isPizzaPress && !fields.brand) {
    const ppMatch = raw.match(/\b(pizza\s*press)\b/i);
    if (ppMatch?.[1]) {
      fields.brand = ppMatch[1].trim();
    } else {
      fields.brand = "Pizza Press";
    }
  }

  if (fields.whatsapp && !fields.contact) { fields.contact = fields.whatsapp; fields.contactLabel = "WHATSAPP"; }  // Populate unlabelled multiline poster copy lines (brand, tagline, headline, ribbon, sub, checklist)
  const unlabelled = extractUnlabelledCopyLines(raw, fields);
  const hasAnyTopField = Boolean(
    fields.brand || fields.tagline || fields.headline || fields.ribbon || fields.subtitle
  );

  const hasPosterWord = POSTER_WORDS.test(raw);
  const hasLogoWord =
    !hasNoLogoDirective(raw) &&
    /\b(logos?|monograms?|emblems?|brand\s*marks?)\b|لوگو/i.test(raw);
  const hasExactTextDirective = EXACT_TEXT_DIRECTIVE_RE.test(raw);
  const hasStructuredTail = Boolean(
    fields.tools.length > 0 || fields.duration || fields.contact || fields.address || fields.whatsapp
  );
  const isShortPromoPoster =
    hasPosterWord && (Boolean(fields.cta) || hasExactTextDirective || isFastFood);

  if (unlabelled.length > 0 && !hasAnyTopField) {
    if (unlabelled.length >= 6) {
      // Full structured academy / course poster:
      // 0: brand, 1: tagline, 2: headline, 3: ribbon, 4: subtitle, 5+: checklist
      fields.brand = unlabelled[0];
      fields.tagline = unlabelled[1];
      fields.headline = unlabelled[2];
      fields.ribbon = unlabelled[3];
      fields.subtitle = unlabelled[4];
      for (const item of unlabelled.slice(5)) {
        if (!fields.checklist.includes(item)) fields.checklist.push(item.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()));
      }
      structuredFieldCount += 5;
    } else if (unlabelled.length === 5) {
      fields.brand = unlabelled[0];
      fields.headline = unlabelled[1];
      fields.ribbon = unlabelled[2];
      fields.subtitle = unlabelled[3];
      fields.checklist.push(unlabelled[4]);
      structuredFieldCount += 4;
    } else if (unlabelled.length === 4) {
      fields.brand = unlabelled[0];
      fields.headline = unlabelled[1];
      fields.ribbon = unlabelled[2];
      fields.subtitle = unlabelled[3];
      structuredFieldCount += 4;
    } else if (unlabelled.length === 3 && (hasStructuredTail || isShortPromoPoster)) {
      fields.headline = unlabelled[0];
      fields.ribbon = unlabelled[1];
      fields.subtitle = unlabelled[2];
      structuredFieldCount += 3;
    } else if (unlabelled.length === 2 && (hasStructuredTail || isShortPromoPoster)) {
      fields.headline = unlabelled[0];
      if (isShortPromoPoster && !hasStructuredTail) {
        fields.ribbon = unlabelled[1];
      } else {
        fields.subtitle = unlabelled[1];
      }
      structuredFieldCount += 2;
    } else if (unlabelled.length === 1 && (hasStructuredTail || isShortPromoPoster)) {
      fields.headline = unlabelled[0];
      structuredFieldCount += 1;
    }
  } else if (unlabelled.length > 0) {
    // If some top fields were labelled and extra unlabelled lines remain, fill missing slots in order
    let idx = 0;
    if (!fields.brand && unlabelled[idx] && unlabelled.length >= 3) fields.brand = unlabelled[idx++];
    if (!fields.tagline && unlabelled[idx] && unlabelled.length - idx >= 3) fields.tagline = unlabelled[idx++];
    if (!fields.headline && unlabelled[idx]) fields.headline = unlabelled[idx++];
    if (!fields.ribbon && unlabelled[idx] && fields.checklist.length === 0 && unlabelled.length - idx >= 2) {
      fields.ribbon = unlabelled[idx++];
    }
    if (!fields.subtitle && unlabelled[idx] && unlabelled.length - idx >= 2) {
      fields.subtitle = unlabelled[idx++];
    }
    for (; idx < unlabelled.length; idx++) {
      if (!fields.checklist.includes(unlabelled[idx])) fields.checklist.push(unlabelled[idx]);
    }
  }

  const earlyQuotedMatchCount = Array.from(raw.matchAll(/["“]([^"”\n]{2,})["”]/g)).length;
  const isLogoWithBrandCandidate = Boolean(
    hasLogoWord && !hasPosterWord && (fields.brand || fields.headline || earlyQuotedMatchCount === 1)
  );

  const hasRichStructure = (isLandscapeHeading && Boolean(fields.headline)) ||
    isPizzaPress ||
    isLogoWithBrandCandidate ||
    structuredFieldCount >= 2 ||
    Boolean(fields.brand && (fields.headline || fields.ribbon || fields.checklist.length > 0)) ||
    Boolean(fields.tools.length > 0 && (fields.duration || fields.contact || fields.headline)) ||
    Boolean(hasExactTextDirective && (fields.headline || fields.ribbon || fields.cta));

  if (!hasPosterWord && !hasRichStructure) return null;

  // Build exact deduplicated `lines` array in visual top-to-bottom order
  const lines: string[] = [];
  const pushLine = (value: string) => {
    const line = clean(value);
    if (line.length < 2) return;
    if (isInstructionOrStyleLine(line)) return;
    if (!lines.some((existing) => existing.toLowerCase() === line.toLowerCase())) {
      lines.push(line);
    }
  };

  // Quoted / semicolon-labelled compatibility for event posters like FAIR 2027
  const quotedOrSemicolonLabels: string[] = [];
  const pushOrdered = (value: string) => {
    const line = clean(value);
    if (line.length >= 2 && !isInstructionOrStyleLine(line) && !quotedOrSemicolonLabels.includes(line)) {
      quotedOrSemicolonLabels.push(line);
    }
  };
  for (const match of raw.matchAll(/["“]([^"”\n]{2,})["”]/g)) pushOrdered(match[1]);
  for (const part of raw.split(/[\n;]+/)) {
    const labelled = part.match(GENERIC_LABEL_RE);
    if (labelled) pushOrdered(labelled[1]);
  }

  const inlineText = raw.match(/\b(?:text\s*(?:sirf|only|exact(?:ly)?)?|sirf\s+text)\s*:\s*([^,;]+?)(?=,\s*(?:size|ratio|background|colors?|style)\b|[,;]|$)/i); if (inlineText?.[1]) pushOrdered(inlineText[1]); if (isPizzaPress && fields.brand && fields.headline && fields.brand.toLowerCase() === fields.headline.toLowerCase()) {
    fields.headline = undefined;
  }

  if (fields.brand) pushLine(fields.brand);
  if (fields.tagline) pushLine(fields.tagline);
  if (fields.headline) pushLine(fields.headline);
  if (fields.ribbon) pushLine(fields.ribbon);
  if (fields.subtitle) pushLine(fields.subtitle);
  for (const item of fields.checklist) pushLine(item);
  if (fields.toolsHeading && fields.tools.length > 0) {
    pushLine(`${fields.toolsHeading}: ${fields.tools.join(", ")}`);
  }
  if (fields.duration) pushLine(`${fields.durationLabel || "DURATION"}: ${fields.duration}`);
  if (fields.cta) pushLine(fields.cta);
  if (fields.contact) pushLine(`${fields.contactLabel || "CONTACT"}: ${fields.contact}`);
  if (fields.address) pushLine(`${fields.addressLabel || "ADDRESS"}: ${fields.address}`);
  if (fields.whatsapp) pushLine(`${fields.whatsappLabel || "WHATSAPP"}: ${fields.whatsapp}`);
  for (const ex of fields.extraLines) pushLine(ex);

  const isPureEventPoster =
    !isPizzaPress &&
    quotedOrSemicolonLabels.length >= 2 &&
    !fields.brand &&
    !fields.tools.length &&
    !fields.checklist.length &&
    !fields.duration &&
    !fields.cta;

  const singleQuotedText = quotedOrSemicolonLabels[0]?.trim() || "";
  const hasExplicitSingleTextCue =
    /\b(headline|title|heading|exact\s+text|with\s+(?:the\s+)?text|text|likha|likho|slogan|tagline|quote)\b/i.test(
      raw
    );
  const isSingleQuotedPoster =
    hasPosterWord &&
    quotedOrSemicolonLabels.length === 1 &&
    (hasExplicitSingleTextCue || (/\s/.test(singleQuotedText) && singleQuotedText.length >= 8)) &&
    !fields.brand &&
    !fields.tools.length &&
    !fields.checklist.length &&
    !fields.duration &&
    !fields.cta &&
    !fields.contact &&
    !fields.address &&
    !fields.whatsapp &&
    !fields.ribbon &&
    !fields.subtitle;

  const isLogoWithBrandText = Boolean(
    isLogoWithBrandCandidate &&
      (fields.brand || fields.headline || quotedOrSemicolonLabels[0]) &&
      !isPizzaPress &&
      !fields.checklist.length &&
      !fields.tools.length
  );

  if (isLogoWithBrandText) {
    const logoBrand = fields.brand || fields.headline || quotedOrSemicolonLabels[0] || "";
    fields.brand = logoBrand;
    fields.headline = logoBrand;
    fields.isLogoWithBrandText = true;
    fields.extraLines = [];
  }

  const finalLines = isLogoWithBrandText
    ? [fields.brand || quotedOrSemicolonLabels[0], ...(fields.tagline ? [fields.tagline] : [])].filter(Boolean)
    : isPureEventPoster || isSingleQuotedPoster
    ? quotedOrSemicolonLabels
    : lines;

  if (isSingleQuotedPoster && finalLines[0]) {
    fields.headline = finalLines[0];
    fields.extraLines = [];
  }

  fields.isStructuredAcademy = Boolean(
    (!isFastFood || fields.checklist.length > 0) &&
      !isSingleQuotedPoster &&
      !isLogoWithBrandText &&
      (fields.brand ||
        fields.ribbon ||
        fields.checklist.length > 0 ||
        fields.tools.length > 0 ||
        fields.duration ||
        fields.cta ||
        (fields.contact && fields.address))
  );

  const totalChars = finalLines.reduce((sum, line) => sum + line.length, 0);
  if (
    finalLines.length === 0 ||
    (!hasRichStructure && !isSingleQuotedPoster && totalChars < 48 && finalLines.length < 3)
  ) {
    return null;
  }

  // Strip every exact user text string from the prompt sent to Gemini so the AI
  // model only paints a clean, text-free background artwork.
  let background = raw;
  const stringsToStrip = [
    ...finalLines,
    fields.brand,
    fields.tagline,
    fields.headline,
    fields.ribbon,
    fields.subtitle,
    fields.duration,
    fields.cta,
    fields.contact,
    fields.address,
    fields.whatsapp,
    ...fields.checklist,
    ...fields.tools,
    ...fields.extraLines,
  ].filter((s): s is string => typeof s === "string" && s.length >= 2);

  // Sort longest-first so compound strings are cleanly removed before substrings
  stringsToStrip.sort((a, b) => b.length - a.length);
  for (const s of stringsToStrip) {
    background = background.split(s).join(" ");
  }

  background = background
    .replace(/["“”]/g, " ")
    .replace(new RegExp(`\\b${KNOWN_KEY_PATTERN}\\s*:`, "gi"), " ")
    .replace(/\bCreate a (?:professional|fast\s*food)?\s*poster image with exact(?:ly)? this text\s*:?/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const translated = translateRomanUrduVisualCommand(raw);
  fields.backgroundColor = translated.backgroundColor;
  fields.isLightBackground = translated.isLightBackground;
  fields.textPosition = isLogoWithBrandText
    ? translated.textPosition || "bottom"
    : translated.textPosition;
  fields.exclusions = translated.exclusions;
  fields.translatedVisualPrompt = translated.englishVisualPrompt;
  if (translated.isLightBackground) {
    fields.palette = { ...LIGHT_WHITE_PALETTE };
  }

  const lowerRaw = raw.toLowerCase();
  const userMentionedNavyOrAcademyColors =
    /\b(navy|blue|yellow|gold|red|crimson|graphic\s+design|academy|course)\b/i.test(lowerRaw) &&
    !translated.isLightBackground;
  const userHasCustomBackgroundText = background.length >= 8;
  const noLogoRequested =
    hasNoLogoDirective(raw) || translated.excludedCategories.includes("logo");
  const useTranslatedEnglishPrompt =
    translated.hasRomanUrdu ||
    translated.isLightBackground ||
    translated.exclusions.length > 0 ||
    translated.textPosition !== null;

  let backgroundPrompt: string;
  if (isLandscapeHeading) { const subject = /robot|laptop|ai tools/.test(lowerRaw) ? "a huge friendly white robot beside a large glowing laptop, both close to camera filling the center and upper two-thirds of a wide cinematic purple studio scene, rich detailed background, no empty wall, no negative space, photorealistic 3D render" : /gym|dumbbell/.test(lowerRaw) ? "large dumbbells in a modern gym, orange studio light, photorealistic" : /coffee|cafe/.test(lowerRaw) ? "a blue coffee cup with steam on a saucer, close-up photorealistic" : /croissant|bakery|cake|bread/.test(lowerRaw) ? "golden croissants, chocolate cake, coffee and sourdough bread arranged beautifully, close-up bakery photography" : /biryani/.test(lowerRaw) ? "a steaming plate of chicken biryani rice with mint raita, close-up food photography on a dark green table" : /burger/.test(lowerRaw) ? "a juicy beef burger close-up food photography" : /pizza/.test(lowerRaw) ? "a melted cheese pizza close-up food photography" : /cake/.test(lowerRaw) ? "a decorated celebration cake close-up photography" : (background || "professional landscape artwork"); backgroundPrompt = `${subject}. Landscape 16:9 professional thumbnail artwork, main subject huge, close to camera, filling the center and upper two-thirds edge to edge, clear and centered, rich detailed surroundings, no empty wall, no negative space, photorealistic, NO people, NO abstract shapes, absolutely NO text, NO letters, NO words, NO signage, NO watermark.`; } else if (isLogoWithBrandText) {
    const cleanVisual =
      translated.englishVisualPrompt && translated.hasRomanUrdu
        ? (/biryani/.test(lowerRaw) ? "a golden crescent moon above a steaming plate of chicken biryani rice with mint leaves, plain unmarked plate, close-up food photography, blank surfaces with no writing anywhere" : translated.englishVisualPrompt)
        : /biryani/.test(lowerRaw) ? "a golden crescent moon above a steaming plate of chicken biryani rice with mint leaves, plain unmarked plate, close-up food photography, blank surfaces with no writing anywhere" : background || "modern geometric brand emblem";
    backgroundPrompt =
      `Wide 16:9 photorealistic scene, EVERY named object huge and sharp in foreground, first named object on the left and second named object on the right, none missing: ${cleanVisual}. Both named objects together in one scene, left and right: ${cleanVisual}. ` +
      `Keep only the top strip calm for overlaid heading text. ` +
      `${POSTER_BACKGROUND_MARKER}: wide scene only, absolutely NO text, NO letters, NO words, NO numbers, NO watermarks.`;
  } else if (isPizzaPress) {
    backgroundPrompt =
      `Mouth-watering photorealistic 3D food photography composition for a dark smoky gourmet restaurant poster: ` +
      `reserve clean uncluttered negative space at the TOP 22% for a bold title, showcase 5 distinct hero items in the CENTER — ` +
      `giant melted-cheese pepperoni pizza with bubbling cheese pull in the middle largest, crispy loaded cheese fries bottom-left, juicy double cheeseburger upper-left, toasted chicken shawarma wrap upper-right, and frosted iced cold drink glass with condensation bottom-right — ` +
      `with cinematic warm studio lighting on a dark ember wood surface, and reserve a clean dark strip at the BOTTOM 14% for footer icons. ` +
      `${POSTER_BACKGROUND_MARKER}: absolutely NO text, NO words, NO letters, NO numbers, ABSOLUTELY NO TEXT ANYWHERE, no letters, no words, no writing on plates or food, no signs, no menu, no shopfront, only plain close-up food photography filling the whole frame, blank unmarked plates, NO logos, NO typography, NO watermark.`;
  } else if (useTranslatedEnglishPrompt && translated.englishVisualPrompt) {
    backgroundPrompt =
      `${translated.englishVisualPrompt}. ` +
      `${POSTER_BACKGROUND_MARKER}: background image only, ` +
      "absolutely NO text, NO letters, NO words, NO numbers, NO icons with letters, " +
      `${noLogoRequested ? "no logo, " : "NO logos, "}` +
      "NO typography, NO signage, NO watermark.";
  } else {
    const colorHint = isFastFood
      ? "dramatic dark crimson and fiery red fast food studio background with golden bokeh light rays and appetizing dark wood surface (NO text, NO logos, NO food labels)"
      : userHasCustomBackgroundText && !userMentionedNavyOrAcademyColors
      ? "background artwork strictly following the user's requested colors, subject, mood, and style"
      : fields.palette === DEFAULT_NAVY_PALETTE || fields.palette.bgDeep === DEFAULT_NAVY_PALETTE.bgDeep
      ? "deep navy blue background with subtle yellow, crimson red, and electric cyan geometric light accents"
      : "abstract atmospheric background matching requested palette";
    const splashHint = fields.hasPsSplash
      ? ", dynamic abstract blue cyan yellow and red liquid paint splash artwork on the right side (NO letters or Ps symbol)"
      : "";
    backgroundPrompt =
      `${colorHint}${splashHint}. User scene exactly as requested: ${background}. ${fields.checklist.length ? `Real photorealistic items/products huge, close to camera, arranged as a rich tabletop spread filling the entire center and middle of the frame edge to edge, no empty wall, no negative space, exactly these: ${fields.checklist.join(", ")}. ` : ""}${background ? `User visual direction (follow literally): ${background}. ` : ""}` +
      `${POSTER_BACKGROUND_MARKER}: background artwork only, ` +
      "absolutely NO text, NO letters, NO words, NO numbers, NO icons with letters, " +
      `${noLogoRequested ? "STRICTLY NO logos, NO brand marks, NO emblems, " : "NO logos, "}` +
      "NO typography, NO signage, NO watermark. Keep the canvas calm, " +
      "high-contrast, and uncluttered so exact vector typography can be overlaid afterwards.";
  }

  return {
    lines: finalLines.map((l) => l.replace(/^wahi[ ]+/i, "").replace(/[ ]+rakho$/i, "")),
    fields: { ...fields, headline: fields.headline?.replace(/^wahi[ ]+/i, "").replace(/[ ]+rakho$/i, ""), brand: fields.brand?.replace(/^wahi[ ]+/i, "").replace(/[ ]+rakho$/i, "") },
    backgroundPrompt: applyGenderCorrection(backgroundPrompt, raw) + buildGenderLockClause(raw),
  };
}

function wrapLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const wrapped: string[] = [];
  let current = "";
  const fits = (value: string) => ctx.measureText(value).width <= maxWidth;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (fits(candidate)) {
      current = candidate;
      continue;
    }
    if (current) wrapped.push(current);
    if (fits(word)) {
      current = word;
      continue;
    }
    let chunk = "";
    for (const ch of word) {
      if (chunk && !fits(chunk + ch)) {
        wrapped.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    current = chunk;
  }
  if (current) wrapped.push(current);
  return wrapped.length ? wrapped : [text];
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  maxSize: number,
  minSize: number,
  maxWidth: number,
  maxLines = 1,
  family = '"Inter", "Segoe UI", Arial, Helvetica, sans-serif'
): { size: number; font: string; lines: string[] } {
  let size = maxSize;
  while (size >= minSize) {
    const font = `${weight} ${size}px ${family}`;
    ctx.font = font;
    const lines = wrapLine(ctx, text, maxWidth);
    const allFit = lines.every((l) => ctx.measureText(l).width <= maxWidth + 2);
    if (lines.length <= maxLines && allFit) {
      return { size, font, lines };
    }
    size -= 2;
  }
  const font = `${weight} ${minSize}px ${family}`;
  ctx.font = font;
  return { size: minSize, font, lines: wrapLine(ctx, text, maxWidth) };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawBuiltInBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: PosterPalette
): void {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, p.bgMid);
  bg.addColorStop(0.45, p.bgDeep);
  bg.addColorStop(1, "#030916");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const spot1 = ctx.createRadialGradient(w * 0.25, h * 0.28, 20, w * 0.25, h * 0.28, w * 0.65);
  spot1.addColorStop(0, "rgba(37, 99, 235, 0.34)");
  spot1.addColorStop(0.6, "rgba(13, 37, 78, 0.14)");
  spot1.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = spot1;
  ctx.fillRect(0, 0, w, h);

  const spot2 = ctx.createRadialGradient(w * 0.85, h * 0.32, 10, w * 0.85, h * 0.32, w * 0.5);
  spot2.addColorStop(0, "rgba(49, 168, 255, 0.24)");
  spot2.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = spot2;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.055)";
  for (let gx = 40; gx < w; gx += 42) {
    for (let gy = 40; gy < h - 148; gy += 42) {
      ctx.beginPath();
      ctx.arc(gx, gy, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = p.yellow;
  ctx.beginPath();
  ctx.moveTo(w * 0.72, 0);
  ctx.lineTo(w * 0.82, 0);
  ctx.lineTo(w * 0.56, h * 0.42);
  ctx.lineTo(w * 0.46, h * 0.42);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = 0.18;
  ctx.fillStyle = p.red;
  ctx.beginPath();
  ctx.moveTo(w, h * 0.06);
  ctx.lineTo(w, h * 0.14);
  ctx.lineTo(w * 0.78, h * 0.32);
  ctx.lineTo(w * 0.7, h * 0.32);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = 0.09;
  ctx.fillStyle = p.cyan;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.lineTo(w * 0.25, h * 0.55);
  ctx.lineTo(w * 0.33, h * 0.55);
  ctx.lineTo(0, h * 0.79);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(250, 204, 21, 0.38)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(28, 72);
  ctx.lineTo(28, 28);
  ctx.lineTo(72, 28);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w - 72, 28);
  ctx.lineTo(w - 28, 28);
  ctx.lineTo(w - 28, 72);
  ctx.stroke();
  ctx.restore();
}

function drawPsPaintSplash(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  p: PosterPalette
): void {
  ctx.save();
  ctx.translate(cx, cy);

  const glow = ctx.createRadialGradient(0, 0, 20, 0, 0, 200);
  glow.addColorStop(0, "rgba(49, 168, 255, 0.45)");
  glow.addColorStop(0.55, "rgba(220, 38, 38, 0.18)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 200, 0, Math.PI * 2);
  ctx.fill();

  const drawBlob = (color: string, pts: Array<[number, number]>, alpha = 1) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const mx = (prev[0] + curr[0]) / 2;
      const my = (prev[1] + curr[1]) / 2;
      ctx.quadraticCurveTo(prev[0], prev[1], mx, my);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawBlob(
    p.yellow,
    [
      [-142, -62],
      [-64, -134],
      [42, -152],
      [130, -84],
      [162, 10],
      [112, 114],
      [14, 148],
      [-98, 106],
      [-152, 22],
    ],
    0.85
  );

  drawBlob(
    p.red,
    [
      [-118, 8],
      [-132, -92],
      [-26, -124],
      [78, -110],
      [138, -22],
      [106, 88],
      [-14, 134],
      [-106, 88],
    ],
    0.86
  );

  drawBlob(
    p.cyan,
    [
      [-106, -26],
      [-68, -108],
      [22, -102],
      [108, -62],
      [114, 34],
      [56, 108],
      [-44, 102],
      [-108, 48],
    ],
    0.94
  );

  const droplets: Array<[number, number, number, string]> = [
    [-150, -108, 11, p.yellow],
    [-168, -80, 6, p.cyan],
    [126, -126, 13, p.yellow],
    [154, -92, 8, p.red],
    [162, 56, 10, p.cyan],
    [140, 108, 8, p.yellow],
    [-132, 122, 12, p.red],
    [-162, 78, 7, p.yellow],
    [20, -162, 9, p.cyan],
    [-12, 158, 10, p.yellow],
    [170, -16, 5, p.white],
    [-172, -8, 5, p.white],
  ];
  for (const [dx, dy, r, color] of droplets) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(dx, dy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.rotate(-0.14);
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, -78, -78, 156, 156, 26);
  const psGrad = ctx.createLinearGradient(-78, -78, 78, 78);
  psGrad.addColorStop(0, "#002b4d");
  psGrad.addColorStop(1, "#001426");
  ctx.fillStyle = psGrad;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#31A8FF";
  ctx.lineWidth = 8;
  ctx.stroke();

  drawRoundedRect(ctx, -68, -68, 136, 58, 16);
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fill();

  ctx.fillStyle = "#31A8FF";
  ctx.font = '900 86px "Inter", "Segoe UI", Arial, Helvetica, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Ps", 0, 5);
  ctx.restore();

  ctx.restore();
}

function drawCheckCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  circleColor: string,
  checkColor: string
): void {
  ctx.save();
  ctx.fillStyle = circleColor;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = checkColor;
  ctx.lineWidth = Math.max(3, r * 0.24);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.42, cy + r * 0.04);
  ctx.lineTo(cx - r * 0.1, cy + r * 0.36);
  ctx.lineTo(cx + r * 0.46, cy - r * 0.3);
  ctx.stroke();
  ctx.restore();
}

function drawPhoneIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.5, size * 0.14);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.rotate(-0.65);
  drawRoundedRect(ctx, -size * 0.14, -size * 0.38, size * 0.28, size * 0.76, size * 0.11);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -size * 0.32, size * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, size * 0.32, size * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLocationPin(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string, inner: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.52);
  ctx.bezierCurveTo(-size * 0.48, size * 0.08, -size * 0.46, -size * 0.5, 0, -size * 0.5);
  ctx.bezierCurveTo(size * 0.46, -size * 0.5, size * 0.48, size * 0.08, 0, size * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(0, -size * 0.12, size * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWhatsAppIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  bubbleColor: string,
  glyphColor: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = bubbleColor;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.52, 0.72, Math.PI * 2 + 0.12, false);
  ctx.lineTo(-size * 0.44, size * 0.44);
  ctx.closePath();
  ctx.fill();
  drawPhoneIcon(ctx, 0, 0, size * 0.54, glyphColor);
  ctx.restore();
}

function drawClockIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, r * 0.18);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - r * 0.55);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + r * 0.42, cy + r * 0.2);
  ctx.stroke();
  ctx.restore();
}

function drawGeminiSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  const grad = ctx.createLinearGradient(-r, -r, r, r);
  grad.addColorStop(0, "#38BDF8");
  grad.addColorStop(0.5, "#6366F1");
  grad.addColorStop(1, "#EC4899");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.18, -r * 0.18, r, 0);
  ctx.quadraticCurveTo(r * 0.18, r * 0.18, 0, r);
  ctx.quadraticCurveTo(-r * 0.18, r * 0.18, -r, 0);
  ctx.quadraticCurveTo(-r * 0.18, -r * 0.18, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawToolChip(
  ctx: CanvasRenderingContext2D,
  toolName: string,
  x: number,
  y: number,
  w: number,
  h: number,
  p: PosterPalette
): void {
  const lower = toolName.toLowerCase();
  const isPs = /photoshop|\bps\b/.test(lower);
  const isAi = /illustrator|\bai\b/.test(lower);
  const isGemini = /gemini/.test(lower);

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = "rgba(8, 22, 48, 0.94)";
  ctx.fill();
  ctx.strokeStyle = isPs ? "#31A8FF" : isAi ? "#FF9A00" : isGemini ? "#818CF8" : p.yellow;
  ctx.lineWidth = 3;
  ctx.stroke();

  const iconSize = h - 22;
  const iconX = x + 12;
  const iconY = y + 11;

  if (isPs) {
    drawRoundedRect(ctx, iconX, iconY, iconSize, iconSize, 12);
    ctx.fillStyle = "#001E36";
    ctx.fill();
    ctx.strokeStyle = "#31A8FF";
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.fillStyle = "#31A8FF";
    ctx.font = `900 ${Math.round(iconSize * 0.56)}px "Inter", "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Ps", iconX + iconSize / 2, iconY + iconSize / 2 + 2);
  } else if (isAi) {
    drawRoundedRect(ctx, iconX, iconY, iconSize, iconSize, 12);
    ctx.fillStyle = "#330000";
    ctx.fill();
    ctx.strokeStyle = "#FF9A00";
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.fillStyle = "#FF9A00";
    ctx.font = `900 ${Math.round(iconSize * 0.56)}px "Inter", "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Ai", iconX + iconSize / 2, iconY + iconSize / 2 + 2);
  } else if (isGemini) {
    drawRoundedRect(ctx, iconX, iconY, iconSize, iconSize, 12);
    ctx.fillStyle = "#171B3E";
    ctx.fill();
    ctx.strokeStyle = "#818CF8";
    ctx.lineWidth = 3;
    ctx.stroke();
    drawGeminiSparkle(ctx, iconX + iconSize / 2, iconY + iconSize / 2, iconSize * 0.36);
  } else {
    const abbr =
      toolName
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0] || "")
        .join("")
        .toUpperCase() || "T";
    drawRoundedRect(ctx, iconX, iconY, iconSize, iconSize, 12);
    ctx.fillStyle = "#1E293B";
    ctx.fill();
    ctx.strokeStyle = p.yellow;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = p.yellow;
    ctx.font = `800 ${Math.round(iconSize * 0.44)}px "Inter", "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(abbr, iconX + iconSize / 2, iconY + iconSize / 2 + 1);
  }

  const textX = iconX + iconSize + 14;
  const maxTextW = w - (iconSize + 36);
  const fitted = fitFont(ctx, toolName, 800, 25, 16, maxTextW, 2);
  ctx.fillStyle = p.white;
  ctx.font = fitted.font;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const lineH = fitted.size * 1.15;
  const startY = y + h / 2 - ((fitted.lines.length - 1) * lineH) / 2;
  fitted.lines.forEach((line, idx) => {
    ctx.fillText(line, textX, startY + idx * lineH);
  });

  ctx.restore();
}

function drawCoverBackgroundImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  options?: { isLightBackground?: boolean; skipScrim?: boolean; zoom?: number; focusY?: number }
): void {
  const iw = img.naturalWidth || w;
  const ih = img.naturalHeight || h;
  const scale = Math.max(w / iw, h / ih) * (options?.zoom || 1);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) * (options?.focusY ?? 0.5);
  ctx.save(); ctx.filter = "blur(2px) brightness(0.92)"; ctx.drawImage(img, sx, sy, sw, sh, -16, -16, w + 32, h + 32); ctx.restore();

  // NEVER apply a dark navy scrim over a requested white or light background!
  if (options?.isLightBackground || options?.skipScrim) {
    return;
  }

  const scrim = ctx.createLinearGradient(0, 0, 0, h);
  scrim.addColorStop(0, "rgba(6, 18, 41, 0.78)");
  scrim.addColorStop(0.35, "rgba(6, 18, 41, 0.62)");
  scrim.addColorStop(0.75, "rgba(6, 18, 41, 0.80)");
  scrim.addColorStop(1, "rgba(4, 11, 24, 0.94)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, w, h);
}

function renderStructuredAcademyPoster(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fields: PosterFields
): void {
  const p = fields.palette;
  const padX = 56;
  const contentW = w - padX * 2;
  const hasFooter = Boolean(fields.contact || fields.address);
  const footerH = hasFooter ? 148 : 0;
  const maxBodyBottom = h - footerH - 22;

  let cursorY = 44;

  // 1. TOP BRAND BAND
  if (fields.brand || fields.tagline) {
    const bandH = fields.tagline ? 138 : 94;
    ctx.save();
    drawRoundedRect(ctx, padX, cursorY, contentW, bandH, 22);
    const bandGrad = ctx.createLinearGradient(padX, cursorY, padX + contentW, cursorY + bandH);
    bandGrad.addColorStop(0, "rgba(13, 37, 82, 0.96)");
    bandGrad.addColorStop(1, "rgba(6, 18, 41, 0.96)");
    ctx.fillStyle = bandGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.60)";
    ctx.lineWidth = 3.5;
    ctx.stroke();

    drawRoundedRect(ctx, padX + 10, cursorY + 18, 8, bandH - 36, 4);
    ctx.fillStyle = p.yellow;
    ctx.fill();
    drawRoundedRect(ctx, padX + contentW - 18, cursorY + 18, 8, bandH - 36, 4);
    ctx.fillStyle = p.red;
    ctx.fill();

    if (fields.brand) {
      const bFit = fitFont(ctx, fields.brand, 900, 44, 24, contentW - 76, 1);
      ctx.fillStyle = p.yellow;
      ctx.font = bFit.font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const brandY = fields.tagline ? cursorY + 48 : cursorY + bandH / 2;
      ctx.fillText(bFit.lines[0], w / 2, brandY);
    }

    if (fields.tagline) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(padX + 110, cursorY + 80);
      ctx.lineTo(padX + contentW - 110, cursorY + 80);
      ctx.stroke();

      const tFit = fitFont(ctx, fields.tagline, 600, 25, 16, contentW - 76, 1);
      ctx.fillStyle = p.white;
      ctx.font = tFit.font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tFit.lines[0], w / 2, cursorY + 108);
    }
    ctx.restore();
    cursorY += bandH + 28;
  }

  // 2. HERO SECTION (left: Headline + Ribbon + Subtitle, right: Ps Paint Splash)
  const heroTopY = cursorY;
  const heroLeftW = fields.hasPsSplash ? Math.round(contentW * 0.61) : contentW;

  if (fields.hasPsSplash) {
    drawPsPaintSplash(ctx, w - padX - 160, heroTopY + 180, p);
  }

  // 3. HUGE BOLD HEADLINE
  if (fields.headline) {
    const words = fields.headline.split(/\s+/).filter(Boolean);
    ctx.save();
    ctx.textAlign = fields.hasPsSplash ? "left" : "center";
    ctx.textBaseline = "top";
    const tx = fields.hasPsSplash ? padX : w / 2;
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;

    if (words.length === 2 && fields.hasPsSplash) {
      const topFit = fitFont(ctx, words[0], 900, 114, 54, heroLeftW, 1);
      const botFit = fitFont(ctx, words[1], 900, 98, 48, heroLeftW, 1);
      ctx.fillStyle = p.white;
      ctx.font = topFit.font;
      ctx.fillText(topFit.lines[0], tx, cursorY + 4);
      cursorY += topFit.size * 1.0 + 4;

      ctx.fillStyle = p.yellow;
      ctx.font = botFit.font;
      ctx.fillText(botFit.lines[0], tx, cursorY);
      cursorY += botFit.size * 1.06 + 16;
    } else {
      const hFit = fitFont(ctx, fields.headline, 900, 98, 48, heroLeftW, 2);
      ctx.font = hFit.font;
      hFit.lines.forEach((line, idx) => {
        ctx.fillStyle = idx === 0 ? p.white : p.yellow;
        ctx.fillText(line, tx, cursorY + idx * hFit.size * 1.04);
      });
      cursorY += hFit.lines.length * hFit.size * 1.04 + 16;
    }
    ctx.restore();
  }

  // 4. RED/YELLOW RIBBON for course line
  if (fields.ribbon) {
    const rFit = fitFont(ctx, fields.ribbon, 900, 42, 22, heroLeftW - 56, 1);
    const ribW = Math.min(heroLeftW, Math.max(360, ctx.measureText(rFit.lines[0]).width + 82));
    const ribH = 74;
    const ribX = fields.hasPsSplash ? padX : (w - ribW) / 2;

    ctx.save();
    const skew = 18;
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.beginPath();
    ctx.moveTo(ribX + skew, cursorY);
    ctx.lineTo(ribX + ribW, cursorY);
    ctx.lineTo(ribX + ribW - skew, cursorY + ribH);
    ctx.lineTo(ribX, cursorY + ribH);
    ctx.closePath();
    const ribGrad = ctx.createLinearGradient(ribX, cursorY, ribX + ribW, cursorY);
    ribGrad.addColorStop(0, "#B91C1C");
    ribGrad.addColorStop(0.55, p.red);
    ribGrad.addColorStop(1, "#991B1B");
    ctx.fillStyle = ribGrad;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = p.yellow;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = p.white;
    ctx.font = rFit.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(rFit.lines[0], ribX + ribW / 2, cursorY + ribH / 2 + 1);
    ctx.restore();
    cursorY += ribH + 20;
  }

  // 5. SUBTITLE
  if (fields.subtitle) {
    const sFit = fitFont(ctx, fields.subtitle, 700, 29, 18, fields.hasPsSplash ? heroLeftW + 30 : contentW, 2);
    ctx.save();
    ctx.font = sFit.font;
    ctx.fillStyle = p.muted;
    ctx.textAlign = fields.hasPsSplash ? "left" : "center";
    ctx.textBaseline = "top";
    const sx = fields.hasPsSplash ? padX : w / 2;
    sFit.lines.forEach((line, idx) => {
      ctx.fillText(line, sx, cursorY + idx * sFit.size * 1.24);
    });
    ctx.restore();
    cursorY += sFit.lines.length * sFit.size * 1.24 + 22;
  }

  // Keep tight, balanced vertical rhythm directly below the hero + Ps splash
  cursorY = Math.max(cursorY, fields.hasPsSplash ? heroTopY + 372 : cursorY);

  // Measure bottom sections so checklist, tools, and duration/CTA fit cleanly with zero overlap
  const hasTools = fields.tools.length > 0;
  const toolRows = hasTools ? Math.ceil(fields.tools.length / (fields.tools.length <= 3 ? fields.tools.length : 2)) : 0;
  const toolsBlockH = hasTools ? 42 + toolRows * 82 + (toolRows - 1) * 14 + 22 : 0;
  const hasActionRow = Boolean(fields.duration || fields.cta);
  const actionRowH = hasActionRow ? 92 : 0;

  // 6. CHECKLIST CARD
  if (fields.checklist.length > 0) {
    const availForCard = maxBodyBottom - cursorY - toolsBlockH - actionRowH - (hasTools ? 24 : 0) - (hasActionRow ? 22 : 0);
    const itemsCount = fields.checklist.length;
    const rowH = Math.min(96, Math.max(58, Math.floor((availForCard - 38) / Math.max(1, itemsCount))));
    const cardPadY = 20;
    const cardH = cardPadY * 2 + itemsCount * rowH;

    ctx.save();
    ctx.font = '700 31px "Inter", "Segoe UI", Arial, Helvetica, sans-serif'; const longestItemW = Math.max(...fields.checklist.map((item) => ctx.measureText(item).width)); const cardW = Math.min(contentW, Math.max(720, Math.ceil(longestItemW) + 150)); drawRoundedRect(ctx, padX, cursorY, cardW, cardH, 24);
    ctx.fillStyle = p.cardBg;
    ctx.fill();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.50)";
    ctx.lineWidth = 3;
    ctx.stroke();

    drawRoundedRect(ctx, padX, cursorY + 18, 10, cardH - 36, 5);
    ctx.fillStyle = p.yellow;
    ctx.fill();

    fields.checklist.forEach((item, idx) => {
      const cy = cursorY + cardPadY + idx * rowH + rowH / 2;
      drawCheckCircle(ctx, padX + 48, cy, 18, p.yellow, p.bgDeep);
      const fit = fitFont(ctx, item, 700, 31, 18, cardW - 110, 1);
      ctx.fillStyle = p.white;
      ctx.font = fit.font;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(fit.lines[0], padX + 84, cy + 1);
    });
    ctx.restore();
    cursorY += cardH + 26;
  }

  // 7. TOOLS YOU WILL LEARN + CHIPS
  if (hasTools) {
    const heading = fields.toolsHeading || "TOOLS YOU WILL LEARN";
    const hFit = fitFont(ctx, heading, 900, 24, 16, contentW - 220, 1);
    ctx.save();
    ctx.font = hFit.font;
    const hw = ctx.measureText(hFit.lines[0]).width;
    const hy = cursorY + 14;
    ctx.strokeStyle = p.yellow;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(padX, hy);
    ctx.lineTo(w / 2 - hw / 2 - 20, hy);
    ctx.moveTo(w / 2 + hw / 2 + 20, hy);
    ctx.lineTo(padX + contentW, hy);
    ctx.stroke();

    ctx.fillStyle = p.yellow;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(hFit.lines[0], w / 2, hy + 1);
    ctx.restore();
    cursorY += 42;

    const count = fields.tools.length;
    const gap = 18;
    const perRow = count <= 3 ? count : 2;
    const rows = Math.ceil(count / perRow);
    const chipW = (contentW - gap * (perRow - 1)) / perRow;
    const chipH = 82;

    for (let r = 0; r < rows; r++) {
      const start = r * perRow;
      const rowTools = fields.tools.slice(start, start + perRow);
      const totalRowW = rowTools.length * chipW + (rowTools.length - 1) * gap;
      const rowStartX = padX + (contentW - totalRowW) / 2;
      rowTools.forEach((tool, c) => {
        drawToolChip(ctx, tool, rowStartX + c * (chipW + gap), cursorY, chipW, chipH, p);
      });
      cursorY += chipH + 14;
    }
    cursorY += 12;
  }

  // 8. DURATION + JOIN NOW CTA ROW
  if (hasActionRow) {
    const rowY = Math.min(cursorY, maxBodyBottom - actionRowH);
    const gap = 24;
    const leftW = fields.cta ? Math.round(contentW * 0.56) : contentW;
    const rightW = contentW - leftW - gap;

    if (fields.duration) {
      ctx.save();
      drawRoundedRect(ctx, padX, rowY, leftW, actionRowH, 22);
      ctx.fillStyle = "rgba(13, 37, 82, 0.96)";
      ctx.fill();
      ctx.strokeStyle = p.yellow;
      ctx.lineWidth = 3.5;
      ctx.stroke();

      drawClockIcon(ctx, padX + 48, rowY + actionRowH / 2, 24, p.yellow);

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = p.muted;
      ctx.font = '800 18px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.fillText(fields.durationLabel || "DURATION", padX + 92, rowY + 18);

      const dFit = fitFont(ctx, fields.duration, 900, 38, 22, leftW - 114, 1);
      ctx.fillStyle = p.yellow;
      ctx.font = dFit.font;
      ctx.fillText(dFit.lines[0], padX + 92, rowY + 41);
      ctx.restore();
    }

    if (fields.cta) {
      const ctaX = fields.duration ? padX + leftW + gap : padX;
      const ctaW = fields.duration ? rightW : contentW;
      ctx.save();
      ctx.shadowColor = "rgba(220, 38, 38, 0.48)";
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 8;
      drawRoundedRect(ctx, ctaX, rowY, ctaW, actionRowH, 22);
      const ctaGrad = ctx.createLinearGradient(ctaX, rowY, ctaX + ctaW, rowY + actionRowH);
      ctaGrad.addColorStop(0, "#EF4444");
      ctaGrad.addColorStop(1, "#991B1B");
      ctx.fillStyle = ctaGrad;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = p.yellow;
      ctx.lineWidth = 4;
      ctx.stroke();

      const ctaFit = fitFont(ctx, fields.cta, 900, 40, 24, ctaW - 50, 1);
      ctx.fillStyle = p.white;
      ctx.font = ctaFit.font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ctaFit.lines[0], ctaX + ctaW / 2, rowY + actionRowH / 2 + 2);
      ctx.restore();
    }
  }

  // 9. FOOTER CONTACT & ADDRESS BAR
  if (hasFooter) {
    const fy = h - footerH;
    ctx.save();
    const fGrad = ctx.createLinearGradient(0, fy, w, h);
    fGrad.addColorStop(0, "#040d1e");
    fGrad.addColorStop(1, "#091b3b");
    ctx.fillStyle = fGrad;
    ctx.fillRect(0, fy, w, footerH);

    ctx.fillStyle = p.yellow;
    ctx.fillRect(0, fy, w * 0.65, 8);
    ctx.fillStyle = p.red;
    ctx.fillRect(w * 0.65, fy, w * 0.35, 8);

    if (fields.contact && fields.address) {
      const contactY = fy + 48;
      ctx.fillStyle = p.yellow;
      ctx.beginPath();
      ctx.arc(padX + 26, contactY, 24, 0, Math.PI * 2);
      ctx.fill();
      drawPhoneIcon(ctx, padX + 26, contactY, 24, p.bgDeep);

      const labelTxt = `${fields.contactLabel || "CONTACT"}:`;
      ctx.font = '800 22px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = p.yellow;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(labelTxt, padX + 66, contactY + 1);
      const labelW = ctx.measureText(labelTxt).width;

      const cFit = fitFont(ctx, fields.contact, 900, 42, 24, contentW - 84 - labelW, 1);
      ctx.font = cFit.font;
      ctx.fillStyle = p.white;
      ctx.fillText(cFit.lines[0], padX + 80 + labelW, contactY + 2);

      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(padX, fy + 84);
      ctx.lineTo(w - padX, fy + 84);
      ctx.stroke();

      const addrY = fy + 116;
      ctx.fillStyle = p.red;
      ctx.beginPath();
      ctx.arc(padX + 26, addrY, 22, 0, Math.PI * 2);
      ctx.fill();
      drawLocationPin(ctx, padX + 26, addrY, 24, p.white, p.red);

      const aLabel = `${fields.addressLabel || "ADDRESS"}:`;
      ctx.font = '800 20px "Inter", "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = p.yellow;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(aLabel, padX + 66, addrY);
      const aLabelW = ctx.measureText(aLabel).width;

      const aFit = fitFont(ctx, fields.address, 700, 26, 16, contentW - 84 - aLabelW, 2);
      ctx.font = aFit.font;
      ctx.fillStyle = p.white;
      const lineH = aFit.size * 1.18;
      const startY = addrY - ((aFit.lines.length - 1) * lineH) / 2;
      aFit.lines.forEach((line, i) => {
        ctx.fillText(line, padX + 78 + aLabelW, startY + i * lineH);
      });
    } else if (fields.contact) {
      const contactY = fy + footerH / 2 + 4;
      ctx.fillStyle = p.yellow;
      ctx.beginPath();
      ctx.arc(padX + 34, contactY, 28, 0, Math.PI * 2);
      ctx.fill();
      drawPhoneIcon(ctx, padX + 34, contactY, 28, p.bgDeep);
      const cText = `${fields.contactLabel || "CONTACT"}: ${fields.contact}`;
      const cFit = fitFont(ctx, cText, 900, 44, 24, contentW - 96, 1);
      ctx.fillStyle = p.white;
      ctx.font = cFit.font;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(cFit.lines[0], padX + 80, contactY);
    } else if (fields.address) {
      const addrY = fy + footerH / 2 + 4;
      ctx.fillStyle = p.red;
      ctx.beginPath();
      ctx.arc(padX + 30, addrY, 26, 0, Math.PI * 2);
      ctx.fill();
      drawLocationPin(ctx, padX + 30, addrY, 26, p.white, p.red);
      const aText = `${fields.addressLabel || "ADDRESS"}: ${fields.address}`;
      const aFit = fitFont(ctx, aText, 700, 30, 18, contentW - 96, 2);
      ctx.fillStyle = p.white;
      ctx.font = aFit.font;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      aFit.lines.forEach((line, i) => {
        ctx.fillText(
          line,
          padX + 74,
          addrY - ((aFit.lines.length - 1) * aFit.size * 1.15) / 2 + i * aFit.size * 1.15
        );
      });
    }
    ctx.restore();
  }
}

function renderGenericEventPoster(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  lines: string[],
  p: PosterPalette,
  options?: { isLightBackground?: boolean; textPosition?: PosterTextPosition | null }
): void {
  const padX = 72;
  const contentW = w - padX * 2;
  const title = lines[0] || "";
  const rest = lines.slice(1);
  const isLight = Boolean(options?.isLightBackground);
  const textPosition = options?.textPosition || "center";

  if (!isLight) {
    ctx.save();
    ctx.fillStyle = p.yellow;
    ctx.fillRect(0, 0, w * 0.65, 14);
    ctx.fillStyle = p.red;
    ctx.fillRect(w * 0.65, 0, w * 0.35, 14);
    ctx.restore();
  }

  const detailLines: Array<{ text: string; size: number; font: string }> = [];
  let detailsHeight = 64;
  rest.forEach((line, idx) => {
    const fit = fitFont(ctx, line, idx === 0 ? 800 : 600, idx === 0 ? 42 : 34, 20, contentW - 88, 3);
    fit.lines.forEach((l) => {
      detailLines.push({ text: l, size: fit.size, font: fit.font });
      detailsHeight += fit.size * 1.32;
    });
    detailsHeight += 18;
  });

  const tFit = fitFont(ctx, title, 900, isLight ? 92 : 108, 44, contentW, 3);
  const titleBlockH = tFit.lines.length * tFit.size * 1.12;
  const gapBetween = 60;
  const totalH = titleBlockH + (rest.length > 0 ? gapBetween + detailsHeight : 0);
  let y =
    textPosition === "top"
      ? 76
      : textPosition === "bottom"
      ? Math.max(76, h - totalH - 96)
      : Math.max(120, Math.round((h - totalH) / 2));

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  if (!isLight) {
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
  } else {
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }
  ctx.fillStyle = isLight ? "#111827" : p.yellow;
  ctx.font = tFit.font;
  tFit.lines.forEach((line, i) => {
    ctx.fillText(line, w / 2, y + i * tFit.size * 1.12);
  });
  ctx.restore();
  y += titleBlockH + 28;

  if (!isLight) {
    ctx.save();
    drawRoundedRect(ctx, w / 2 - 120, y, 160, 8, 4);
    ctx.fillStyle = p.yellow;
    ctx.fill();
    drawRoundedRect(ctx, w / 2 + 48, y, 72, 8, 4);
    ctx.fillStyle = p.red;
    ctx.fill();
    ctx.restore();
    y += 38;
  }

  if (rest.length > 0) {
    const cardH = Math.min(h - y - 70, detailsHeight);
    ctx.save();
    drawRoundedRect(ctx, padX, y, contentW, cardH, 28);
    ctx.fillStyle = isLight ? "rgba(255,255,255,0.92)" : p.cardBg;
    ctx.fill();
    ctx.strokeStyle = isLight ? "#E5E7EB" : p.yellow;
    ctx.lineWidth = isLight ? 2 : 4;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    let ly = y + 38;
    detailLines.forEach((dl) => {
      if (ly + dl.size > y + cardH - 16) return;
      ctx.font = dl.font;
      ctx.fillStyle = isLight ? "#111827" : p.white;
      ctx.fillText(dl.text, w / 2, ly);
      ly += dl.size * 1.32;
    });
    ctx.restore();
  }

  if (!isLight) {
    ctx.fillStyle = p.yellow;
    ctx.fillRect(0, h - 14, w * 0.65, 14);
    ctx.fillStyle = p.red;
    ctx.fillRect(w * 0.65, h - 14, w * 0.35, 14);
  }
}

function drawFastFoodArtworkCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  cy: number
): void {
  // 1. BURGER (left)
  ctx.save();
  ctx.translate(w * 0.23, cy);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 12;

  // Bottom bun
  drawRoundedRect(ctx, -96, 46, 192, 42, 18);
  ctx.fillStyle = "#D97706";
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Patty
  drawRoundedRect(ctx, -104, 22, 208, 30, 14);
  ctx.fillStyle = "#4A210D";
  ctx.fill();

  // Cheese drip
  ctx.fillStyle = "#FACC15";
  ctx.beginPath();
  ctx.moveTo(-100, 18);
  ctx.lineTo(100, 18);
  ctx.lineTo(100, 28);
  ctx.lineTo(52, 28);
  ctx.lineTo(32, 46);
  ctx.lineTo(12, 28);
  ctx.lineTo(-42, 28);
  ctx.lineTo(-64, 48);
  ctx.lineTo(-82, 28);
  ctx.lineTo(-100, 28);
  ctx.closePath();
  ctx.fill();

  // Tomato
  drawRoundedRect(ctx, -92, 6, 184, 15, 7);
  ctx.fillStyle = "#DC2626";
  ctx.fill();

  // Lettuce
  ctx.fillStyle = "#22C55E";
  ctx.beginPath();
  ctx.moveTo(-104, 8);
  for (let lx = -104; lx <= 104; lx += 26) {
    ctx.quadraticCurveTo(lx + 13, -12, lx + 26, 8);
  }
  ctx.lineTo(104, 14);
  ctx.lineTo(-104, 14);
  ctx.closePath();
  ctx.fill();

  // Top sesame bun
  ctx.fillStyle = "#F59E0B";
  ctx.beginPath();
  ctx.arc(0, 0, 96, Math.PI, 0, false);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#FCD34D";
  ctx.beginPath();
  ctx.ellipse(-28, -56, 36, 14, -0.35, 0, Math.PI * 2);
  ctx.fill();
  const seeds: Array<[number, number, number]> = [
    [-46, -24, 0.2],
    [-12, -46, -0.15],
    [22, -38, 0.3],
    [52, -18, -0.25],
    [-22, -18, 0.1],
    [12, -16, -0.1],
  ];
  ctx.fillStyle = "#FEF3C7";
  for (const [sx, sy, rot] of seeds) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // 2. PIZZA SLICE (center)
  ctx.save();
  ctx.translate(w * 0.5, cy + 4);
  ctx.rotate(-0.18);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 12;

  ctx.fillStyle = "#FACC15";
  ctx.beginPath();
  ctx.moveTo(0, -102);
  ctx.lineTo(86, 68);
  ctx.quadraticCurveTo(0, 96, -86, 68);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Sauce edge
  ctx.fillStyle = "#EF4444";
  ctx.beginPath();
  ctx.moveTo(0, -82);
  ctx.lineTo(70, 56);
  ctx.quadraticCurveTo(0, 78, -70, 56);
  ctx.closePath();
  ctx.fill();

  // Melted cheese layer
  ctx.fillStyle = "#FDE047";
  ctx.beginPath();
  ctx.moveTo(0, -76);
  ctx.lineTo(64, 52);
  ctx.quadraticCurveTo(0, 72, -64, 52);
  ctx.closePath();
  ctx.fill();

  // Golden crust
  ctx.strokeStyle = "#D97706";
  ctx.lineWidth = 22;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-88, 66);
  ctx.quadraticCurveTo(0, 98, 88, 66);
  ctx.stroke();

  // Pepperoni
  const pepperonis: Array<[number, number, number]> = [
    [-6, -24, 15],
    [22, 18, 17],
    [-26, 22, 16],
    [2, 36, 13],
  ];
  for (const [px, py, r] of pepperonis) {
    ctx.fillStyle = "#B91C1C";
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#EF4444";
    ctx.beginPath();
    ctx.arc(px - 3, py - 3, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3. FRIES CARTON (right)
  ctx.save();
  ctx.translate(w * 0.77, cy + 4);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 12;

  const fries: Array<[number, number, number, number]> = [
    [-58, -86, 18, -0.18],
    [-40, -104, 18, -0.1],
    [-20, -112, 19, -0.04],
    [0, -118, 19, 0.02],
    [20, -108, 18, 0.07],
    [38, -98, 18, 0.14],
    [54, -84, 17, 0.22],
  ];
  for (const [fx, fy, fw, frot] of fries) {
    ctx.save();
    ctx.translate(fx, fy + 50);
    ctx.rotate(frot);
    drawRoundedRect(ctx, -fw / 2, -56, fw, 118, 5);
    ctx.fillStyle = "#FACC15";
    ctx.fill();
    ctx.strokeStyle = "#CA8A04";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // Red tapered box
  ctx.fillStyle = "#DC2626";
  ctx.beginPath();
  ctx.moveTo(-76, -12);
  ctx.quadraticCurveTo(0, 12, 76, -12);
  ctx.lineTo(54, 88);
  ctx.lineTo(-54, 88);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Gold accent arc on box
  ctx.strokeStyle = "#FACC15";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-58, 18);
  ctx.quadraticCurveTo(0, 40, 58, 18);
  ctx.stroke();

  ctx.restore();
}

function drawPizzaPressFiveItemsCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  cy: number
): void {
  const drawItemLabel = (lx: number, ly: number, text: string) => {
    ctx.save();
    ctx.font = '800 22px "Inter", "Segoe UI", Arial, sans-serif';
    const textW = Math.max(124, ctx.measureText(text).width + 34);
    drawRoundedRect(ctx, lx - textW / 2, ly - 18, textW, 36, 18);
    ctx.fillStyle = "rgba(15, 3, 3, 0.88)";
    ctx.fill();
    ctx.strokeStyle = "#FACC15";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, lx, ly + 1);
    ctx.restore();
  };

  // 1. BURGER (top-left)
  ctx.save();
  ctx.translate(w * 0.24, cy - 122);
  ctx.scale(0.86, 0.86);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 18;
  drawRoundedRect(ctx, -96, 46, 192, 40, 16);
  ctx.fillStyle = "#D97706";
  ctx.fill();
  ctx.shadowColor = "transparent";
  drawRoundedRect(ctx, -104, 22, 208, 30, 14);
  ctx.fillStyle = "#4A210D";
  ctx.fill();
  ctx.fillStyle = "#FACC15";
  ctx.beginPath();
  ctx.moveTo(-100, 18);
  ctx.lineTo(100, 18);
  ctx.lineTo(54, 44);
  ctx.lineTo(0, 26);
  ctx.lineTo(-54, 44);
  ctx.lineTo(-100, 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#22C55E";
  drawRoundedRect(ctx, -102, 2, 204, 16, 8);
  ctx.fill();
  ctx.fillStyle = "#F59E0B";
  ctx.beginPath();
  ctx.arc(0, 4, 96, Math.PI, 0, false);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  drawItemLabel(w * 0.24, cy - 22, "BURGER");

  // 2. SHAWARMA (top-right)
  ctx.save();
  ctx.translate(w * 0.76, cy - 122);
  ctx.rotate(-0.22);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 18;
  drawRoundedRect(ctx, -56, -86, 112, 162, 26);
  ctx.fillStyle = "#FDE68A";
  ctx.fill();
  ctx.shadowColor = "transparent";
  // Toasted grill stripes
  ctx.strokeStyle = "#B45309";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-36, -54);
  ctx.lineTo(36, -34);
  ctx.moveTo(-40, -24);
  ctx.lineTo(38, -4);
  ctx.stroke();
  // Chicken / lettuce / garlic filling at top
  ctx.fillStyle = "#B91C1C";
  ctx.beginPath();
  ctx.arc(-18, -74, 24, 0, Math.PI * 2);
  ctx.arc(18, -74, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#22C55E";
  ctx.beginPath();
  ctx.arc(0, -82, 22, 0, Math.PI * 2);
  ctx.fill();
  // Wrapper foil lower half
  drawRoundedRect(ctx, -58, 4, 116, 78, 16);
  ctx.fillStyle = "#DC2626";
  ctx.fill();
  ctx.strokeStyle = "#FACC15";
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.restore();
  drawItemLabel(w * 0.76, cy - 22, "SHAWARMA");

  // 3. GIANT PIZZA (center largest hero item)
  ctx.save();
  ctx.translate(w * 0.5, cy + 16);
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 28;
  ctx.beginPath();
  ctx.arc(0, 0, 150, 0, Math.PI * 2);
  ctx.fillStyle = "#D97706";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.beginPath();
  ctx.arc(0, 0, 132, 0, Math.PI * 2);
  ctx.fillStyle = "#EF4444";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 122, 0, Math.PI * 2);
  ctx.fillStyle = "#FDE047";
  ctx.fill();
  // Slice seams
  ctx.strokeStyle = "rgba(180, 83, 9, 0.35)";
  ctx.lineWidth = 3;
  for (let a = 0; a < 4; a++) {
    const rad = (a * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(rad) * -122, Math.sin(rad) * -122);
    ctx.lineTo(Math.cos(rad) * 122, Math.sin(rad) * 122);
    ctx.stroke();
  }
  const pepperonis: Array<[number, number, number]> = [
    [-46, -48, 18],
    [42, -52, 19],
    [-64, 18, 17],
    [58, 22, 18],
    [0, -8, 20],
    [-22, 68, 16],
    [34, 72, 16],
  ];
  for (const [px, py, pr] of pepperonis) {
    ctx.fillStyle = "#B91C1C";
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  drawItemLabel(w * 0.5, cy + 188, "PIZZA");

  // 4. CHEESE FRIES (bottom-left)
  ctx.save();
  ctx.translate(w * 0.22, cy + 150);
  ctx.scale(0.84, 0.84);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 18;
  const fries: Array<[number, number, number, number]> = [
    [-50, -86, 17, -0.18],
    [-30, -104, 17, -0.09],
    [-10, -112, 18, -0.02],
    [12, -108, 18, 0.05],
    [32, -98, 17, 0.12],
    [50, -84, 16, 0.2],
  ];
  for (const [fx, fy, fw, rot] of fries) {
    ctx.save();
    ctx.translate(fx, fy + 46);
    ctx.rotate(rot);
    drawRoundedRect(ctx, -fw / 2, -52, fw, 108, 5);
    ctx.fillStyle = "#FACC15";
    ctx.fill();
    ctx.restore();
  }
  // Melted cheese drizzle over fries
  ctx.strokeStyle = "#F59E0B";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-48, -42);
  ctx.quadraticCurveTo(-18, -22, 0, -40);
  ctx.quadraticCurveTo(24, -18, 48, -38);
  ctx.stroke();
  ctx.fillStyle = "#DC2626";
  ctx.beginPath();
  ctx.moveTo(-70, -12);
  ctx.quadraticCurveTo(0, 10, 70, -12);
  ctx.lineTo(50, 82);
  ctx.lineTo(-50, 82);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  drawItemLabel(w * 0.22, cy + 244, "CHEESE FRIES");

  // 5. COLD DRINK (bottom-right)
  ctx.save();
  ctx.translate(w * 0.78, cy + 150);
  ctx.scale(0.86, 0.86);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 18;
  // Straw
  ctx.strokeStyle = "#FACC15";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(14, -54);
  ctx.lineTo(38, -112);
  ctx.lineTo(66, -122);
  ctx.stroke();
  // Glass cup
  ctx.fillStyle = "#3B0A0A";
  ctx.beginPath();
  ctx.moveTo(-48, -56);
  ctx.lineTo(48, -56);
  ctx.lineTo(36, 78);
  ctx.lineTo(-36, 78);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#E2E8F0";
  ctx.lineWidth = 5;
  ctx.stroke();
  // Ice dome & highlight
  ctx.fillStyle = "rgba(248, 250, 252, 0.88)";
  ctx.beginPath();
  ctx.arc(-16, -64, 18, 0, Math.PI * 2);
  ctx.arc(14, -68, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  drawRoundedRect(ctx, -30, -34, 14, 92, 6);
  ctx.fill();
  ctx.restore();
  drawItemLabel(w * 0.78, cy + 244, "COLD DRINK");
}

function renderPizzaPressPoster(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fields: PosterFields,
  lines: string[],
  hasAiBackground: boolean
): void {
  const p = fields.palette;
  const padX = 56;
  const contentW = w - padX * 2;

  if (!hasAiBackground) {
    ctx.save();
    ctx.translate(w / 2, h * 0.48);
    ctx.fillStyle = "rgba(250, 204, 21, 0.08)";
    for (let i = 0; i < 12; i++) {
      ctx.rotate((Math.PI * 2) / 12);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-75, -w);
      ctx.lineTo(75, -w);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Framing accents
  ctx.fillStyle = p.yellow;
  ctx.fillRect(0, 0, w * 0.65, 16);
  ctx.fillStyle = p.red;
  ctx.fillRect(w * 0.65, 0, w * 0.35, 16);

  // Subtle top scrim over AI photography so giant 3D title stays super crisp
  if (hasAiBackground) {
    const topScrim = ctx.createLinearGradient(0, 0, 0, 290);
    topScrim.addColorStop(0, "rgba(18, 2, 2, 0.86)");
    topScrim.addColorStop(1, "rgba(18, 2, 2, 0)");
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, w, 290);
  }

  // 1. TOP BIG 3D TITLE ("Pizza Press")
  const brandTitle = fields.brand || fields.headline || lines[0] || "Pizza Press";
  const tFit = fitFont(ctx, brandTitle, 900, 114, 58, contentW, 2);
  let cursorY = 54;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = tFit.font;
  tFit.lines.forEach((line, idx) => {
    const ly = cursorY + idx * tFit.size * 1.04;
    // 3D depth extrusion layers
    for (let depth = 8; depth >= 1; depth--) {
      ctx.fillStyle = depth > 4 ? "#450A0A" : "#9A3412";
      ctx.fillText(line, w / 2 + depth, ly + depth * 1.2);
    }
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#7C2D12";
    if (typeof ctx.strokeText === "function") {
      ctx.strokeText(line, w / 2, ly);
    }
    ctx.fillStyle = idx === 0 ? p.yellow : p.white;
    ctx.fillText(line, w / 2, ly);
  });
  ctx.restore();
  cursorY += tFit.lines.length * tFit.size * 1.04 + 18;

  if (fields.ribbon || fields.subtitle) {
    const sub = fields.ribbon || fields.subtitle || "";
    const sFit = fitFont(ctx, sub, 800, 34, 20, contentW - 80, 1);
    ctx.save();
    ctx.fillStyle = p.white;
    ctx.font = sFit.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 10;
    ctx.fillText(sFit.lines[0], w / 2, cursorY);
    ctx.restore();
    cursorY += sFit.size + 18;
  }

  // 2. CENTER: 5 Hero Items (only drawn when deterministic / no AI background)
  if (!hasAiBackground) {
    const centerY = Math.max(cursorY + 230, Math.round(h * 0.50));
    drawPizzaPressFiveItemsCanvas(ctx, w, centerY);
  }

  // Optional CTA right above footer
  const footerH = 148;
  if (fields.cta) {
    const ctaW = 420;
    const ctaH = 74;
    const ctaY = h - footerH - ctaH - 22;
    ctx.save();
    drawRoundedRect(ctx, (w - ctaW) / 2, ctaY, ctaW, ctaH, 37);
    ctx.fillStyle = p.red;
    ctx.fill();
    ctx.strokeStyle = p.yellow;
    ctx.lineWidth = 4;
    ctx.stroke();
    const cFit = fitFont(ctx, fields.cta, 900, 34, 22, ctaW - 40, 1);
    ctx.fillStyle = p.white;
    ctx.font = cFit.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(cFit.lines[0], w / 2, ctaY + ctaH / 2 + 1);
    ctx.restore();
  }

  // 3. BOTTOM FOOTER BAR — strictly ordered: 1) Contact, 2) Location, 3) WhatsApp
  const fy = h - footerH;
  ctx.save();
  ctx.fillStyle = "rgba(18, 4, 4, 0.96)";
  ctx.fillRect(0, fy, w, footerH);
  ctx.fillStyle = p.yellow;
  ctx.fillRect(0, fy, w, 6);

  const colW = (w - 64) / 3;
  const cols: Array<{
    kind: "contact" | "location" | "whatsapp";
    label: string;
    value?: string;
  }> = [
    { kind: "contact", label: fields.contactLabel || "CONTACT", value: fields.contact },
    { kind: "location", label: fields.addressLabel || "LOCATION", value: fields.address },
    { kind: "whatsapp", label: fields.whatsappLabel || "WHATSAPP", value: fields.whatsapp },
  ];

  cols.forEach((col, idx) => {
    const cx = 32 + idx * colW + colW / 2;
    const iconY = fy + 44;

    if (idx > 0) {
      ctx.strokeStyle = "rgba(250, 204, 21, 0.25)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(32 + idx * colW, fy + 22);
      ctx.lineTo(32 + idx * colW, h - 20);
      ctx.stroke();
    }

    if (col.kind === "contact") {
      ctx.fillStyle = p.yellow;
      ctx.beginPath();
      ctx.arc(cx - 58, iconY, 18, 0, Math.PI * 2);
      ctx.fill();
      drawPhoneIcon(ctx, cx - 58, iconY, 18, "#180303");
    } else if (col.kind === "location") {
      ctx.fillStyle = p.red;
      ctx.beginPath();
      ctx.arc(cx - 64, iconY, 18, 0, Math.PI * 2);
      ctx.fill();
      drawLocationPin(ctx, cx - 64, iconY, 18, p.white, p.red);
    } else {
      drawWhatsAppIcon(ctx, cx - 68, iconY, 34, "#22C55E", "#FFFFFF");
    }

    ctx.fillStyle = p.yellow;
    ctx.font = '800 20px "Inter", "Segoe UI", Arial, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(col.label, cx - 34, iconY + 1);

    if (col.value) {
      const vFit = fitFont(ctx, col.value, 700, 23, 15, colW - 26, 2);
      ctx.fillStyle = p.white;
      ctx.font = vFit.font;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      vFit.lines.forEach((ln, li) => {
        ctx.fillText(ln, cx, fy + 76 + li * (vFit.size * 1.18));
      });
    }
  });
  ctx.restore();
}

function renderFastFoodPoster(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fields: PosterFields,
  lines: string[]
): void {
  const p = fields.palette;
  const padX = 64;
  const contentW = w - padX * 2;

  // Radial sunburst rays for energetic fast-food promo look
  ctx.save();
  ctx.translate(w / 2, h * 0.44);
  ctx.fillStyle = "rgba(250, 204, 21, 0.08)";
  for (let i = 0; i < 12; i++) {
    ctx.rotate((Math.PI * 2) / 12);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-75, -w);
    ctx.lineTo(75, -w);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Top & bottom gold/red framing bars
  ctx.fillStyle = p.yellow;
  ctx.fillRect(0, 0, w * 0.65, 16);
  ctx.fillStyle = p.red;
  ctx.fillRect(w * 0.65, 0, w * 0.35, 16);
  ctx.fillStyle = p.red;
  ctx.fillRect(0, h - 16, w * 0.35, 16);
  ctx.fillStyle = p.yellow;
  ctx.fillRect(w * 0.35, h - 16, w * 0.65, 16);

  // Subtle inner gold frame
  ctx.save();
  ctx.strokeStyle = "rgba(250, 204, 21, 0.42)";
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 28, 38, w - 56, h - 76, 30);
  ctx.stroke();
  ctx.restore();

  let cursorY = 82;

  // Optional brand band
  if (fields.brand) {
    const bFit = fitFont(ctx, fields.brand, 900, 42, 24, contentW - 40, 1);
    ctx.save();
    ctx.fillStyle = p.yellow;
    ctx.font = bFit.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(bFit.lines[0], w / 2, cursorY);
    ctx.restore();
    cursorY += bFit.size + 26;
  }

  // Headline (e.g. BURGER PIZZA FRIES)
  const headlineText = fields.headline || lines[0] || "";
  if (headlineText) {
    const hFit = fitFont(ctx, headlineText, 900, 108, 52, contentW, 2);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.font = hFit.font;
    hFit.lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? p.white : p.yellow;
      ctx.fillText(line, w / 2, cursorY + idx * hFit.size * 1.05);
    });
    ctx.restore();
    cursorY += hFit.lines.length * hFit.size * 1.05 + 30;
  }

  // Golden ribbon badge (e.g. SPECIAL COMBO DEAL)
  const ribbonText = fields.ribbon || (lines.length >= 2 && lines[1] !== fields.cta ? lines[1] : "");
  if (ribbonText) {
    const rFit = fitFont(ctx, ribbonText, 900, 48, 26, contentW - 100, 1);
    const ribW = Math.min(contentW, Math.max(460, ctx.measureText(rFit.lines[0]).width + 110));
    const ribH = 88;
    const ribX = (w - ribW) / 2;
    const skew = 22;

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.moveTo(ribX + skew, cursorY);
    ctx.lineTo(ribX + ribW, cursorY);
    ctx.lineTo(ribX + ribW - skew, cursorY + ribH);
    ctx.lineTo(ribX, cursorY + ribH);
    ctx.closePath();
    ctx.fillStyle = p.yellow;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = p.white;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = "#1F0404";
    ctx.font = rFit.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(rFit.lines[0], w / 2, cursorY + ribH / 2 + 2);
    ctx.restore();
    cursorY += ribH + 34;
  }

  // Optional subtitle
  if (fields.subtitle) {
    const sFit = fitFont(ctx, fields.subtitle, 700, 32, 20, contentW - 40, 2);
    ctx.save();
    ctx.fillStyle = p.muted;
    ctx.font = sFit.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    sFit.lines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, cursorY + idx * sFit.size * 1.24);
    });
    ctx.restore();
    cursorY += sFit.lines.length * sFit.size * 1.24 + 28;
  }

  // Deterministic Burger / Pizza / Fries vector showcase
  const artworkCenterY = Math.max(cursorY + 150, Math.min(770, h * 0.56));
  drawFastFoodArtworkCanvas(ctx, w, artworkCenterY);

  // Bottom CTA button (e.g. ORDER NOW)
  const ctaText = fields.cta || "";
  const footerReserve = fields.contact || fields.address ? 120 : 48;
  const ctaY = Math.min(h - footerReserve - 116, Math.max(artworkCenterY + 170, h - 255));

  if (ctaText) {
    const ctaW = Math.min(contentW - 140, 560);
    const ctaH = 104;
    const ctaX = (w - ctaW) / 2;

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    drawRoundedRect(ctx, ctaX, ctaY, ctaW, ctaH, 52);
    const btnGrad = ctx.createLinearGradient(ctaX, ctaY, ctaX + ctaW, ctaY + ctaH);
    btnGrad.addColorStop(0, "#EF4444");
    btnGrad.addColorStop(1, "#991B1B");
    ctx.fillStyle = btnGrad;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = p.yellow;
    ctx.lineWidth = 6;
    ctx.stroke();

    const cFit = fitFont(ctx, ctaText, 900, 52, 28, ctaW - 70, 1);
    ctx.fillStyle = p.white;
    ctx.font = cFit.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(cFit.lines[0], w / 2, ctaY + ctaH / 2 + 2);
    ctx.restore();
  }

  // Optional contact / address footer
  if (fields.contact || fields.address) {
    const footText = [fields.contact, fields.address].filter(Boolean).join("  •  ");
    const fFit = fitFont(ctx, footText, 700, 28, 18, contentW, 1);
    ctx.save();
    ctx.fillStyle = p.yellow;
    ctx.font = fFit.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(fFit.lines[0], w / 2, h - 68);
    ctx.restore();
  }
}

function escapeXml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function svgSplitLines(text: string, maxChars: number, maxLines = 2): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxChars || out.length >= maxLines - 1) {
      cur = next;
    } else {
      if (cur) out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out.length ? out : [text];
}

function utf8ToBase64(str: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(str, "utf8").toString("base64");
  }
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Deterministic, zero-network, XML-escaped SVG poster renderer.
 * Used as the guaranteed server-side fallback when all AI image providers/keys fail
 * (and in headless/non-canvas environments) so poster requests always succeed cleanly.
 */
export function renderDeterministicPosterSvg(plan: PosterTextPlan): string {
  const w = POSTER_CANVAS_WIDTH;
  const h = POSTER_CANVAS_HEIGHT;
  const { fields, lines } = plan;
  const p = fields.palette;

  if (fields.isPizzaPress) {
    const brandTitle = fields.brand || fields.headline || lines[0] || "Pizza Press";
    const subText = fields.ribbon || fields.subtitle || "";
    const fy = h - 148;
    const footerCols: Array<{
      kind: "contact" | "location" | "whatsapp";
      label: string;
      value?: string;
    }> = [
      { kind: "contact", label: fields.contactLabel || "CONTACT", value: fields.contact },
      { kind: "location", label: fields.addressLabel || "LOCATION", value: fields.address },
      { kind: "whatsapp", label: fields.whatsappLabel || "WHATSAPP", value: fields.whatsapp },
    ];
    const colW = (w - 64) / 3;
    const footerSvg = footerCols
      .map((col, idx) => {
        const cx = Math.round(32 + idx * colW + colW / 2);
        const iconY = fy + 44;
        const iconSvg =
          col.kind === "contact"
            ? `<circle cx="${cx - 58}" cy="${iconY}" r="18" fill="${p.yellow}"/><path d="M${cx - 63},${iconY - 7} L${cx - 52},${iconY + 6}" stroke="#180303" stroke-width="5" stroke-linecap="round"/>`
            : col.kind === "location"
            ? `<circle cx="${cx - 64}" cy="${iconY}" r="18" fill="${p.red}"/><path d="M${cx - 64},${iconY + 9} C${cx - 72},${iconY} ${cx - 72},${iconY - 9} ${cx - 64},${iconY - 9} C${cx - 56},${iconY - 9} ${cx - 56},${iconY} ${cx - 64},${iconY + 9} Z" fill="#FFFFFF"/><circle cx="${cx - 64}" cy="${iconY - 2}" r="3.5" fill="${p.red}"/>`
            : `<circle cx="${cx - 68}" cy="${iconY}" r="17" fill="#22C55E"/><path d="M${cx - 79},${iconY + 12} L${cx - 82},${iconY + 17} L${cx - 72},${iconY + 15} Z" fill="#22C55E"/><path d="M${cx - 72},${iconY - 6} L${cx - 63},${iconY + 5}" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>`;
        const divider =
          idx > 0
            ? `<line x1="${Math.round(32 + idx * colW)}" y1="${fy + 22}" x2="${Math.round(32 + idx * colW)}" y2="${h - 20}" stroke="${p.yellow}" stroke-opacity="0.25" stroke-width="2"/>`
            : "";
        const valSvg = col.value
          ? `<text x="${cx}" y="${fy + 102}" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="700" font-size="22">${escapeXml(col.value)}</text>`
          : "";
        return `${divider}${iconSvg}<text x="${cx - 34}" y="${iconY + 7}" text-anchor="start" fill="${p.yellow}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="20">${escapeXml(col.label)}</text>${valSvg}`;
      })
      .join("\n  ");

    const titleY = 148;
    const subSvg = subText
      ? `<text x="540" y="218" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="34">${escapeXml(subText)}</text>`
      : "";
    const cy = 670;
    const ctaSvg = fields.cta
      ? `<g filter="url(#shadow)"><rect x="330" y="${fy - 98}" width="420" height="72" rx="36" fill="${p.red}" stroke="${p.yellow}" stroke-width="4"/><text x="540" y="${fy - 50}" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="34">${escapeXml(fields.cta)}</text></g>`
      : "";

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <radialGradient id="ppBg" cx="50%" cy="46%" r="72%">
      <stop offset="0%" stop-color="#991B1B"/>
      <stop offset="52%" stop-color="#450A0A"/>
      <stop offset="100%" stop-color="#140303"/>
    </radialGradient>
    <filter id="shadow" x="-15%" y="-15%" width="130%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#000000" flood-opacity="0.65"/>
    </filter>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#ppBg)"/>
  <rect x="0" y="0" width="702" height="16" fill="${p.yellow}"/>
  <rect x="702" y="0" width="378" height="16" fill="${p.red}"/>
  <text x="546" y="${titleY + 8}" text-anchor="middle" fill="#450A0A" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="110">${escapeXml(brandTitle)}</text>
  <text x="540" y="${titleY}" text-anchor="middle" fill="${p.yellow}" stroke="#7C2D12" stroke-width="3" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="110" filter="url(#shadow)">${escapeXml(brandTitle)}</text>
  ${subSvg}
  <!-- 1) BURGER top-left -->
  <g transform="translate(260,${cy - 122}) scale(0.86)" filter="url(#shadow)">
    <rect x="-96" y="46" width="192" height="40" rx="16" fill="#D97706"/>
    <rect x="-104" y="22" width="208" height="30" rx="14" fill="#4A210D"/>
    <polygon points="-100,18 100,18 54,44 0,26 -54,44 -100,26" fill="#FACC15"/>
    <rect x="-102" y="2" width="204" height="16" rx="8" fill="#22C55E"/>
    <path d="M-96,4 A96,96 0 0,1 96,4 Z" fill="#F59E0B"/>
  </g>
  <rect x="190" y="${cy - 40}" width="140" height="36" rx="18" fill="#120404" stroke="#FACC15" stroke-width="2.5"/>
  <text x="260" y="${cy - 15}" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="22">BURGER</text>
  <!-- 2) SHAWARMA top-right -->
  <g transform="translate(820,${cy - 122}) rotate(-12)" filter="url(#shadow)">
    <rect x="-56" y="-86" width="112" height="162" rx="26" fill="#FDE68A"/>
    <circle cx="-18" cy="-74" r="24" fill="#B91C1C"/>
    <circle cx="18" cy="-74" r="24" fill="#B91C1C"/>
    <circle cx="0" cy="-82" r="22" fill="#22C55E"/>
    <rect x="-58" y="4" width="116" height="78" rx="16" fill="#DC2626" stroke="#FACC15" stroke-width="3.5"/>
  </g>
  <rect x="730" y="${cy - 40}" width="180" height="36" rx="18" fill="#120404" stroke="#FACC15" stroke-width="2.5"/>
  <text x="820" y="${cy - 15}" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="22">SHAWARMA</text>
  <!-- 3) PIZZA center largest -->
  <g transform="translate(540,${cy + 16})" filter="url(#shadow)">
    <circle cx="0" cy="0" r="150" fill="#D97706"/>
    <circle cx="0" cy="0" r="132" fill="#EF4444"/>
    <circle cx="0" cy="0" r="122" fill="#FDE047"/>
    <circle cx="-46" cy="-48" r="18" fill="#B91C1C"/><circle cx="42" cy="-52" r="19" fill="#B91C1C"/>
    <circle cx="-64" cy="18" r="17" fill="#B91C1C"/><circle cx="58" cy="22" r="18" fill="#B91C1C"/>
    <circle cx="0" cy="-8" r="20" fill="#B91C1C"/><circle cx="-22" cy="68" r="16" fill="#B91C1C"/>
    <circle cx="34" cy="72" r="16" fill="#B91C1C"/>
  </g>
  <rect x="470" y="${cy + 170}" width="140" height="36" rx="18" fill="#120404" stroke="#FACC15" stroke-width="2.5"/>
  <text x="540" y="${cy + 195}" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="22">PIZZA</text>
  <!-- 4) CHEESE FRIES bottom-left -->
  <g transform="translate(238,${cy + 150}) scale(0.84)" filter="url(#shadow)">
    <rect x="-56" y="-88" width="17" height="108" rx="5" fill="#FACC15" transform="rotate(-10 -47 -30)"/>
    <rect x="-32" y="-104" width="17" height="114" rx="5" fill="#FACC15" transform="rotate(-5 -23 -45)"/>
    <rect x="-8" y="-110" width="18" height="118" rx="5" fill="#FACC15"/>
    <rect x="14" y="-104" width="17" height="114" rx="5" fill="#FACC15" transform="rotate(6 22 -45)"/>
    <rect x="36" y="-92" width="17" height="108" rx="5" fill="#FACC15" transform="rotate(12 44 -36)"/>
    <path d="M-70,-12 Q0,10 70,-12 L50,82 L-50,82 Z" fill="#DC2626"/>
  </g>
  <rect x="130" y="${cy + 226}" width="216" height="36" rx="18" fill="#120404" stroke="#FACC15" stroke-width="2.5"/>
  <text x="238" y="${cy + 251}" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="22">CHEESE FRIES</text>
  <!-- 5) COLD DRINK bottom-right -->
  <g transform="translate(842,${cy + 150}) scale(0.86)" filter="url(#shadow)">
    <path d="M14,-54 L38,-112 L66,-122" fill="none" stroke="#FACC15" stroke-width="10" stroke-linecap="round"/>
    <path d="M-48,-56 L48,-56 L36,78 L-36,78 Z" fill="#3B0A0A" stroke="#E2E8F0" stroke-width="5"/>
    <circle cx="-16" cy="-64" r="18" fill="#F8FAFC" opacity="0.9"/>
    <circle cx="14" cy="-68" r="20" fill="#F8FAFC" opacity="0.9"/>
  </g>
  <rect x="742" y="${cy + 226}" width="200" height="36" rx="18" fill="#120404" stroke="#FACC15" stroke-width="2.5"/>
  <text x="842" y="${cy + 251}" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="22">COLD DRINK</text>
  ${ctaSvg}
  <rect x="0" y="${fy}" width="${w}" height="148" fill="#120404"/>
  <rect x="0" y="${fy}" width="${w}" height="6" fill="${p.yellow}"/>
  ${footerSvg}
</svg>`;
  }

  if (fields.isFastFood && fields.checklist.length === 0) {
    const headlineText = fields.headline || lines[0] || "";
    const headlineLines = svgSplitLines(headlineText, 12, 2);
    const headlineSize = headlineLines.length > 1 ? 92 : headlineText.length > 14 ? 76 : 96;
    const ribbonText = fields.ribbon || (lines.length >= 2 && lines[1] !== fields.cta ? lines[1] : "");
    const ctaText = fields.cta || "";
    const brandText = fields.brand || "";
    const subText = fields.subtitle || "";
    const footText = [fields.contact, fields.address].filter(Boolean).join(" • ");

    let curY = brandText ? 148 : 112;
    const brandSvg = brandText
      ? `<text x="540" y="96" text-anchor="middle" fill="${p.yellow}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="38">${escapeXml(brandText)}</text>`
      : "";
    const headlineSvg = headlineLines
      .map((ln, idx) => {
        const y = curY + idx * (headlineSize * 1.08) + headlineSize * 0.85;
        return `<text x="540" y="${Math.round(y)}" text-anchor="middle" fill="${idx === 0 ? p.white : p.yellow}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="${headlineSize}" filter="url(#shadow)">${escapeXml(ln)}</text>`;
      })
      .join("");
    curY += headlineLines.length * (headlineSize * 1.08) + 36;

    const ribbonSvg = ribbonText
      ? `<g filter="url(#shadow)"><polygon points="150,${Math.round(curY)} 952,${Math.round(curY)} 930,${Math.round(curY + 86)} 128,${Math.round(curY + 86)}" fill="${p.yellow}" stroke="${p.white}" stroke-width="4"/><text x="540" y="${Math.round(curY + 56)}" text-anchor="middle" fill="#1F0404" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="${ribbonText.length > 22 ? 36 : 46}">${escapeXml(ribbonText)}</text></g>`
      : "";
    if (ribbonText) curY += 120;

    const subSvg = subText
      ? `<text x="540" y="${Math.round(curY + 26)}" text-anchor="middle" fill="${p.muted}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="700" font-size="30">${escapeXml(subText)}</text>`
      : "";
    if (subText) curY += 62;

    const artY = Math.max(Math.round(curY + 145), 760);
    const ctaY = Math.min(h - (footText ? 228 : 196), Math.max(artY + 185, 1020));

    const ctaSvg = ctaText
      ? `<g filter="url(#shadow)"><rect x="250" y="${ctaY}" width="580" height="106" rx="53" fill="url(#ctaGrad)" stroke="${p.yellow}" stroke-width="6"/><text x="540" y="${ctaY + 70}" text-anchor="middle" fill="${p.white}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="52">${escapeXml(ctaText)}</text></g>`
      : "";
    const footSvg = footText
      ? `<text x="540" y="${h - 62}" text-anchor="middle" fill="${p.yellow}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="700" font-size="26">${escapeXml(footText)}</text>`
      : "";

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <radialGradient id="ffBg" cx="50%" cy="44%" r="72%">
      <stop offset="0%" stop-color="#991B1B"/>
      <stop offset="52%" stop-color="#450A0A"/>
      <stop offset="100%" stop-color="#180303"/>
    </radialGradient>
    <linearGradient id="ctaGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#EF4444"/>
      <stop offset="100%" stop-color="#991B1B"/>
    </linearGradient>
    <filter id="shadow" x="-15%" y="-15%" width="130%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#000000" flood-opacity="0.6"/>
    </filter>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#ffBg)"/>
  <g fill="#FACC15" opacity="0.08" transform="translate(540,590)">
    <polygon points="0,0 -70,-820 70,-820"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(30)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(60)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(90)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(120)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(150)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(180)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(210)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(240)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(270)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(300)"/>
    <polygon points="0,0 -70,-820 70,-820" transform="rotate(330)"/>
  </g>
  <rect x="0" y="0" width="702" height="16" fill="${p.yellow}"/>
  <rect x="702" y="0" width="378" height="16" fill="${p.red}"/>
  <rect x="0" y="${h - 16}" width="378" height="16" fill="${p.red}"/>
  <rect x="378" y="${h - 16}" width="702" height="16" fill="${p.yellow}"/>
  <rect x="28" y="38" width="${w - 56}" height="${h - 76}" rx="30" fill="none" stroke="${p.yellow}" stroke-opacity="0.42" stroke-width="4"/>
  ${brandSvg}
  ${headlineSvg}
  ${ribbonSvg}
  ${subSvg}
  <g transform="translate(248,${artY})" filter="url(#shadow)">
    <rect x="-96" y="46" width="192" height="42" rx="18" fill="#D97706"/>
    <rect x="-104" y="22" width="208" height="30" rx="14" fill="#4A210D"/>
    <polygon points="-100,18 100,18 100,28 52,28 32,46 12,28 -42,28 -64,48 -82,28 -100,28" fill="#FACC15"/>
    <rect x="-92" y="6" width="184" height="15" rx="7" fill="#DC2626"/>
    <path d="M-104,8 Q-91,-12 -78,8 Q-65,-12 -52,8 Q-39,-12 -26,8 Q-13,-12 0,8 Q13,-12 26,8 Q39,-12 52,8 Q65,-12 78,8 Q91,-12 104,8 L104,14 L-104,14 Z" fill="#22C55E"/>
    <path d="M-96,0 A96,96 0 0,1 96,0 Z" fill="#F59E0B"/>
    <ellipse cx="-28" cy="-56" rx="34" ry="13" fill="#FCD34D" transform="rotate(-18 -28 -56)"/>
    <ellipse cx="-44" cy="-24" rx="8" ry="3.8" fill="#FEF3C7"/>
    <ellipse cx="-12" cy="-46" rx="8" ry="3.8" fill="#FEF3C7"/>
    <ellipse cx="22" cy="-38" rx="8" ry="3.8" fill="#FEF3C7"/>
    <ellipse cx="52" cy="-18" rx="8" ry="3.8" fill="#FEF3C7"/>
  </g>
  <g transform="translate(540,${artY + 4}) rotate(-10)" filter="url(#shadow)">
    <path d="M0,-102 L86,68 Q0,96 -86,68 Z" fill="#FACC15"/>
    <path d="M0,-80 L68,55 Q0,77 -68,55 Z" fill="#EF4444"/>
    <path d="M0,-74 L62,51 Q0,70 -62,51 Z" fill="#FDE047"/>
    <path d="M-88,66 Q0,98 88,66" fill="none" stroke="#D97706" stroke-width="22" stroke-linecap="round"/>
    <circle cx="-6" cy="-24" r="15" fill="#B91C1C"/>
    <circle cx="22" cy="18" r="17" fill="#B91C1C"/>
    <circle cx="-26" cy="22" r="16" fill="#B91C1C"/>
    <circle cx="2" cy="36" r="13" fill="#B91C1C"/>
  </g>
  <g transform="translate(832,${artY + 4})" filter="url(#shadow)">
    <rect x="-56" y="-88" width="18" height="114" rx="5" fill="#FACC15" stroke="#CA8A04" stroke-width="2" transform="rotate(-10 -47 -30)"/>
    <rect x="-36" y="-106" width="18" height="122" rx="5" fill="#FACC15" stroke="#CA8A04" stroke-width="2" transform="rotate(-5 -27 -45)"/>
    <rect x="-14" y="-114" width="19" height="128" rx="5" fill="#FACC15" stroke="#CA8A04" stroke-width="2"/>
    <rect x="8" y="-108" width="18" height="122" rx="5" fill="#FACC15" stroke="#CA8A04" stroke-width="2" transform="rotate(4 17 -45)"/>
    <rect x="28" y="-98" width="18" height="116" rx="5" fill="#FACC15" stroke="#CA8A04" stroke-width="2" transform="rotate(9 37 -38)"/>
    <rect x="46" y="-84" width="17" height="106" rx="5" fill="#FACC15" stroke="#CA8A04" stroke-width="2" transform="rotate(14 54 -30)"/>
    <path d="M-76,-12 Q0,12 76,-12 L54,88 L-54,88 Z" fill="#DC2626"/>
    <path d="M-58,18 Q0,40 58,18" fill="none" stroke="#FACC15" stroke-width="7"/>
  </g>
  ${ctaSvg}
  ${footSvg}
</svg>`;
  }

  // Clean light/white minimal poster SVG (dark text, zero dark scrim, exact position)
  if (fields.isLightBackground && !fields.isStructuredAcademy) {
    const head = fields.headline || lines[0] || "";
    const pos = fields.textPosition || "center";
    const textY = pos === "top" ? 132 : pos === "bottom" ? h - 110 : Math.round(h / 2);
    const svgLines = head ? svgSplitLines(head, 16, 3) : [];
    const textNodes = svgLines
      .map(
        (ln, idx) =>
          `<text x="540" y="${Math.round(textY + idx * 96)}" text-anchor="middle" fill="#111827" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="84">${escapeXml(ln)}</text>`
      )
      .join("\n  ");
    const subjectSvg = buildSubjectVectorSvg(plan.backgroundPrompt || head, Math.round(w / 2), pos === "top" ? 780 : Math.round(h / 2), 1.35);
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="#FFFFFF"/>
  ${subjectSvg}
  ${textNodes}
</svg>`;
  }

  // Generic / Structured Academy deterministic SVG
  const items: string[] = [];
  let y = 84;
  if (fields.brand) {
    items.push(
      `<rect x="56" y="44" width="968" height="${fields.tagline ? 132 : 90}" rx="22" fill="#0d2552" stroke="${p.yellow}" stroke-opacity="0.6" stroke-width="3.5"/>` +
        `<text x="540" y="${fields.tagline ? 102 : 98}" text-anchor="middle" fill="${p.yellow}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="40">${escapeXml(fields.brand)}</text>` +
        (fields.tagline
          ? `<text x="540" y="148" text-anchor="middle" fill="${p.white}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="600" font-size="24">${escapeXml(fields.tagline)}</text>`
          : "")
    );
    y = fields.tagline ? 228 : 186;
  }
  const head = fields.headline || lines[0] || "";
  if (head) {
    const hLines = svgSplitLines(head, 16, 2);
    const sz = hLines.length > 1 ? 76 : 86;
    hLines.forEach((ln, idx) => {
      items.push(
        `<text x="540" y="${Math.round(y + sz * 0.8 + idx * sz * 1.08)}" text-anchor="middle" fill="${idx === 0 ? p.white : p.yellow}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="${sz}">${escapeXml(ln)}</text>`
      );
    });
    y += hLines.length * sz * 1.08 + 26;
  }
  if (fields.ribbon) {
    items.push(
      `<rect x="190" y="${Math.round(y)}" width="700" height="72" rx="14" fill="${p.red}" stroke="${p.yellow}" stroke-width="4"/>` +
        `<text x="540" y="${Math.round(y + 46)}" text-anchor="middle" fill="${p.white}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="38">${escapeXml(fields.ribbon)}</text>`
    );
    y += 102;
  }
  if (fields.subtitle) {
    items.push(
      `<text x="540" y="${Math.round(y + 28)}" text-anchor="middle" fill="${p.muted}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="700" font-size="28">${escapeXml(fields.subtitle)}</text>`
    );
    y += 62;
  }
  if (fields.checklist.length > 0) {
    const cardH = Math.max(40 + fields.checklist.length * 56, Math.min(920, (fields.tools.length || fields.duration || fields.cta ? y + 40 + fields.checklist.length * 56 : fields.contact || fields.address ? 1160 : 1260) - y)); const rowStep = Math.floor((cardH - 40) / Math.max(1, fields.checklist.length));
    items.push(`<rect x="64" y="${Math.round(y)}" width="952" height="${cardH}" rx="22" fill="${p.cardBg}" stroke="${p.yellow}" stroke-opacity="0.5" stroke-width="3"/>`);
    fields.checklist.forEach((c, idx) => {
      const cy = Math.round(y + 20 + rowStep / 2 + idx * rowStep);
      items.push(
        `<circle cx="140" cy="${cy}" r="${Math.min(30, Math.max(16, Math.floor(rowStep * 0.18)))}" fill="${p.yellow}"/>` +
          `<text x="196" y="${cy + Math.min(19, Math.max(10, Math.floor(rowStep * 0.12)))}" fill="${p.white}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="${Math.min(54, Math.max(28, Math.floor(rowStep * 0.34)))}">${escapeXml(c.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()))}</text>`
      );
    });
    y += cardH + 34;
  }
  if (fields.tools.length > 0) {
    items.push(
      `<text x="540" y="${Math.round(y + 18)}" text-anchor="middle" fill="${p.yellow}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="24">${escapeXml(fields.toolsHeading || "TOOLS YOU WILL LEARN")}</text>` +
        `<text x="540" y="${Math.round(y + 62)}" text-anchor="middle" fill="${p.white}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="26">${escapeXml(fields.tools.join("  •  "))}</text>`
    );
    y += 96;
  }
  if (fields.duration || fields.cta) {
    const ry = Math.min(1060, Math.round(y));
    if (fields.duration) {
      items.push(
        `<rect x="64" y="${ry}" width="${fields.cta ? 540 : 952}" height="92" rx="20" fill="#0d2552" stroke="${p.yellow}" stroke-width="3.5"/>` +
          `<text x="104" y="${ry + 36}" fill="${p.muted}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="18">${escapeXml(fields.durationLabel || "DURATION")}</text>` +
          `<text x="104" y="${ry + 74}" fill="${p.yellow}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="36">${escapeXml(fields.duration)}</text>`
      );
    }
    if (fields.cta) {
      const cx = fields.duration ? 630 : 250;
      const cw = fields.duration ? 386 : 580;
      items.push(
        `<rect x="${cx}" y="${ry}" width="${cw}" height="92" rx="20" fill="${p.red}" stroke="${p.yellow}" stroke-width="4"/>` +
          `<text x="${cx + cw / 2}" y="${ry + 58}" text-anchor="middle" fill="${p.white}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="38">${escapeXml(fields.cta)}</text>`
      );
    }
  }
  if (!fields.isStructuredAcademy && lines.length > 1) {
    lines.slice(1).forEach((ln) => {
      if (ln === fields.ribbon || ln === fields.subtitle || ln === fields.cta) return;
      items.push(
        `<text x="540" y="${Math.round(y + 34)}" text-anchor="middle" fill="${p.white}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="700" font-size="34">${escapeXml(ln)}</text>`
      );
      y += 58;
    });
  }
  if (fields.contact || fields.address) {
    const fy = h - 148;
    items.push(
      `<rect x="0" y="${fy}" width="${w}" height="148" fill="#040d1e"/>` +
        `<rect x="0" y="${fy}" width="702" height="8" fill="${p.yellow}"/>` +
        `<rect x="702" y="${fy}" width="378" height="8" fill="${p.red}"/>` +
        (fields.contact
          ? `<text x="64" y="${fy + 58}" fill="${p.white}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="34">${escapeXml(`${fields.contactLabel || "CONTACT"}: ${fields.contact}`)}</text>`
          : "") +
        (fields.address
          ? `<text x="64" y="${fy + 112}" fill="${p.white}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="700" font-size="24">${escapeXml(`${fields.addressLabel || "ADDRESS"}: ${fields.address}`)}</text>`
          : "")
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p.bgMid}"/>
      <stop offset="50%" stop-color="${p.bgDeep}"/>
      <stop offset="100%" stop-color="#030916"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <rect x="0" y="0" width="702" height="12" fill="${p.yellow}"/>
  <rect x="702" y="0" width="378" height="12" fill="${p.red}"/>
  ${items.join("\n  ")}
</svg>`;
}

export function buildDeterministicPosterDataUrl(plan: PosterTextPlan): string {
  const svg = renderDeterministicPosterSvg(plan);
  return `data:image/svg+xml;base64,${utf8ToBase64(svg)}`;
}

export type UniversalDesignKind =
  | "poster"
  | "banner"
  | "thumbnail"
  | "flyer"
  | "logo"
  | "image";

export interface UniversalDesignOptions {
  prompt: string;
  mediaType?: UniversalDesignKind;
  aspectRatio?: string;
  width?: number;
  height?: number;
  sizePreset?: string;
  seed?: number;
}

export interface ResolvedUniversalDimensions {
  kind: UniversalDesignKind;
  aspectRatio: string;
  width: number;
  height: number;
}

function detectUniversalDesignKind(prompt: string, explicitKind?: UniversalDesignKind): UniversalDesignKind {
  if (explicitKind) return explicitKind;
  const raw = (prompt || "").trim();
  const hasNoLogo =
    /\b(no\s+logos?|without\s+logos?|bina\s+logos?|baghair\s+logos?|logos?\s+nahi)\b|بغیر\s*لوگو|لوگو\s*نہیں/i.test(
      raw
    );
  if (/\b(banners?|youtube\s*cover|header)\b|بینر/i.test(raw)) return "banner";
  if (/\b(thumbnails?)\b|تھمب\s*نیل|تھمبنیل/i.test(raw)) return "thumbnail";
  if (/\b(posters?)\b|پوسٹر/i.test(raw)) return "poster";
  if (/\b(flyers?|brochures?)\b|فلائر/i.test(raw)) return "flyer";
  if (!hasNoLogo && (/\b(logos?|monograms?|emblems?|brand\s*marks?)\b|لوگو/i.test(raw))) {
    return "logo";
  }
  return "image";
}

export function resolveUniversalDesignDimensions(options: UniversalDesignOptions): ResolvedUniversalDimensions {
  const kind = detectUniversalDesignKind(options.prompt, options.mediaType);
  const explicitRatioMatch = (options.prompt || "").toLowerCase().match(/\b(21|16|9|4|3|5|2|1)\s*[:x×/]\s*(9|16|4|3|5|2|1)\b/);
  let ratio = (options.aspectRatio || "").trim();
  if (!ratio) {
    if (explicitRatioMatch) {
      ratio = `${explicitRatioMatch[1]}:${explicitRatioMatch[2]}`;
    } else if (options.sizePreset === "poster_4_5") {
      ratio = "4:5";
    } else if (kind === "logo") {
      ratio = "1:1";
    } else if (kind === "banner" || kind === "thumbnail") {
      ratio = "16:9";
    } else if (kind === "poster" || kind === "flyer") {
      ratio = "3:4";
    } else {
      ratio = "1:1";
    }
  }

  let width = 1080;
  let height = 1080;
  switch (ratio) {
    case "16:9":
      width = 1600;
      height = 900;
      break;
    case "21:9":
      width = 1680;
      height = 720;
      break;
    case "9:16":
      width = 1080;
      height = 1920;
      break;
    case "4:5":
      width = 1080;
      height = 1350;
      break;
    case "3:4":
      width = 1080;
      height = 1440;
      break;
    case "4:3":
      width = 1200;
      height = 900;
      break;
    case "3:2":
      width = 1350;
      height = 900;
      break;
    case "2:3":
      width = 1000;
      height = 1500;
      break;
    case "5:4":
      width = 1250;
      height = 1000;
      break;
    case "1:1":
    default:
      width = 1080;
      height = 1080;
      break;
  }

  if (typeof options.width === "number" && Number.isFinite(options.width) && options.width >= 320) {
    width = Math.min(2048, Math.round(options.width));
  }
  if (typeof options.height === "number" && Number.isFinite(options.height) && options.height >= 320) {
    height = Math.min(2048, Math.round(options.height));
  }

  return { kind, aspectRatio: ratio, width, height };
}

function resolveUniversalAccentColor(prompt: string, fallback = "#DC2626"): string {
  const lower = (prompt || "").toLowerCase();
  if (/\b(red|lal|crimson|scarlet)\b|سرخ|لال/i.test(lower)) return "#DC2626";
  if (/\b(green|sabz|emerald)\b|سبز/i.test(lower)) return "#16A34A";
  if (/\b(blue|neela|navy)\b|نیلا/i.test(lower)) return "#2563EB";
  if (/\b(gold|yellow|peela|amber)\b|سنہری|پیلا/i.test(lower)) return "#D97706";
  if (/\b(purple|violet)\b/i.test(lower)) return "#7C3AED";
  if (/\b(pink|gulabi|rose)\b/i.test(lower)) return "#DB2777";
  if (/\b(orange|narangi)\b/i.test(lower)) return "#EA580C";
  return fallback;
}

function buildSubjectVectorSvg(
  prompt: string,
  cx: number,
  cy: number,
  scale = 1
): string {
  const lower = (prompt || "").toLowerCase();
  const hasExcludedMountain =
    /\b(?:no|without|bina|baghair)\s+(?:any\s+)?(?:mountain|mountains|pahad|pahar|hills?|valley|wadi)\b|\bkoi\s+(?:mountain|mountains|pahad|pahar)\s+(?:nahi|nhi|nahin)\b/i.test(
      lower
    );

  // Bicycle / Cycle (e.g. red cycle "lal cycle" / "red bicycle")
  if (
    /\b(cycle|bicycle|bike)\b|سائیکل/i.test(lower) &&
    !/\b(?:no|without|bina|baghair)\s+(?:cycle|bicycle|bike)\b|\bkoi\s+(?:cycle|bicycle|bike)\s+(?:nahi|nhi)\b/i.test(lower)
  ) {
    const frameColor = resolveUniversalAccentColor(prompt, "#DC2626");
    return `<g transform="translate(${cx},${cy}) scale(${scale})">
      <ellipse cx="0" cy="112" rx="180" ry="16" fill="rgba(17,24,39,0.08)"/>
      <circle cx="-112" cy="48" r="64" fill="none" stroke="#111827" stroke-width="14"/>
      <circle cx="-112" cy="48" r="10" fill="#111827"/>
      <circle cx="112" cy="48" r="64" fill="none" stroke="#111827" stroke-width="14"/>
      <circle cx="112" cy="48" r="10" fill="#111827"/>
      <g stroke="#9CA3AF" stroke-width="2.5">
        <line x1="-112" y1="-12" x2="-112" y2="108"/><line x1="-172" y1="48" x2="-52" y2="48"/>
        <line x1="-154" y1="6" x2="-70" y2="90"/><line x1="-154" y1="90" x2="-70" y2="6"/>
        <line x1="112" y1="-12" x2="112" y2="108"/><line x1="52" y1="48" x2="172" y2="48"/>
        <line x1="70" y1="6" x2="154" y2="90"/><line x1="70" y1="90" x2="154" y2="6"/>
      </g>
      <path d="M-112,48 L-28,-46 L82,-46 L-8,48 Z M-28,-46 L-8,48 M112,48 L72,-78 L108,-82" fill="none" stroke="${frameColor}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M-46,-64 L-12,-64" stroke="#111827" stroke-width="14" stroke-linecap="round"/>
      <line x1="-28" y1="-46" x2="-30" y2="-64" stroke="#374151" stroke-width="8" stroke-linecap="round"/>
      <path d="M98,-82 C122,-82 126,-64 106,-60" fill="none" stroke="#111827" stroke-width="9" stroke-linecap="round"/>
      <circle cx="-8" cy="48" r="16" fill="#374151" stroke="${frameColor}" stroke-width="4"/>
    </g>`;
  }

  // Coffee / Tea / Cafe cup
  if (/\b(coffee|cafe|espresso|latte|chai|tea)\b|کافی|چائے/i.test(lower)) {
    const accent = resolveUniversalAccentColor(prompt, "#B45309");
    return `<g transform="translate(${cx},${cy}) scale(${scale})">
      <ellipse cx="0" cy="84" rx="110" ry="18" fill="#E5E7EB"/>
      <path d="M-74,-28 L74,-28 L58,64 C52,80 -52,80 -58,64 Z" fill="${accent}"/>
      <path d="M70,-12 C104,-12 104,38 64,42" fill="none" stroke="${accent}" stroke-width="14" stroke-linecap="round"/>
      <ellipse cx="0" cy="-28" rx="74" ry="16" fill="#78350F"/>
      <ellipse cx="0" cy="-28" rx="60" ry="10" fill="#D97706"/>
      <path d="M-30,-56 Q-44,-82 -24,-104 M0,-62 Q-14,-88 6,-112 M30,-56 Q16,-82 36,-104" fill="none" stroke="#D97706" stroke-width="7" stroke-linecap="round"/>
    </g>`;
  }

  // Crescent Moon & Star (Eid / Ramadan / Islamic / Night)
  if (/\b(eid|ramadan|ramzan|moon|crescent|masjid|mosque)\b|عید|رمضان|چاند/i.test(lower)) {
    return `<g transform="translate(${cx},${cy}) scale(${scale})">
      <path d="M22,-90 A90,90 0 1,0 22,90 A68,68 0 1,1 22,-90 Z" fill="#FACC15"/>
      <polygon points="56,-28 65,-8 86,-8 69,5 75,26 56,14 37,26 43,5 26,-8 47,-8" fill="#FACC15"/>
    </g>`;
  }

  // Fast food / Restaurant
  if (/\b(burger|pizza|fries|food|restaurant|biryani|shawarma|fast\s*food)\b|برگر|پیزا|کھانا/i.test(lower)) {
    return `<g transform="translate(${cx},${cy}) scale(${scale})">
      <rect x="-86" y="34" width="172" height="36" rx="16" fill="#D97706"/>
      <rect x="-92" y="12" width="184" height="26" rx="12" fill="#4A210D"/>
      <polygon points="-88,8 88,8 88,18 40,18 22,34 6,18 -40,18 -56,34 -72,18 -88,18" fill="#FACC15"/>
      <path d="M-86,4 A86,82 0 0,1 86,4 Z" fill="#F59E0B"/>
      <ellipse cx="-26" cy="-42" rx="10" ry="4" fill="#FEF3C7"/>
      <ellipse cx="18" cy="-46" rx="10" ry="4" fill="#FEF3C7"/>
      <ellipse cx="44" cy="-24" rx="9" ry="4" fill="#FEF3C7"/>
    </g>`;
  }

  // Mountain scenery ONLY when explicitly requested and NOT negated
  if (!hasExcludedMountain && /\b(pahad|pahar|mountain|mountains|peak|valley|wadi|scenery|manzar)\b|پہاڑ|وادی/i.test(lower)) {
    return `<g transform="translate(${cx},${cy}) scale(${scale})">
      <circle cx="88" cy="-68" r="34" fill="#FACC15" opacity="0.9"/>
      <polygon points="-170,86 -46,-74 78,86" fill="#1E3A8A"/>
      <polygon points="-46,-74 -12,-30 -44,-22 -64,-34" fill="#F8FAFC"/>
      <polygon points="-24,86 78,-54 176,86" fill="#2563EB"/>
      <polygon points="78,-54 106,-16 80,-10 56,-22" fill="#FFFFFF"/>
      <rect x="-185" y="84" width="370" height="16" rx="8" fill="#38BDF8" opacity="0.65"/>
    </g>`;
  }

  return "";
}

function extractUniversalLines(prompt: string, plan: PosterTextPlan | null): string[] {
  if (plan && plan.lines.length > 0) {
    return plan.lines;
  }
  const clean = (prompt || "").trim();
  const quoted = Array.from(clean.matchAll(/["“”'‘’]([^"“”'‘’]{2,90})["“”'‘’]/g))
    .map((m) => m[1].trim())
    .filter(Boolean);
  if (quoted.length > 0) {
    return Array.from(new Set(quoted)).slice(0, 4);
  }
  const labelledLines: string[] = [];
  for (const rawLine of clean.split(/\r?\n/)) {
    const m = rawLine.match(/^(?:title|headline|brand|name|naam|text|slogan|tagline|cta)\s*[:=-]\s*(.+)$/i);
    if (m && m[1].trim()) {
      labelledLines.push(m[1].trim());
    }
  }
  return Array.from(new Set(labelledLines)).slice(0, 4);
}

/**
 * Guaranteed deterministic SVG renderer covering ALL Omni creation types
 * (poster, banner, thumbnail, flyer, logo, and image) when remote AI providers fail.
 * Respects exact dimensions, exact user text verbatim (never invents fake text),
 * requested colors/background, and clean subject vector artwork.
 */
export function renderUniversalDeterministicDesignSvg(options: UniversalDesignOptions): string {
  const dims = resolveUniversalDesignDimensions(options);
  const { kind, width: w, height: h } = dims;
  const prompt = (options.prompt || "").trim();
  const plan = extractPosterTextPlan(prompt);

  // Preserve exact structured Pizza Press, fast-food & academy deterministic SVG layouts
  if (
    plan &&
    (plan.fields.isPizzaPress || plan.fields.isFastFood || plan.fields.isStructuredAcademy) &&
    (kind === "poster" || kind === "flyer" || kind === "image")
  ) {
    const baseSvg = renderDeterministicPosterSvg(plan);
    return baseSvg.replace(
      `width="${POSTER_CANVAS_WIDTH}" height="${POSTER_CANVAS_HEIGHT}"`,
      `width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"`
    );
  }

  const lower = prompt.toLowerCase();
  const isLightBg =
    Boolean(plan?.fields.isLightBackground) ||
    /\b(white\s+background|safed\s+background|plain\s+white|light\s+background|cream\s+background)\b/i.test(
      lower
    );
  const accent = resolveUniversalAccentColor(prompt, isLightBg ? "#DC2626" : "#FACC15");
  const lines = extractUniversalLines(prompt, plan);
  const textPos = plan?.fields.textPosition || (/\b(upar|top|above|header)\b/i.test(lower) ? "top" : /\b(niche|bottom|footer)\b/i.test(lower) ? "bottom" : "center");

  // 1) LOGO (1:1 minimalist emblem + exact brand text if given)
  if (kind === "logo") {
    const bgHex = isLightBg ? "#FFFFFF" : "#0F172A";
    const fgHex = isLightBg ? "#111827" : "#F8FAFC";
    const ringHex = accent;
    const brandName = lines[0] || "";
    const monogram = brandName
      ? brandName
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((word) => word[0]?.toUpperCase() || "")
          .join("")
      : "";
    const subjectSvg = buildSubjectVectorSvg(prompt, w / 2, brandName ? h * 0.42 : h * 0.5, 1.35);
    const centerEmblem =
      subjectSvg ||
      `<g transform="translate(${w / 2},${brandName ? h * 0.42 : h * 0.5})">
        <circle cx="0" cy="0" r="190" fill="none" stroke="${ringHex}" stroke-width="18"/>
        <circle cx="0" cy="0" r="154" fill="none" stroke="${fgHex}" stroke-opacity="0.22" stroke-width="4"/>
        <polygon points="0,-116 100,-58 100,58 0,116 -100,58 -100,-58" fill="${ringHex}" fill-opacity="0.18" stroke="${ringHex}" stroke-width="10"/>
        ${
          monogram
            ? `<text x="0" y="28" text-anchor="middle" fill="${fgHex}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="96">${escapeXml(monogram)}</text>`
            : `<polygon points="0,-54 46,32 -46,32" fill="${ringHex}"/>`
        }
      </g>`;
    const brandLabelSvg = brandName
      ? `<text x="${w / 2}" y="${Math.round(h * 0.78)}" text-anchor="middle" fill="${fgHex}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="${brandName.length > 16 ? 52 : 68}">${escapeXml(brandName)}</text>`
      : "";
    const subLabelSvg =
      lines.length > 1
        ? `<text x="${w / 2}" y="${Math.round(h * 0.86)}" text-anchor="middle" fill="${ringHex}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="700" font-size="32">${escapeXml(lines[1])}</text>`
        : "";

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="${bgHex}"/>
  ${centerEmblem}
  ${brandLabelSvg}
  ${subLabelSvg}
</svg>`;
  }

  // 2) BANNER / THUMBNAIL (16:9 widescreen framing)
  if (kind === "banner" || kind === "thumbnail") {
    const bgStart = isLightBg ? "#FFFFFF" : "#0A192F";
    const bgEnd = isLightBg ? "#F3F4F6" : "#112240";
    const fgHex = isLightBg ? "#111827" : "#F8FAFC";
    const hasSubject = Boolean(buildSubjectVectorSvg(prompt, 0, 0, 1));
    const artX = hasSubject && lines.length > 0 ? Math.round(w * 0.76) : Math.round(w * 0.5);
    const subjectSvg =
      buildSubjectVectorSvg(prompt, artX, Math.round(h * 0.5), 1.3) ||
      `<g opacity="0.16"><circle cx="${w - 180}" cy="160" r="240" fill="${accent}"/><circle cx="160" cy="${h - 120}" r="180" fill="${accent}"/></g>`;
    const textX = hasSubject ? 110 : Math.round(w / 2);
    const anchor = hasSubject ? "start" : "middle";
    const headline = lines[0] || "";
    const subline = lines[1] || "";
    const headLines = headline ? svgSplitLines(headline, hasSubject ? 18 : 26, 2) : [];
    const headYStart = Math.round(h * 0.44 - (headLines.length - 1) * 44);
    const headSvg = headLines
      .map(
        (ln, i) =>
          `<text x="${textX}" y="${headYStart + i * 88}" text-anchor="${anchor}" fill="${fgHex}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="76">${escapeXml(ln)}</text>`
      )
      .join("\n  ");
    const subSvg = subline
      ? `<text x="${textX}" y="${headYStart + headLines.length * 88 + 20}" text-anchor="${anchor}" fill="${accent}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="800" font-size="38">${escapeXml(subline)}</text>`
      : "";

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="bnBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bgStart}"/>
      <stop offset="100%" stop-color="${bgEnd}"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bnBg)"/>
  <rect x="0" y="0" width="${w}" height="12" fill="${accent}"/>
  <rect x="0" y="${h - 12}" width="${w}" height="12" fill="${accent}"/>
  ${subjectSvg}
  ${headSvg}
  ${subSvg}
</svg>`;
  }

  // 3) POSTER / FLYER / GENERAL IMAGE
  const bgHex = isLightBg ? "#FFFFFF" : "#0A192F";
  const fgHex = isLightBg ? "#111827" : "#F8FAFC";
  const head = lines[0] || "";
  const rest = lines.slice(1);
  const headLines = head ? svgSplitLines(head, 16, 3) : [];
  const artY =
    head && textPos === "top"
      ? Math.round(h * 0.58)
      : head && textPos === "bottom"
      ? Math.round(h * 0.38)
      : head
      ? Math.round(h * 0.62)
      : Math.round(h * 0.5);
  const subjectSvg =
    buildSubjectVectorSvg(prompt, Math.round(w / 2), artY, 1.45) ||
    (!isLightBg
      ? `<g opacity="0.16"><circle cx="${w - 140}" cy="220" r="240" fill="${accent}"/><circle cx="160" cy="${h - 180}" r="220" fill="${accent}"/></g>`
      : "");
  const headY =
    textPos === "top"
      ? 144
      : textPos === "bottom"
      ? Math.max(220, h - 130 - headLines.length * 90)
      : subjectSvg && !isLightBg
      ? 180
      : Math.round(h * 0.44);

  const textNodes = headLines
    .map(
      (ln, idx) =>
        `<text x="${Math.round(w / 2)}" y="${Math.round(headY + idx * 94)}" text-anchor="middle" fill="${fgHex}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="900" font-size="82">${escapeXml(ln)}</text>`
    )
    .join("\n  ");

  const restNodes = rest
    .map(
      (ln, idx) =>
        `<text x="${Math.round(w / 2)}" y="${Math.round(headY + headLines.length * 94 + 28 + idx * 54)}" text-anchor="middle" fill="${accent}" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="700" font-size="36">${escapeXml(ln)}</text>`
    )
    .join("\n  ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <rect width="${w}" height="${h}" fill="${bgHex}"/>
  ${!isLightBg ? `<rect x="0" y="0" width="${w}" height="14" fill="${accent}"/><rect x="0" y="${h - 14}" width="${w}" height="14" fill="${accent}"/>` : ""}
  ${subjectSvg}
  ${textNodes}
  ${restNodes}
</svg>`;
}

export function buildUniversalDeterministicFallbackDataUrl(options: UniversalDesignOptions): {
  dataUrl: string;
  mimeType: "image/svg+xml";
  kind: UniversalDesignKind;
  aspectRatio: string;
  width: number;
  height: number;
} {
  const dims = resolveUniversalDesignDimensions(options);
  const svg = renderUniversalDeterministicDesignSvg(options);
  return {
    dataUrl: `data:image/svg+xml;base64,${utf8ToBase64(svg)}`,
    mimeType: "image/svg+xml",
    kind: dims.kind,
    aspectRatio: dims.aspectRatio,
    width: dims.width,
    height: dims.height,
  };
}

/**
 * Draws the poster directly onto any CanvasRenderingContext2D (also used by unit tests).
 */
export function renderProfessionalPosterToContext(
  ctx: CanvasRenderingContext2D,
  plan: PosterTextPlan,
  backgroundImage?: HTMLImageElement | null
): void {
  const isLight = Boolean(plan.fields.isLightBackground);
  if (backgroundImage && !plan.fields.isPizzaPress) {
    drawCoverBackgroundImage(ctx, backgroundImage, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT, {
      isLightBackground: isLight,
      skipScrim: Boolean(plan.fields.isPizzaPress) || isLight || plan.fields.checklist.length > 0, zoom: plan.fields.checklist.length > 0 ? 1.12 : 1, focusY: plan.fields.checklist.length > 0 ? 0.85 : 0.5,
    });
  } else if (isLight && !plan.fields.isFastFood && !plan.fields.isStructuredAcademy) {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT);
  } else {
    drawBuiltInBackground(ctx, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT, plan.fields.palette);
  }

  if (plan.fields.isPizzaPress) {
    renderPizzaPressPoster(
      ctx,
      POSTER_CANVAS_WIDTH,
      POSTER_CANVAS_HEIGHT,
      plan.fields,
      plan.lines,
      false
    );
  } else if (plan.fields.isFastFood && plan.fields.checklist.length === 0) {
    renderFastFoodPoster(ctx, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT, plan.fields, plan.lines);
  } else if (plan.fields.isStructuredAcademy || plan.fields.checklist.length > 0) {
    renderStructuredAcademyPoster(ctx, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT, plan.fields);
  } else {
    renderGenericEventPoster(ctx, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT, plan.lines, plan.fields.palette, {
      isLightBackground: isLight,
      textPosition: plan.fields.textPosition,
    });
  }
}

export async function renderProfessionalPoster(
  plan: PosterTextPlan,
  backgroundImageUrl?: string | null
): Promise<string> {
  return renderPosterCanvas(plan, backgroundImageUrl);
}

export async function renderPosterCanvas(
  plan: PosterTextPlan,
  backgroundImageUrl?: string | null
): Promise<string> {
  if (typeof document === "undefined") {
    return backgroundImageUrl || buildDeterministicPosterDataUrl(plan);
  }

  const canvas = document.createElement("canvas");
  canvas.width = plan.fields.isLandscapeHeading ? 1600 : POSTER_CANVAS_WIDTH;
  canvas.height = plan.fields.isLandscapeHeading ? 900 : plan.fields.isLogoWithBrandText ? 1080 : POSTER_CANVAS_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return backgroundImageUrl || buildDeterministicPosterDataUrl(plan);

  let loadedImg: HTMLImageElement | null = null;
  if (backgroundImageUrl && !backgroundImageUrl.startsWith("data:image/svg+xml")) {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("poster background load failed"));
        img.src = backgroundImageUrl;
      });
      loadedImg = img;
    } catch {
      loadedImg = null;
    }
  }

  if (plan.fields.isLandscapeHeading) { if (loadedImg) { const iw=loadedImg.naturalWidth||1600, ih=loadedImg.naturalHeight||900, s=Math.max(1600/iw,900/ih); ctx.drawImage(loadedImg,(1600-iw*s)/2,(900-ih*s)/2,iw*s,ih*s); } else { ctx.fillStyle=plan.fields.palette.bgDeep; ctx.fillRect(0,0,1600,900); } const head=plan.fields.headline||plan.lines[0]||""; if(head){ ctx.fillStyle="rgba(0,0,0,0.72)"; ctx.fillRect(0,720,1600,180); ctx.fillStyle=plan.fields.palette.yellow; ctx.fillRect(0,720,1600,8); const fit=fitFont(ctx,head,900,96,44,1480,1); ctx.font=fit.font; ctx.fillStyle="#FFFFFF"; ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.fillText(fit.lines[0],800,812); } } else if (plan.fields.isLogoWithBrandText) { if (loadedImg) { const iw=loadedImg.naturalWidth||1080, ih=loadedImg.naturalHeight||1080, s=Math.max(1080/iw,880/ih); ctx.drawImage(loadedImg,(1080-iw*s)/2,(880-ih*s)/2,iw*s,ih*s); } else { ctx.fillStyle=plan.fields.palette.bgDeep; ctx.fillRect(0,0,1080,880); } const head=plan.fields.brand||plan.fields.headline||plan.lines[0]||""; ctx.fillStyle="#FFFFFF"; ctx.fillRect(0,880,1080,200); ctx.fillStyle=plan.fields.palette.yellow; ctx.fillRect(0,880,1080,8); if(head){ const fit=fitFont(ctx,head,900,96,44,980,1); ctx.font=fit.font; ctx.fillStyle=plan.fields.palette.bgDeep; ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.fillText(fit.lines[0],540,985); } } else { renderProfessionalPosterToContext(ctx, plan, loadedImg); }
  return canvas.toDataURL("image/png");
}

export async function applyPosterTextOverlay(
  imageUrl: string,
  linesOrPlan: string[] | PosterTextPlan
): Promise<string> {
  if (typeof document === "undefined") return imageUrl;

  if (Array.isArray(linesOrPlan)) {
    if (linesOrPlan.length === 0) return imageUrl;
    const synthPlan: PosterTextPlan = {
      lines: linesOrPlan,
      fields: {
        checklist: [],
        tools: [],
        extraLines: linesOrPlan.slice(1),
        palette: { ...DEFAULT_NAVY_PALETTE },
        hasPsSplash: false,
        isFastFood: false,
        isStructuredAcademy: false,
      },
      backgroundPrompt: "",
    };
    return renderPosterCanvas(synthPlan, imageUrl);
  }

  return renderPosterCanvas(linesOrPlan, imageUrl);
}
