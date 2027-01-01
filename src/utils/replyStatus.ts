import { isClientImageIntent, isImageEditIntent, isUnderspecifiedVisualRequest } from "./imageLimit.ts";

export type ReplyStatusKind = "searching" | "thinking" | "writing";
export type ReplyStatusPhase = "searching" | "thinking" | "writing" | "almost_ready" | "done" | "error";

export interface ReplyStatusState {
  phase: ReplyStatusPhase;
  text: string;
}

export interface ReplyStatusDisplay {
  emoji: string;
  text: string;
  phase: ReplyStatusPhase;
}

const SEARCH_INTENT_PATTERNS: RegExp[] = [
  // Live / current / time-sensitive news, weather, markets, sports
  /\b(today|tonight|latest|current|breaking|live\s+score|cricket\s+score|match\s+result|score|news|headlines|weather|forecast|temperature|gold\s+rate|dollar\s+rate|usd\s+to\s+pkr|exchange\s+rate|stock\s+price|share\s+price|crypto\s+price|bitcoin\s+price|btc\s+price|petrol\s+price|price\s+of|rate\s+of|release\s+date|election|who\s+won|current\s+(?:president|prime\s+minister|pm|cm|ceo|captain))\b/i,
  // Roman Urdu / Urdu live & factual lookups
  /\b(aaj\s+ka|taaza|taza|mausam|qimat|qeemat|rate\s+kya|kahan\s+hai|kahaan\s+hai|kidhar\s+hai|kahan\s+par|kahan\s+milta|kahan\s+milega|kitne\s+baje|kab\s+hai|kab\s+hua|kaun\s+jeeta|kaun\s+hai)\b/i,
  // Local places, directions, maps, or factual who/when/where lookups
  /\b(near\s+me|nearby|directions|how\s+far|location\s+of|address\s+of|maps\s+link|google\s+maps|mobile\s*market|bazaar|bazar|famous\s+places|tourist\s+places|where\s+is|where\s+are|when\s+did|when\s+was|who\s+is\s+(?:the\s+)?(?:current|present|new|latest))\b/i,
  // Explicit recent/upcoming years for live data
  /\b(2025|2026|2027)\b/,
  // Urdu script search / place queries
  /(آج کا|تازہ|موسم|قیمت|ریٹ|کہاں ہے|کدھر ہے|قریب|لوکیشن|میپس|مارکیٹ|بازار|کون جیتا|کب ہوا)/,
];

const WRITING_INTENT_PATTERNS: RegExp[] = [
  /\b(write\s+(?:a|an|me|the)?\s*(?:story|essay|poem|poetry|letter|email|application|script|code|song|naat|post|caption|article|blog|speech|cv|resume)|draft\s+(?:a|an|me|the)?|compose\s+(?:a|an|me)?|summarize|paraphrase|rewrite|proofread|translate|translation|tarjuma|tarjama)\b/i,
  /\b(code\s+for|write\s+(?:python|javascript|typescript|html|css|sql|react|c\+\+|java)|build\s+(?:a|an)\s+(?:app|page|component|script|website)|create\s+(?:a|an)\s+(?:script|component|function|query)|roman\s+urdu\s+mein\s+likho|urdu\s+mein\s+likho)\b/i,
];

export function classifyReplyStatus(
  prompt: string,
  hasAttachments = false
): ReplyStatusKind {
  const clean = (prompt || "").trim();
  if (!clean) return "thinking";
  if (hasAttachments) return "thinking";

  const hasExplicitLiveLookup = /\b(latest|today|2025|2026|2027|weather|price|news|maps|kahan\s+hai|near\s+me)\b/i.test(
    clean
  );

  if (WRITING_INTENT_PATTERNS.some((re) => re.test(clean)) && !hasExplicitLiveLookup) {
    return "writing";
  }

  if (SEARCH_INTENT_PATTERNS.some((re) => re.test(clean))) {
    return "searching";
  }

  return "thinking";
}

export function getStatusLabel(phase: ReplyStatusPhase): string {
  switch (phase) {
    case "searching":
      return "Searching...";
    case "thinking":
      return "Thinking...";
    case "writing":
      return "Writing your reply...";
    case "almost_ready":
      return "Almost ready...";
    default:
      return "";
  }
}

export function getStatusEmoji(phase: ReplyStatusPhase): string {
  switch (phase) {
    case "searching":
      return "🔍";
    case "thinking":
      return "💭";
    case "writing":
      return "✍️";
    case "almost_ready":
      return "✨";
    default:
      return "";
  }
}

export function getStatusDisplayFromText(statusText?: string): ReplyStatusDisplay | null {
  const text = (statusText || "").trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  if (lower.includes("almost")) {
    return { phase: "almost_ready", emoji: "✨", text };
  }
  if (lower.includes("search") || lower.includes("finding places") || lower.includes("checking live")) {
    return { phase: "searching", emoji: "🔍", text: text === "Searching..." ? text : "Searching..." };
  }
  if (lower.includes("writing")) {
    return { phase: "writing", emoji: "✍️", text };
  }
  if (
    lower.includes("image") ||
    lower.includes("editing") ||
    lower.includes("working") ||
    lower.includes("optimizing") ||
    lower.includes("finishing") ||
    lower.includes("trying") ||
    lower.includes("backup") ||
    lower.includes("poster")
  ) {
    return { phase: "thinking", emoji: "🎨", text };
  }
  if (lower.includes("quiz")) {
    return { phase: "writing", emoji: "📝", text };
  }
  return { phase: "thinking", emoji: "💭", text };
}

export function createInitialReplyStatus(
  prompt: string,
  hasAttachments = false
): ReplyStatusState {
  if (!hasAttachments && isUnderspecifiedVisualRequest(prompt)) { return { phase: "thinking", text: "Poster ke sawal tayyar kar raha hoon..." }; }  if (isClientImageIntent(prompt, hasAttachments)) {
    const isEdit = isImageEditIntent(prompt, hasAttachments);
    return {
      phase: "thinking",
      text: isEdit ? "Editing image..." : "Creating image...",
    };
  }
  const kind = classifyReplyStatus(prompt, hasAttachments);
  return {
    phase: kind,
    text: getStatusLabel(kind),
  };
}

export type ReplyStatusEvent =
  | { type: "server_status"; text: string }
  | { type: "first_chunk" }
  | { type: "finalizing" }
  | { type: "complete" }
  | { type: "error" };

const PHASE_ORDER: Record<ReplyStatusPhase, number> = {
  searching: 0,
  thinking: 0,
  writing: 0,
  almost_ready: 1,
  done: 2,
  error: 2,
};

/**
 * Forward-only status transition state machine:
 * - Never goes backwards (e.g. almost_ready -> searching/thinking/writing is ignored)
 * - Error or complete or first_chunk cleanly clears active status
 */
export function transitionReplyStatus(
  current: ReplyStatusState,
  event: ReplyStatusEvent
): ReplyStatusState {
  if (event.type === "error") {
    return { phase: "error", text: "" };
  }
  if (event.type === "complete" || event.type === "first_chunk") {
    return { phase: "done", text: "" };
  }

  if (PHASE_ORDER[current.phase] >= PHASE_ORDER.done) {
    return current;
  }

  if (event.type === "finalizing") {
    return { phase: "almost_ready", text: getStatusLabel("almost_ready") };
  }

  const raw = (event.text || "").toLowerCase();
  if (raw.includes("almost") || raw.includes("finaliz")) {
    return { phase: "almost_ready", text: getStatusLabel("almost_ready") };
  }

  if (current.phase === "almost_ready") {
    return current;
  }

  if (
    raw.includes("image") ||
    raw.includes("creating") ||
    raw.includes("editing") ||
    raw.includes("working") ||
    raw.includes("optimizing") ||
    raw.includes("finishing") ||
    raw.includes("trying") ||
    raw.includes("backup") ||
    raw.includes("poster")
  ) {
    return { phase: "thinking", text: event.text.trim() };
  }

  if (
    raw.includes("search") ||
    raw.includes("finding places") ||
    raw.includes("checking live")
  ) {
    return { phase: "searching", text: getStatusLabel("searching") };
  }

  if (raw.includes("writing")) {
    return { phase: "writing", text: getStatusLabel("writing") };
  }

  if (raw.includes("thinking")) {
    return { phase: "thinking", text: getStatusLabel("thinking") };
  }

  return current;
}
