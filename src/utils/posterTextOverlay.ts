// Deterministic 1080x1350 professional poster renderer.
// Image models truncate and misspell poster text, so for posters we ask
// Gemini for a text-free background artwork only (never a free fallback),
// and draw 100% of the user's exact text and graphic layout on canvas.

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
  extraLines: string[];
  palette: PosterPalette;
  hasPsSplash: boolean;
  isStructuredAcademy: boolean;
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
  "(?:Brand|Company\\s*\\/\\s*business\\s*name|Company\\s*name|Business\\s*name|Company|Business|Academy|Institute|School|Restaurant|Naam|Tagline|Slogan|Motto|Headline|Main\\s*title|Title|Heading|Ribbon|Course\\s*line|Badge|Offer|Subheading|Subtitle|Sub-heading|Sub|Checklist|Features|Points|Highlights|Benefits|Details|TOOLS\\s+YOU\\s+WILL\\s+LEARN|Tools|Software|Skills|Course\\s+duration|DURATION|Duration|Length|CTA|Action|Button|CONTACT|Contact|Phone|WhatsApp|Mobile|Tel|Call|Order|ADDRESS|Address|Location|Venue|Date|Time|Colors?|Colours?|Theme|Style|Font|Ratio|Size)";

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
    .replace(/\.+$/g, "")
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
  if (/\bemerald\b|\bgreen\b/.test(lower) && !/\bnavy\b|\bred\b/.test(lower)) {
    return {
      bgDeep: "#041c14",
      bgMid: "#093828",
      bgAccent: "#0f5c41",
      cardBg: "rgba(4, 24, 17, 0.88)",
      yellow: "#FACC15",
      red: "#EF4444",
      cyan: "#34D399",
      white: "#FFFFFF",
      muted: "#D1FAE5",
    };
  }
  if (/\bpurple\b|\bviolet\b/.test(lower) && !/\bnavy\b/.test(lower)) {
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
  return { ...DEFAULT_NAVY_PALETTE };
}

/**
 * Strips trailing directive lines/clauses (Join Now, Colors..., Call us at...,
 * Ab poster...) whether separated by a newline OR a period.
 */
function stripTrailingPromptDirectives(value: string): string {
  // Always keep only the first line for single-line labelled fields in multiline prompts
  const firstLine = value.split(/\r?\n/)[0] || value;
  return firstLine
    .replace(/\.\s*(?:Join\s+Now|Enroll\s+Now|Register\s+Now|Apply\s+Now|Order\s+Now|Book\s+Now|Call\s+Now|Visit\s+Us)\b.*$/i, "")
    .replace(/\s+(?:Join\s+Now|Enroll\s+Now|Register\s+Now|Apply\s+Now|Order\s+Now|Book\s+Now)\s*[!.]?$/i, "")
    .replace(/\.\s*(?:Call(?:\s+us)?(?:\s+at)?|Contact(?:\s+us)?(?:\s+at)?|WhatsApp(?:\s+us)?(?:\s+at)?)\s*(?:\+?\d[\d\s\-]{7,}).*$/i, "")
    .replace(/\.\s*(?:Colors?|Colours?|Theme|Style|Font|Ratio|Size|With\s+a?\s*Ps|Ps\s+paint\s+splash|Ab\s+poster|No\s+watermark)\b.*$/i, "")
    .replace(/\.+$/g, "")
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
    const cleaned = rawVal.replace(/^[.;\s]+/, "").replace(/[;\s]+$/, "").trim();
    if (cleaned) {
      segments.push({ key: matches[i].key, value: cleaned });
    }
  }
  return segments;
}

function splitChecklistValue(value: string): string[] {
  const stripped = cleanStrict(value);
  if (/[\/|•]/.test(stripped)) {
    return stripped
      .split(/\s*[\/|•]\s*/)
      .map((s) => cleanStrict(s))
      .filter((s) => s.length >= 2);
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
  const raw = String(prompt || "").trim();
  if (!raw) return null;

  const segments = parseStructuredSegments(raw);
  const fields: PosterFields = {
    checklist: [],
    tools: [],
    extraLines: [],
    palette: resolvePalette(raw),
    hasPsSplash: /\bps\s*(?:paint\s*)?splash\b|\bpaint\s*splash\b|\bphotoshop\b|\bgraphic\s+design/i.test(raw),
    isStructuredAcademy: false,
  };

  let structuredFieldCount = 0;

  for (const seg of segments) {
    const k = seg.key;
    // For checklist, allow multiline slashes/bullets across lines if no style line follows;
    // for all other fields keep strictly clean line without leaking into Join Now / Colors.
    const rawVal =
      k === "checklist" || k === "features" || k === "points" || k === "highlights" || k === "benefits"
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
      fields.headline = val;
      structuredFieldCount++;
    } else if (k === "ribbon" || k === "course line" || k === "badge" || k === "offer") {
      fields.ribbon = val;
      structuredFieldCount++;
    } else if (k === "sub" || k === "subtitle" || k === "subheading" || k === "sub-heading") {
      fields.subtitle = val;
      structuredFieldCount++;
    } else if (
      k === "checklist" ||
      k === "features" ||
      k === "points" ||
      k === "highlights" ||
      k === "benefits"
    ) {
      const items = splitChecklistValue(rawVal);
      for (const item of items) {
        if (!isInstructionOrStyleLine(item) && !fields.checklist.includes(item)) {
          fields.checklist.push(item);
        }
      }
      structuredFieldCount++;
    } else if (k === "details") {
      if (/[\/|•]/.test(rawVal)) {
        const items = splitChecklistValue(rawVal);
        for (const item of items) {
          if (!isInstructionOrStyleLine(item) && !fields.checklist.includes(item)) {
            fields.checklist.push(item);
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
    } else if (
      k === "contact" ||
      k === "phone" ||
      k === "whatsapp" ||
      k === "mobile" ||
      k === "tel" ||
      k === "call" ||
      k === "order"
    ) {
      fields.contactLabel = "CONTACT";
      const phoneHit = rawVal.match(PHONE_RE);
      fields.contact = phoneHit ? phoneHit[0].trim() : val;
      structuredFieldCount++;
    } else if (k === "address" || k === "location" || k === "venue") {
      fields.addressLabel = k === "venue" ? "VENUE" : "ADDRESS";
      // Double-ensure Colors/style directive words can never appear in address
      fields.address = val
        .replace(/\s*(?:Colors?|Colours?|Theme|Style|Font|Ratio|Size)\b.*$/i, "")
        .replace(/[,.;]+$/g, "")
        .trim();
      structuredFieldCount++;
    } else if (k === "date" || k === "time") {
      fields.extraLines.push(val);
      structuredFieldCount++;
    } else if (k === "color" || k === "colors" || k === "colour" || k === "colours" || k === "theme") {
      fields.palette = resolvePalette(`${rawVal} ${raw}`);
      if (/\bps\b|\bsplash\b/i.test(rawVal)) fields.hasPsSplash = true;
    }
  }

  // Fallback standalone CTA & phone detection
  if (!fields.cta) {
    fields.cta = extractStandaloneCta(raw);
  }
  if (!fields.contact) {
    const phoneMatch = raw.match(PHONE_RE);
    if (phoneMatch) {
      fields.contactLabel = "CONTACT";
      fields.contact = phoneMatch[0].trim();
    }
  }

  // Populate unlabelled multiline poster copy lines (brand, tagline, headline, ribbon, sub, checklist)
  const unlabelled = extractUnlabelledCopyLines(raw, fields);
  const hasAnyTopField = Boolean(
    fields.brand || fields.tagline || fields.headline || fields.ribbon || fields.subtitle
  );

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
        if (!fields.checklist.includes(item)) fields.checklist.push(item);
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
    } else if (unlabelled.length >= 2 && (fields.tools.length > 0 || fields.duration || fields.contact || fields.address)) {
      fields.headline = unlabelled[0];
      fields.subtitle = unlabelled[1];
      for (const item of unlabelled.slice(2)) {
        if (!fields.checklist.includes(item)) fields.checklist.push(item);
      }
      structuredFieldCount += 2;
    } else if (unlabelled.length === 1 && (fields.tools.length > 0 || fields.duration || fields.contact || fields.address)) {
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

  const hasPosterWord = POSTER_WORDS.test(raw);
  const hasRichStructure =
    structuredFieldCount >= 2 ||
    Boolean(fields.brand && (fields.headline || fields.ribbon || fields.checklist.length > 0)) ||
    Boolean(fields.tools.length > 0 && (fields.duration || fields.contact || fields.headline));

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
  for (const ex of fields.extraLines) pushLine(ex);

  const isPureEventPoster =
    quotedOrSemicolonLabels.length >= 2 &&
    !fields.brand &&
    !fields.tools.length &&
    !fields.checklist.length &&
    !fields.duration &&
    !fields.cta;

  const finalLines = isPureEventPoster ? quotedOrSemicolonLabels : lines;

  fields.isStructuredAcademy = Boolean(
    fields.brand ||
      fields.ribbon ||
      fields.checklist.length > 0 ||
      fields.tools.length > 0 ||
      fields.duration ||
      fields.cta ||
      (fields.contact && fields.address)
  );

  const totalChars = finalLines.reduce((sum, line) => sum + line.length, 0);
  if (finalLines.length === 0 || (!hasRichStructure && totalChars < 48 && finalLines.length < 3)) {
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
    .replace(/\bCreate a professional poster image with exactly this text\s*:?/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const colorHint =
    fields.palette === DEFAULT_NAVY_PALETTE || fields.palette.bgDeep === DEFAULT_NAVY_PALETTE.bgDeep
      ? "deep navy blue background with subtle yellow, crimson red, and electric cyan geometric light accents"
      : "abstract atmospheric background matching requested palette";
  const splashHint = fields.hasPsSplash
    ? ", dynamic abstract blue cyan yellow and red liquid paint splash artwork on the right side (NO letters or Ps symbol)"
    : "";

  return {
    lines: finalLines,
    fields,
    backgroundPrompt:
      `${colorHint}${splashHint}. ${background ? `Theme mood: ${background}. ` : ""}` +
      `${POSTER_BACKGROUND_MARKER}: background artwork only, ` +
      "absolutely NO text, NO letters, NO words, NO numbers, NO icons with letters, " +
      "NO logos, NO typography, NO signage, NO watermark. Keep the canvas calm, " +
      "high-contrast, and uncluttered so exact vector typography can be overlaid afterwards.",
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
  h: number
): void {
  const iw = img.naturalWidth || w;
  const ih = img.naturalHeight || h;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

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
    const rowH = Math.min(64, Math.max(46, Math.floor((availForCard - 38) / Math.max(1, itemsCount))));
    const cardPadY = 20;
    const cardH = cardPadY * 2 + itemsCount * rowH;

    ctx.save();
    drawRoundedRect(ctx, padX, cursorY, contentW, cardH, 24);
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
      const fit = fitFont(ctx, item, 700, 31, 18, contentW - 110, 1);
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
  p: PosterPalette
): void {
  const padX = 72;
  const contentW = w - padX * 2;
  const title = lines[0] || "";
  const rest = lines.slice(1);

  ctx.save();
  ctx.fillStyle = p.yellow;
  ctx.fillRect(0, 0, w * 0.65, 14);
  ctx.fillStyle = p.red;
  ctx.fillRect(w * 0.65, 0, w * 0.35, 14);
  ctx.restore();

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

  const tFit = fitFont(ctx, title, 900, 108, 44, contentW, 3);
  const titleBlockH = tFit.lines.length * tFit.size * 1.12;
  const gapBetween = 60;
  const totalH = titleBlockH + (rest.length > 0 ? gapBetween + detailsHeight : 0);
  let y = Math.max(120, Math.round((h - totalH) / 2));

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = p.yellow;
  ctx.font = tFit.font;
  tFit.lines.forEach((line, i) => {
    ctx.fillText(line, w / 2, y + i * tFit.size * 1.12);
  });
  ctx.restore();
  y += titleBlockH + 28;

  ctx.save();
  drawRoundedRect(ctx, w / 2 - 120, y, 160, 8, 4);
  ctx.fillStyle = p.yellow;
  ctx.fill();
  drawRoundedRect(ctx, w / 2 + 48, y, 72, 8, 4);
  ctx.fillStyle = p.red;
  ctx.fill();
  ctx.restore();
  y += 38;

  if (rest.length > 0) {
    const cardH = Math.min(h - y - 70, detailsHeight);
    ctx.save();
    drawRoundedRect(ctx, padX, y, contentW, cardH, 28);
    ctx.fillStyle = p.cardBg;
    ctx.fill();
    ctx.strokeStyle = p.yellow;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    let ly = y + 38;
    detailLines.forEach((dl) => {
      if (ly + dl.size > y + cardH - 16) return;
      ctx.font = dl.font;
      ctx.fillStyle = p.white;
      ctx.fillText(dl.text, w / 2, ly);
      ly += dl.size * 1.32;
    });
    ctx.restore();
  }

  ctx.fillStyle = p.yellow;
  ctx.fillRect(0, h - 14, w * 0.65, 14);
  ctx.fillStyle = p.red;
  ctx.fillRect(w * 0.65, h - 14, w * 0.35, 14);
}

/**
 * Draws the poster directly onto any CanvasRenderingContext2D (also used by unit tests).
 */
export function renderProfessionalPosterToContext(
  ctx: CanvasRenderingContext2D,
  plan: PosterTextPlan,
  backgroundImage?: HTMLImageElement | null
): void {
  if (backgroundImage) {
    drawCoverBackgroundImage(ctx, backgroundImage, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT);
  } else {
    drawBuiltInBackground(ctx, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT, plan.fields.palette);
  }

  if (plan.fields.isStructuredAcademy) {
    renderStructuredAcademyPoster(ctx, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT, plan.fields);
  } else {
    renderGenericEventPoster(ctx, POSTER_CANVAS_WIDTH, POSTER_CANVAS_HEIGHT, plan.lines, plan.fields.palette);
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
    return backgroundImageUrl || "";
  }

  const canvas = document.createElement("canvas");
  canvas.width = POSTER_CANVAS_WIDTH;
  canvas.height = POSTER_CANVAS_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return backgroundImageUrl || "";

  let loadedImg: HTMLImageElement | null = null;
  if (backgroundImageUrl) {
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

  renderProfessionalPosterToContext(ctx, plan, loadedImg);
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
        isStructuredAcademy: false,
      },
      backgroundPrompt: "",
    };
    return renderPosterCanvas(synthPlan, imageUrl);
  }

  return renderPosterCanvas(linesOrPlan, imageUrl);
}
