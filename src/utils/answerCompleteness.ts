/**
 * Shared Completeness Budgeting, Truncation Detection, Continuation Deduplication,
 * and Unclosed-LaTeX Render Safety for Omni.
 *
 * Pure TypeScript (no DOM, Node, or third-party dependencies) so it works identically
 * in Cloudflare Pages Functions (`functions/api/chat.ts`), Express (`server.ts`),
 * React client (`src/App.tsx`, `src/components/MessageList.tsx`), and unit tests.
 */

export type TruncationReason =
  | "finish_reason_max_tokens"
  | "unclosed_display_latex"
  | "unclosed_inline_latex"
  | "unclosed_code_fence"
  | "dangling_equation"
  | "abrupt_sentence_end";

export interface TruncationDetectionInput {
  text: string;
  finishReason?: string | null;
}

export interface TruncationDetectionResult {
  truncated: boolean;
  reasons: TruncationReason[];
}

export const OMNI_COMPLETENESS_BUDGET_RULE =
  `- Completeness budgeting (NEVER stop mid-equation, mid-sentence, or drop the final answer): Plan response length upfront so ALL sub-questions of a multi-part request are answered and the response ends with a complete final conclusion or numeric/symbolic result. Put required core computations first (e.g., discriminant D, exact C1 and C2, final values, proof conclusion) BEFORE optional background prose, long tables, or restating the prompt verbatim. When space is tight, compress earlier explanations—never omit or truncate the closing calculation or conclusion. Always close every \`$$\`, \`$\`, and code fence.`;

export const OMNI_COMPLETENESS_BUDGET_COMPACT =
  `Completeness budgeting: plan length so ALL parts finish and end with a complete result/conclusion (never stop mid-sentence, mid-equation, or mid-LaTeX); put core calculations (D, exact C1/C2, proof conclusion) BEFORE optional prose; compress earlier sections instead of cutting the final answer.`;

const MAX_TOKENS_FINISH_REASONS = new Set([
  "MAX_TOKENS",
  "MAX_OUTPUT_TOKENS",
  "LENGTH",
  "INCOMPLETE",
  "REQUIRES_CONTINUATION",
  "TOKEN_LIMIT",
]);

export function isMaxTokensFinishReason(finishReason?: string | null): boolean {
  const clean = (finishReason || "").trim().toUpperCase();
  if (!clean) return false;
  return (
    MAX_TOKENS_FINISH_REASONS.has(clean) ||
    clean.includes("MAX_TOKEN") ||
    clean.includes("MAX_OUTPUT")
  );
}

/**
 * Strips fenced code blocks and inline code spans so LaTeX/syntax checks
 * don't misread code examples (e.g. `$$price`, unmatched brackets in code).
 * Returns the remaining prose AND whether there is an unclosed ``` fence.
 */
function inspectCodeFences(text: string): {
  unclosedFence: boolean;
  proseOnly: string;
} {
  const lines = text.split(/\r?\n/);
  let inFence = false;
  const proseLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) {
      if (!inFence) {
        inFence = true;
      } else {
        inFence = false;
      }
      continue;
    }
    if (!inFence) {
      proseLines.push(line);
    }
  }

  return {
    unclosedFence: inFence,
    proseOnly: proseLines.join("\n").replace(/`[^`\n]*`/g, " "),
  };
}

function countUnescapedDisplayMath(prose: string): number {
  let count = 0;
  for (let i = 0; i < prose.length - 1; i++) {
    if (prose[i] === "\\") {
      i += 1;
      continue;
    }
    if (prose[i] === "$" && prose[i + 1] === "$") {
      count += 1;
      i += 1;
    }
  }
  return count;
}

/**
 * Checks whether the final line/segment of prose has an unclosed inline `$...$` span.
 * Ignores currency amounts like `$10`, `$1,500`, `$90.50`, or `$$...$$`.
 */
function hasUnclosedInlineMath(prose: string): boolean {
  // Remove complete $$...$$ blocks and escaped \$
  const withoutDisplay = prose
    .replace(/\\\$/g, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ");
  // If an unclosed $$ remains, that's handled separately as unclosed_display_latex
  if (withoutDisplay.includes("$$")) return false;

  const lines = withoutDisplay.split(/\r?\n/);
  const lastNonEmpty = [...lines].reverse().find((l) => l.trim().length > 0) || "";
  if (!lastNonEmpty) return false;

  // Strip currency literals like $100 or $12.50 followed by space/punctuation/end
  const withoutCurrency = lastNonEmpty.replace(/\$\d[\d,]*(?:\.\d+)?(?=\s|[.,;:!?)]|$)/g, " ");
  let singleDollars = 0;
  for (let i = 0; i < withoutCurrency.length; i++) {
    if (withoutCurrency[i] === "$") {
      singleDollars += 1;
    }
  }
  if (singleDollars % 2 === 1) {
    // Only flag if there appears to be math syntax after the last $
    const lastIdx = withoutCurrency.lastIndexOf("$");
    const afterLastDollar = withoutCurrency.slice(lastIdx + 1);
    if (/[\\^_{}=a-zA-Z]/.test(afterLastDollar) || afterLastDollar.trim() === "") {
      return true;
    }
  }
  return false;
}

function stripTrailingClosingDelimiters(tail: string): string {
  return tail.replace(/\s+$/, "");
}

function hasDanglingBraceOrParenAtEnd(text: string): boolean {
  const lastChunk = text.slice(-400);
  // Look inside trailing incomplete LaTeX or final line
  const lastDisplayIdx = lastChunk.lastIndexOf("$$");
  const segment =
    lastDisplayIdx >= 0 ? lastChunk.slice(lastDisplayIdx + 2) : lastChunk.split(/\r?\n/).pop() || "";

  // Check unbalanced { } in trailing segment (common in \frac{a}{b cutoffs)
  let braceBalance = 0;
  for (let i = 0; i < segment.length; i++) {
    if (segment[i] === "\\") {
      i += 1;
      continue;
    }
    if (segment[i] === "{") braceBalance += 1;
    else if (segment[i] === "}" && braceBalance > 0) braceBalance -= 1;
  }
  if (braceBalance > 0) return true;

  // Check trailing incomplete LaTeX command like \frac, \sqrt, \pm, \approx at very end
  if (/\\(?:frac|sqrt|cdot|times|pm|mp|approx|le|ge|neq|sum|prod|left|right)\s*$/i.test(segment)) {
    return true;
  }

  return false;
}

export function detectAnswerTruncation(
  input: TruncationDetectionInput
): TruncationDetectionResult {
  const raw = (input.text || "").trimEnd(); if (/(?:\((?:Source|स्रोत|ماخذ):[^)]+\)|(?:Source|स्रोत|ماخذ):\s*[^\n]+)\.?\s*$/i.test(raw)) return { truncated: false, reasons: [] };
  const reasons: TruncationReason[] = [];

  if (isMaxTokensFinishReason(input.finishReason)) {
    reasons.push("finish_reason_max_tokens");
  }

  if (!raw) {
    return {
      truncated: reasons.length > 0,
      reasons,
    };
  }

  const { unclosedFence, proseOnly } = inspectCodeFences(raw);
  if (unclosedFence) {
    reasons.push("unclosed_code_fence");
  }

  const displayDollarCount = countUnescapedDisplayMath(proseOnly);
  if (displayDollarCount % 2 === 1) {
    reasons.push("unclosed_display_latex");
  } else if (hasUnclosedInlineMath(proseOnly)) {
    reasons.push("unclosed_inline_latex");
  }

  if (!unclosedFence) {
    const trimmed = stripTrailingClosingDelimiters(proseOnly);
    const tail = trimmed.slice(-160);
    const lastLine = (trimmed.split(/\r?\n/).pop() || "").trim();

    const endsMidEquation =
      /(?:=|\+|\/|\^|_|=>|->|:=|≈|≤|≥|±|\\pm|\\approx|\\cdot|\\times)\s*$/.test(trimmed) ||
      /(?:[^\s\-]|[\da-zA-Z)\]}]\s+)-\s*$/.test(trimmed) ||
      /\s\*\s*$/.test(trimmed) ||
      hasDanglingBraceOrParenAtEnd(trimmed) ||
      // Dangling open delimiter at end of line
      /[([{]\s*$/.test(trimmed) ||
      // Unclosed $$ block that ends mid-expression like "$$V_n = C_1 r_1^n" (even if not ending with operator)
      (displayDollarCount % 2 === 1 && !/\$\$\s*$/.test(trimmed));

    const isMarkdownRuleOrHeading =
      /^\s*#{1,6}\s+/.test(lastLine) || /^\s*[-*_]{3,}\s*$/.test(lastLine);

    if (endsMidEquation && !/^\s*[-*_]{3,}\s*$/.test(lastLine)) {
      reasons.push("dangling_equation");
    } else if (
      // Abrupt punctuation or trailing prepositions/conjunctions inside prose
      lastLine.length > 0 &&
      !/^\s*\|.*\|\s*$/.test(lastLine) && // markdown table row ending in |
      !isMarkdownRuleOrHeading &&
      (/[,:;]\s*$/.test(lastLine) ||
        /\b(?:therefore|hence|where|because|since|equals|equal\s+to|given\s+by|which\s+gives)\s*$/i.test(
          tail
        ) ||
        (trimmed.length > 80 &&
          !/^\s*[-*+]\s+/.test(lastLine) &&
          /\b(?:and|or|with|for|is|are)\s*$/i.test(tail)))
    ) {
      reasons.push("abrupt_sentence_end");
    }
  }

  return {
    truncated: reasons.length > 0,
    reasons: Array.from(new Set(reasons)),
  };
}

/**
 * Normalizes trailing unclosed `$$` or `$` outside code fences when rendering Markdown
 * so an incomplete LaTeX formula does not swallow styling or display raw broken delimiters.
 * Valid closed `$$...$$`, `$...$`, code blocks, and currency `$10` are preserved verbatim.
 */
export function sanitizeUnclosedLatexForRender(
  markdown: string,
  options?: { isStreaming?: boolean }
): string {
  if (!markdown) return markdown;
  // While actively streaming, only clean up if there's NO open code fence; skip aggressive closing mid-token
  if (options?.isStreaming) return markdown;

  const fenceParts = markdown.split(/(```[\s\S]*?```)/g);
  const transformed = fenceParts.map((part, idx) => {
    if (idx % 2 === 1) return part; // inside closed fenced code block
    if (/^\s*```/.test(part)) return part; // inside unclosed trailing code fence

    let out = part;

    // 1. Check unescaped display math delimiters `$$`
    const displayIndices: number[] = [];
    for (let i = 0; i < out.length - 1; i++) {
      if (out[i] === "\\") {
        i += 1;
        continue;
      }
      if (out[i] === "$" && out[i + 1] === "$") {
        displayIndices.push(i);
        i += 1;
      }
    }

    if (displayIndices.length % 2 === 1) {
      const openIdx = displayIndices[displayIndices.length - 1];
      const before = out.slice(0, openIdx);
      const expr = out.slice(openIdx + 2).trim();
      if (!expr) {
        out = before.trimEnd();
      } else if (/\n/.test(expr)) {
        out = `${before}\n\n\`${expr.replace(/\n+/g, " ").trim()}\` …`;
      } else {
        out = `${before}\`${expr}\` …`;
      }
    }

    // 2. Check trailing unclosed inline math `$...` on the last non-empty line
    const lines = out.split("\n");
    for (let li = lines.length - 1; li >= 0; li--) {
      const line = lines[li];
      if (!line.trim()) continue;
      const masked = line
        .replace(/\\\$/g, "  ")
        .replace(/\$\$[\s\S]*?\$\$/g, (m) => " ".repeat(m.length))
        .replace(/\$\d[\d,]*(?:\.\d+)?(?=\s|[.,;:!?)]|$)/g, (m) => " ".repeat(m.length));
      const dollarPositions: number[] = [];
      for (let i = 0; i < masked.length; i++) {
        if (masked[i] === "$") dollarPositions.push(i);
      }
      if (dollarPositions.length % 2 === 1) {
        const lastDollar = dollarPositions[dollarPositions.length - 1];
        const expr = line.slice(lastDollar + 1).trim();
        if (!expr) {
          lines[li] = line.slice(0, lastDollar).trimEnd();
        } else if (/[\\^_{}=a-zA-Z]/.test(expr)) {
          lines[li] = `${line.slice(0, lastDollar)}\`${expr}\` …`;
        }
      }
      break;
    }

    return lines.join("\n");
  });

  return transformed.join("");
}

/**
 * Strips duplicated overlapping tail/prefix text when stitching a continuation chunk
 * onto an existing response. Works identically across server and client.
 */
export function dedupeContinuationText(existing: string, continuation: string): string {
  if (!existing || !continuation) return continuation;
  const maxOverlap = Math.min(existing.length, continuation.length, 240);
  for (let len = maxOverlap; len >= 10; len--) {
    const tail = existing.slice(-len);
    if (continuation.startsWith(tail)) {
      return continuation.slice(len);
    }
  }
  const trimmedCont = continuation.replace(/^\s+/, "");
  const maxTrimmedOverlap = Math.min(existing.length, trimmedCont.length, 200);
  for (let len = maxTrimmedOverlap; len >= 10; len--) {
    const tail = existing.slice(-len);
    if (trimmedCont.startsWith(tail)) {
      return trimmedCont.slice(len);
    }
  }
  return continuation;
}

export const CHAT_OUTPUT_TOKEN_LIMITS = {
  concise: 1536, // raised from 1024
  balanced: 2560, // raised from 1200
  detailed: 6144, // raised from 3072
  longTechnicalOrMultiPart: 8192, // raised from 4096 (and from 1200 for missed math/ODE prompts)
} as const;

const LONG_TECHNICAL_OR_MULTI_PART_RE =
  /\b(code|html|css|javascript|typescript|python|react|app|website|script|story|essay|cv|resume|workout|recipe|podcast|naat|lyrics|poem|poetry|guide|detailed|chapter|class\s*\d+|grade\s*\d+|biology|chemistry|physics|math|mathematics|science|islamiyat|islamiat|computer|history|geography|economics|explain|samjhao|parhao|notes|syllabus|study|topic|reproduction|photosynthesis|respiration|digestion|mcq|roots?|discriminant|monotonic(?:ally)?|oscillat\w*|induction|inequality|recurrence|characteristic|differential|ode|quadratic|eigen\w*|matrix|linear\s+system|prove|proof|derive|derivation|verify|counterexample|initial\s+conditions?|c_?1|c_?2|v_?0|v_?1|l_?0|equation|formula|calculate|percent(?:age)?|recovery|godel|gödel|step[\s-]by[\s-]step|compare|analysis|analyze)\b/i;

export function isLongOrTechnicalOrMultiPartPrompt(
  prompt: string,
  options?: { hasThinking?: boolean; hasAttachments?: boolean }
): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return Boolean(options?.hasAttachments);
  if (options?.hasThinking || options?.hasAttachments) return true;
  if (LONG_TECHNICAL_OR_MULTI_PART_RE.test(clean)) return true;
  const questionCount = (clean.match(/\?/g) || []).length;
  if (questionCount >= 2 || clean.length >= 180) return true;
  return false;
}

export function computeChatMaxOutputTokens(options: {
  prompt: string;
  responseLength?: string;
  hasThinking?: boolean;
  hasAttachments?: boolean;
}): number {
  const len = (options.responseLength || "balanced").trim().toLowerCase();
  if (len === "concise") {
    return CHAT_OUTPUT_TOKEN_LIMITS.concise;
  }
  if (
    isLongOrTechnicalOrMultiPartPrompt(options.prompt, {
      hasThinking: options.hasThinking,
      hasAttachments: options.hasAttachments,
    })
  ) {
    return CHAT_OUTPUT_TOKEN_LIMITS.longTechnicalOrMultiPart;
  }
  if (len === "detailed") {
    return CHAT_OUTPUT_TOKEN_LIMITS.detailed;
  }
  return CHAT_OUTPUT_TOKEN_LIMITS.balanced;
}

