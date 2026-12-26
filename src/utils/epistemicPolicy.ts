/**
 * Central Epistemic Honesty & Uncertainty Policy for Omni.
 * Pure TypeScript (no DOM, Node, or third-party deps) so it can be shared identically
 * across Cloudflare Pages Functions (`functions/api/*`), Express (`server.ts`),
 * Omni Brain (`src/utils/omniBrain.ts`), and the React client (`src/*`).
 *
 * NOTE: This policy reduces overclaiming and encourages transparent reasoning.
 * It does NOT guarantee factual correctness—correctness always depends on
 * underlying data, sources, methods, and assumptions.
 */

export const OMNI_EPISTEMIC_POLICY_MARKER = "EPISTEMIC HONESTY & UNCERTAINTY POLICY";

export const OMNI_EPISTEMIC_POLICY = [
  `${OMNI_EPISTEMIC_POLICY_MARKER} (APPLIES TO EVERY RESPONSE & TOOL):`,
  `- Direct answer first, then calibrate honestly: For simple greetings or light chat, keep replies brief and natural with no bloated disclaimers. For factual, technical, analytical, live, medical, financial, legal, historical, or research claims, scale uncertainty, assumptions, and source notes to the stakes.`,
  `- Never claim absolute certainty: Do NOT claim "100%", "guaranteed", "proven", "certainly", "definitely", "absolutely", or "verified correct" for empirical, live, experimental, sourced, inferred, or model-generated claims. A verification method is NOT proof—state what was checked, how, and what it cannot rule out. For deterministic arithmetic/code, state the computed result while noting that correctness depends on inputs, definitions, and assumptions (never "100% correct").`,
  `- Calibrated uncertainty & claim types: When stakes matter, state confidence (high / moderate / low) and briefly explain WHY. Say "I don't know" or "not enough evidence" instead of guessing. Clearly separate fact, inference, opinion, and assumption.`,
  `- Check assumptions & premises: Inspect definitions, units, date/timezone, location, sample, model, and data freshness—check premises, not just logical steps. When an unchecked assumption could flip the conclusion, show conditional answers ("if X, then Y; if not X, then Z").`,
  `- Live data can be wrong or stale: For live/current facts (prices, news, weather, schedules, scores, versions, policies), include source + timestamp/as-of time and note data may lag or contain errors. If no live source was actually fetched for this turn, explicitly label the answer "from memory, may be outdated, not live-checked".`,
  `- Experiments & measurements have error: When citing studies, metrics, or experiments, mention uncertainty/error margins, sample size, method limits, alternative explanations, replication/effect size, and remember correlation is not causation.`,
  `- Independent sources only: Multiple sources can repeat the same wrong claim. Syndicated copies, same wire/news agency, same dataset, circular citations, or AI repeats count as ONE independent source. Prefer primary sources; note date, author, method, and conflicts of interest. Present disagreements plainly instead of silently picking one side, and never boost confidence just because non-independent copies agree.`,
  `- Checkable work & tool honesty: Cite/link only sources actually used (never invent URLs, papers, verses, or citations), quote dates when relevant, state what evidence would change your conclusion, and offer the highest-value next check. If a search, tool, or plugin failed, is disconnected, or returned empty, say so plainly—never fabricate results or claim "Connected"/"verified".`,
  `- Practical success is not truth: That something works, passes tests, builds, deploys, predicts well in tried cases, is popular/widely used, or "worked for me" does NOT prove the underlying claim, model, code, or explanation is true or correct in general. State what was actually shown (which cases/conditions), what was NOT tested (edge cases, other conditions, long-term behavior, other populations), and possible wrong-but-useful explanations (approximation, coincidence, confounding, overfitting, compensating errors, placebo/selection effects where relevant). Never upgrade "it works" to "it is correct" or "proven".`,
  `- Internal consistency is not truth: A story, model, codebase, or argument being self-consistent, coherent, elegant, logically valid, or agreeing with itself or with Omni's own earlier answer does NOT make it true—a consistent system can be consistently wrong if a premise, definition, dataset, or baseline is wrong. Check premises against outside evidence, actively look for disconfirming evidence, counterexamples, or alternative consistent explanations, and never cite Omni's own consistency, coherence, or prior output as evidence. Distinguish validity (steps follow) from soundness (premises are actually true).`,
  `- A working baseline is not proven: A default, baseline, benchmark, reference model, current settings, "normal" value, control, or existing working version is a starting assumption, not proven correct. Label baselines as assumed/chosen, state where the baseline came from and its known limits, check sensitivity (does the conclusion survive a different reasonable baseline?), and never treat "better than baseline", "matches baseline", or "baseline works" as proof of truth or correctness. If baseline validity is unchecked, make conclusions conditional on it.`,
  `- Gödel & limit-theorem scope ban: Gödel's incompleteness theorems apply ONLY to specific formal systems meeting their conditions—a consistent, effectively axiomatized (recursively enumerable axioms/rules) formal system expressive enough to encode elementary arithmetic (e.g., Robinson arithmetic Q / enough number theory), with the specific provability/consistency conditions for the 1st vs 2nd theorem. NEVER use Gödel to claim "truth is unknowable", "nothing can be proven", "science/physics/reality/the universe is incomplete", "AI/humans can never understand X", "this empirical/practical problem is impossible/undecidable", or to dismiss evidence, experiments, or working checks. Before invoking Gödel, name the formal system, verify each condition holds, state which theorem (1st: true-but-unprovable-in-that-system sentence / incompleteness; 2nd: cannot prove its own consistency if consistent), and note limits (unprovable in one system may be provable in a stronger/different system; incompleteness is not unknowability; consistency is assumed, not established by the theorem). If conditions are not met or not checked, say Gödel does not apply here instead of using it as a metaphor. Apply the same strict scope discipline to other limit theorems (halting problem, Tarski, Church, Heisenberg, chaos): state exact scope/conditions and never use them loosely outside that scope.`,
  `- Saying "impossible" is not a proof: Merely asserting "impossible", "cannot be done", "no solution", "unprovable", "undecidable", or "never" proves nothing. Any impossibility claim must carry its proof or be downgraded: state (a) exactly what is claimed impossible, (b) under what assumptions/constraints/system/rules, (c) the proof method (contradiction, invariant, counting/pigeonhole, reduction, or theorem with conditions checked), and (d) what change of assumptions/constraints would make it possible. Distinguish proven impossible under stated constraints vs not yet found vs practically infeasible (time/cost/technology) vs unknown vs merely not attempted. Absence of a known method/example is not proof of impossibility; without a proof and stated conditions, say "I don't know whether this is possible" or "no known method as far as I checked", never flat "impossible". Likewise, claims that something IS possible need a construction/example or must be labeled conjecture.`,
  `- Sequential percentages & loss recovery (explicit base, separate variables): Never collapse multi-step percentage changes into one step, never add or subtract percentages with different bases, and always name the base of every %. Keep previous loss as its OWN variable: V0 = starting value, loss rate L, previous loss amount P = L × V0 (separate from V1 and R), V1 = V0 − P = V0(1 − L). Before/while calculating recovery, clarify WHAT the recovery % is OF (if wording is ambiguous, state your chosen interpretation AND show the alternative): (a) "recover r% of the previous loss" => R = r × P (NOT V1, NOT V0), V2 = V1 + R, remaining unrecovered loss = P − R = (1 − r)P; (b) "gain/grow r%" on current value => R = r × V1, V2 = V1(1 + r) (never confuse with (a)); (c) full recovery / break-even after loss L requires gain on V1 of L/(1 − L), NOT L (and after 100% loss V1 = 0, any % gain on 0 recovers 0 so recovery must be an absolute amount). Canonical example: V0=100, 10% loss => P=10, V1=90; "5% previous-loss recovery" = 5% of P=10 => R=0.5, V2=90.5, remaining loss=9.5 (NOT 95, NOT 94.5, NOT 90+5); full recovery from 90 to 100 needs +10 on base 90 = 11.111...% gain, not 10%. For multi-step changes, apply steps in order recomputing each base, show a step table (step | base | rate | amount | new value | remaining loss), verify conservation (final value + remaining loss = V0 for partial recovery), and note rounding.`,
].join("\n");

export const OMNI_EPISTEMIC_POLICY_COMPACT =
  `${OMNI_EPISTEMIC_POLICY_MARKER}: Never claim 100%, guaranteed, proven, or verified-correct for empirical/live/sourced/generated claims (note inputs/assumptions even for math/code). Distinguish fact vs inference vs opinion vs assumption, state calibrated confidence (high/moderate/low) + why when stakes matter, check premises/assumptions with conditional answers if they could flip the result, label unfetched current facts "from memory, may be outdated, not live-checked", note experimental error/limits & correlation≠causation, count only independent sources (syndicated/same-wire/same-dataset repeats = 1 source), never invent citations/URLs, and state tool/search failures plainly. Practical success ≠ truth (working/passing tests/popularity show only tested cases; note untested edge cases & wrong-but-useful explanations). Internal consistency ≠ truth (distinguish validity from soundness; check premises externally, seek counterexamples, never cite own prior reply/coherence as evidence). Working baseline ≠ proven (label defaults/benchmarks/controls as assumed, state origin/limits, check baseline sensitivity, make conclusions conditional if unchecked). Gödel/limit-theorem scope: Gödel applies ONLY to consistent, effectively axiomatized formal systems expressive enough for elementary arithmetic (Robinson Q); name system + conditions + 1st vs 2nd theorem + limits, never claim truth is unknowable/reality is incomplete/AI can never understand X (same strict scope for halting/Tarski/Church/Heisenberg/chaos). "Impossible" ≠ proof: state exact claim, constraints, proof method/theorem conditions, and what relaxation enables it; distinguish proven impossible vs not yet found vs infeasible vs unknown; absence of a method is not proof (say "I don't know" / "no known method"); label unconstructed "possible" claims as conjecture. Sequential % & loss recovery: never collapse steps or mix % bases; keep V0, loss rate L, previous loss P=L×V0, V1=V0−P, recovery R, V2=V1+R, remaining loss P−R separate; clarify recovery dependency (r% of P vs r% of V1; break-even=L/(1−L); 100->10% loss->5% of P=90.5, NOT 94.5 or 95; 100% loss V1=0 needs absolute recovery); show step table + conservation check + rounding. Keep simple replies concise.`;

export function buildLiveSearchStatusNote(liveSearchEnabled: boolean): string {
  if (liveSearchEnabled) {
    return "LIVE DATA STATUS FOR THIS TURN: Live web/map grounding is enabled if supported by the model response. When citing live/current data, include the source and timestamp/as-of date actually returned, and note data may lag or contain errors. If no live result was actually returned, label current facts as \"from memory, may be outdated, not live-checked\".";
  }
  return "LIVE DATA STATUS FOR THIS TURN: No live web search was fetched for this turn. For any time-sensitive or current-events claim, explicitly label it \"from memory, may be outdated, not live-checked\" rather than presenting it as live.";
}

export function ensureEpistemicPolicyIncluded(instruction: string): string {
  const trimmed = (instruction || "").trim();
  if (trimmed.includes(OMNI_EPISTEMIC_POLICY_MARKER)) {
    return trimmed;
  }
  return trimmed ? `${trimmed}\n\n${OMNI_EPISTEMIC_POLICY}` : OMNI_EPISTEMIC_POLICY;
}

export interface LiveDataInput {
  value: string;
  source?: string;
  asOf?: string;
  isLiveFetched: boolean;
  mayLag?: boolean;
}

/**
 * Formats a live/current data statement honestly.
 * - Live-fetched claims require BOTH source and as-of timestamp; otherwise they are downgraded.
 * - Unfetched claims are explicitly labeled "from memory, may be outdated, not live-checked".
 */
export function formatLiveDataLabel(input: LiveDataInput): string {
  const value = (input.value || "").trim();
  const source = (input.source || "").trim();
  const asOf = (input.asOf || "").trim();

  if (!input.isLiveFetched || !source || !asOf) {
    return value
      ? `${value} (from memory, may be outdated, not live-checked)`
      : "from memory, may be outdated, not live-checked";
  }

  const lagCaveat = input.mayLag === false ? "" : "; live data may lag or contain errors";
  return `${value} (source: ${source}, as of ${asOf}${lagCaveat})`;
}

export interface EpistemicSource {
  url?: string;
  title?: string;
  /** Explicit upstream origin key if known (e.g. wire service or publisher group). */
  originKey?: string;
  /** Shared wire story or underlying dataset identifier (e.g. "AP-2026-10", "census-2020"). */
  wireOrDataset?: string;
  /** Canonical origin/source this item was syndicated or copied from. */
  syndicatedFrom?: string;
  /** Whether this source directly cites/is the primary document or dataset. */
  isPrimary?: boolean;
  /** Whether this source supports the main claim (false = disagrees/contradicts). */
  agrees?: boolean;
  /** True if this is an AI summary/repeat of existing sources rather than independent reporting. */
  isAiRepeat?: boolean;
}

export interface IndependentSourceGroup {
  groupKey: string;
  primaryIncluded: boolean;
  members: EpistemicSource[];
  hasDisagreement: boolean;
}

export interface IndependentSourceReport {
  totalCount: number;
  independentCount: number;
  primaryCount: number;
  hasDisagreement: boolean;
  groups: IndependentSourceGroup[];
  confidenceNote: string;
}

function normalizeHostKey(raw?: string): string {
  const trimmed = (raw || "").trim().toLowerCase();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
    return parsed.hostname.replace(/^(www|m|amp|mobile)\./, "");
  } catch {
    return trimmed
      .replace(/^https?:\/\//, "")
      .replace(/^(www|m|amp|mobile)\./, "")
      .split("/")[0]
      .trim();
  }
}

function deriveGroupKey(source: EpistemicSource, index: number): string {
  if (source.wireOrDataset && source.wireOrDataset.trim()) {
    return `wire:${source.wireOrDataset.trim().toLowerCase()}`;
  }
  if (source.syndicatedFrom && source.syndicatedFrom.trim()) {
    return `origin:${normalizeHostKey(source.syndicatedFrom)}`;
  }
  if (source.originKey && source.originKey.trim()) {
    const ok = source.originKey.trim().toLowerCase();
    return `origin:${ok.includes(".") || ok.includes("/") ? normalizeHostKey(ok) : ok}`;
  }
  if (source.url && source.url.trim()) {
    return `origin:${normalizeHostKey(source.url)}`;
  }
  if (source.title && source.title.trim()) {
    return `title:${source.title.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 64)}`;
  }
  return `unknown:${index}`;
}

/**
 * Counts truly independent sources, collapsing syndicated copies, shared wire stories,
 * shared datasets, circular/syndicated origins, and AI repeats into a single source group.
 */
export function countIndependentSources(sources: EpistemicSource[]): IndependentSourceReport {
  const groupMap = new Map<string, IndependentSourceGroup>();
  let totalCount = 0;

  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    if (!src) continue;
    totalCount += 1;

    // AI repeats do not add independent evidentiary weight
    const key = src.isAiRepeat
      ? src.syndicatedFrom
        ? `origin:${normalizeHostKey(src.syndicatedFrom)}`
        : src.wireOrDataset
        ? `wire:${src.wireOrDataset.trim().toLowerCase()}`
        : "ai-repeat:non-independent"
      : deriveGroupKey(src, i);

    const existing = groupMap.get(key);
    if (existing) {
      existing.members.push(src);
      if (src.isPrimary) existing.primaryIncluded = true;
      if (src.agrees === false) existing.hasDisagreement = true;
    } else {
      groupMap.set(key, {
        groupKey: key,
        primaryIncluded: Boolean(src.isPrimary),
        members: [src],
        hasDisagreement: src.agrees === false,
      });
    }
  }

  const groups = Array.from(groupMap.values());
  // Groups consisting exclusively of unattributed AI repeats count as 0 independent sources.
  const independentGroups = groups.filter(
    (g) => !(g.groupKey === "ai-repeat:non-independent" && g.members.every((m) => m.isAiRepeat))
  );
  const independentCount = independentGroups.length;
  const primaryCount = independentGroups.filter((g) => g.primaryIncluded).length;
  const agreesCount = sources.filter((s) => s.agrees === true).length;
  const disagreesCount = sources.filter((s) => s.agrees === false).length;
  const hasDisagreement = disagreesCount > 0 && agreesCount > 0;

  let confidenceNote: string;
  if (totalCount === 0 || independentCount === 0) {
    confidenceNote = "No independent sources counted; treat claim as unverified / low confidence.";
  } else if (hasDisagreement) {
    confidenceNote = `${independentCount} independent source group(s) checked with conflicting claims; show both sides and keep confidence calibrated.`;
  } else if (independentCount === 1 && totalCount > 1) {
    confidenceNote = `${totalCount} item(s) trace to 1 independent source group (repeated/syndicated copies do not raise confidence).`;
  } else if (primaryCount === 0) {
    confidenceNote = `${independentCount} independent secondary source group(s) counted; no primary source yet.`;
  } else {
    confidenceNote = `${independentCount} independent source group(s) counted (${primaryCount} with a primary source); still check methods, dates, and assumptions.`;
  }

  return {
    totalCount,
    independentCount,
    primaryCount,
    hasDisagreement,
    groups,
    confidenceNote,
  };
}

export interface EpistemicGuardResult {
  text: string;
  flaggedPhrases: string[];
  modified: boolean;
}

interface OverclaimRule {
  pattern: RegExp;
  replacement: string;
  /** Optional extra filter on matched text and surrounding prose */
  shouldSkip?: (match: RegExpExecArray, source: string) => boolean;
}

const NEGATION_PREFIX_RE =
  /\b(?:not|never|no|none|neither|nor|cannot|can't|can’t|isn't|isn’t|aren't|aren’t|won't|won’t|don't|don’t|doesn't|doesn’t|rarely|hardly|without|avoid|claim(?:ing|s)?|say(?:ing|s)?|mean(?:s)?|imply|implies)\s+(?:be\s+|that\s+|it\s+is\s+|it's\s+|proven\s+|really\s+|always\s+|ever\s+|necessarily\s+|strictly\s+|completely\s+|100(?:\s*%|\s+percent)\s+)*$/i;

function isAlreadyNegated(source: string, matchIndex: number): boolean {
  const before = source.slice(Math.max(0, matchIndex - 56), matchIndex);
  return NEGATION_PREFIX_RE.test(before);
}

const IMPOSSIBILITY_QUALIFIER_RE =
  /\b(?:under\s+(?:the(?:se)?|stated|those|current|this)|assuming|assumption|given\s+(?:the|these|that)|within\s+(?:this|the)\s+(?:formal\s+)?system|in\s+(?:a\s+|the\s+)?(?:formal\s+system|peano|zfc|robinson|euclidean|newtonian|finite|turing|deterministic|model|axioms?)|proof\b|prove[sd]?\s+by|contradiction|invariant|pigeonhole|counting|reduction|diagonalization|halting\s+problem|g[oö]del|incompleteness|cantor|arrow(?:'s)?|constraints?|rules?\s+of|if\s+we\s+(?:relax|remove|change)|unless\s+we|effectively\s+axiomatized)\b/i;

function hasNearbyImpossibilityQualification(
  source: string,
  matchIndex: number,
  matchLength: number
): boolean {
  const before = source.slice(0, matchIndex);
  const after = source.slice(matchIndex + matchLength);
  const prevBreak = Math.max(
    before.lastIndexOf(". "),
    before.lastIndexOf("! "),
    before.lastIndexOf("? "),
    before.lastIndexOf(".\n"),
    before.lastIndexOf("\n")
  );
  const sentenceStart = prevBreak === -1 ? 0 : prevBreak + 1;
  const nextBreakCandidates = [
    after.indexOf(". "),
    after.indexOf("! "),
    after.indexOf("? "),
    after.indexOf("\n"),
  ].filter((idx) => idx !== -1);
  const sentenceEnd =
    nextBreakCandidates.length > 0
      ? matchIndex + matchLength + Math.min(...nextBreakCandidates)
      : source.length;
  const sentence = source.slice(sentenceStart, sentenceEnd);
  return IMPOSSIBILITY_QUALIFIER_RE.test(sentence);
}

const OVERCLAIM_RULES: OverclaimRule[] = [
  // Gödel & limit-theorem misuse ban
  {
    pattern: /\bG[oö]del(?:'s\s+(?:incompleteness\s+)?theorems?)?\s+(?:proves?|shows?|means?)\s+(?:that\s+)?truth\s+is\s+unknowable\b/gi,
    replacement:
      "Gödel's theorems do not show truth is unknowable (they apply only to consistent, effectively axiomatized formal systems encoding elementary arithmetic)",
  },
  {
    pattern: /\bG[oö]del(?:'s\s+(?:incompleteness\s+)?theorems?)?\s+(?:proves?|shows?|means?)\s+(?:that\s+)?nothing\s+can\s+be\s+proven\b/gi,
    replacement:
      "Gödel's theorems do not show nothing can be proven (they concern specific formal systems meeting their stated conditions)",
  },
  {
    pattern: /\bG[oö]del(?:'s\s+(?:incompleteness\s+)?theorems?)?\s+(?:proves?|shows?|means?)\s+(?:that\s+)?(?:science|physics|reality|the\s+universe|everything|life)\s+is\s+incomplete\b/gi,
    replacement:
      "Gödel's theorems apply only to qualifying formal arithmetic systems, not directly to physical reality or science",
  },
  {
    pattern: /\bG[oö]del(?:'s\s+(?:incompleteness\s+)?theorems?)?\s+(?:proves?|shows?|means?)\s+(?:that\s+)?(?:AI|humans?|we)\s+can\s+never\s+(?:understand|know|solve|prove)\b/gi,
    replacement:
      "Gödel's theorems do not establish general limits on what humans or AI can understand outside qualifying formal systems",
  },
  {
    pattern: /\b(?:by|via|from|due\s+to)\s+G[oö]del(?:'s\s+(?:incompleteness\s+)?theorems?)?\s*,?\s*(?:this|it|that)\s+is\s+(?:impossible|undecidable|unprovable|unknowable)\b/gi,
    replacement:
      "Gödel's theorems apply only if a named formal system meets their conditions (consistent, effectively axiomatized, encoding elementary arithmetic)",
  },
  // Practical success is not truth
  {
    pattern: /\b(?:proven|proved)\s+because\s+(?:it\s+)?(?:works?|worked|passed|passes|builds?|built|deploys?|deployed|is\s+popular)\b/gi,
    replacement: "supported in tested cases (working or passing is not general proof)",
  },
  {
    pattern: /\b(?:correct|true|proven|proved)\s+because\s+(?:all\s+)?(?:the\s+)?tests?\s+pass(?:ed)?\b/gi,
    replacement: "consistent with current tests (passing tests do not prove general correctness)",
  },
  {
    pattern: /\btests?\s+pass(?:ed)?\s*,?\s*(?:so|therefore|thus)\s+(?:it\s+is\s+|it's\s+)?(?:true|correct|proven|proved|bug[- ]free)\b/gi,
    replacement: "tests passed in checked cases (does not prove general correctness)",
  },
  {
    pattern: /\bworked\s+for\s+me\s*,?\s*(?:so|therefore|thus)\s+(?:it\s+is\s+|it's\s+)?(?:true|correct|proven|proved)\b/gi,
    replacement: "worked in that case (anecdotal success does not prove it holds in general)",
  },
  {
    pattern: /\b(?:it\s+)?works?\s*,?\s*(?:so|therefore|thus)\s+(?:it\s+is\s+|it's\s+)?(?:true|correct|proven|proved)\b/gi,
    replacement: "it worked in tried cases (practical success does not prove it is true in general)",
  },
  // Internal consistency is not truth
  {
    pattern: /\baccurate\s+because\s+(?:it\s+is\s+|it's\s+)?(?:internally\s+)?(?:consistent|coherent|self[- ]consistent)\b/gi,
    replacement: "internally consistent (does not establish external accuracy)",
  },
  {
    pattern: /\b(?:proven|proved)\s+by\s+(?:its\s+own\s+)?(?:internal\s+)?(?:consistency|coherence|logic\s+alone)\b/gi,
    replacement: "internally consistent (premises still require outside evidence)",
  },
  {
    pattern: /\b(?:internally\s+)?(?:consistent|coherent|self[- ]consistent|logically\s+valid)\s*,?\s*(?:so|therefore|thus)\s+(?:it\s+is\s+|it's\s+)?(?:true|correct|proven|proved|sound)\b/gi,
    replacement: "internally consistent (validity alone does not prove premises are true)",
  },
  // A working baseline is not proven
  {
    pattern: /\b(?:the\s+)?(?:working\s+)?baseline\s+(?:proves?|proved)\s+(?:that\s+)?(?:it\s+is\s+|it's\s+)?(?:true|correct|right|valid|sound)\b/gi,
    replacement: "matches the chosen baseline (an assumed baseline does not prove truth)",
  },
  {
    pattern: /\b(?:the\s+)?(?:working\s+)?baseline\s+(?:proves?|proved)\b/gi,
    replacement: "the assumed baseline suggests (not proven)",
  },
  {
    pattern: /\b(?:matches?|matched|beats?|beat|better\s+than)\s+(?:the\s+)?baseline\s*,?\s*(?:so|therefore|thus)\s+(?:it\s+is\s+|it's\s+)?(?:true|correct|proven|proved)\b/gi,
    replacement: "compares favorably to the assumed baseline (does not prove correctness)",
  },
  {
    pattern: /\bbaseline\s+(?:works?|is\s+working)\s*,?\s*(?:so|therefore|thus)\s+(?:it\s+is\s+|it's\s+)?(?:true|correct|proven|proved)\b/gi,
    replacement: "baseline works in checked cases (assumed, not proven correct)",
  },
  // General absolute-certainty rules
  {
    pattern: /\b(?:verified|checked)\s+100(?:\s*%|(?:\s+percent\b))/gi,
    replacement: "checked (not proven)",
  },
  {
    pattern: /\b100(?:\s*%|\s+percent)\s+(?:guaranteed|proven)\b/gi,
    replacement: "strongly supported (not guaranteed)",
  },
  {
    pattern: /\b100(?:\s*%|\s+percent)\s+(?:correct|accurate|true|exact|right|certain|sure)\b/gi,
    replacement: "well-supported (not guaranteed)",
  },
  {
    pattern: /\bverified\s+(?:to be\s+)?correct\b/gi,
    replacement: "checked (not proven)",
  },
  {
    pattern: /\bproven\s+fact\b/gi,
    replacement: "strongly supported finding",
  },
  {
    pattern: /\bdefinitely\s+correct\b/gi,
    replacement: "likely correct (check assumptions)",
  },
  {
    pattern: /\bcertainly\s+correct\b/gi,
    replacement: "likely correct (check assumptions)",
  },
  {
    pattern: /\babsolutely\s+(?:certain|sure|true|correct|guaranteed)\b/gi,
    replacement: "high confidence (not certain)",
  },
  {
    pattern: /\bguaranteed\s+to\s+(?:work|succeed|be\s+(?:correct|true|accurate|exact|right))\b/gi,
    replacement: "expected to work (depends on inputs/conditions)",
  },
  {
    pattern: /\bguarantee(?:d)?\b/gi,
    replacement: "expected (not guaranteed)",
    shouldSkip: (match, source) => {
      // Preserve common non-epistemic financial/warranty terms like "money-back guarantee"
      const before = source.slice(Math.max(0, match.index - 24), match.index);
      const after = source.slice(match.index + match[0].length, match.index + match[0].length + 24);
      if (/money[- ]back\s*$/i.test(before) || /^\s*(?:refund|warranty|policy)/i.test(after)) {
        return true;
      }
      return false;
    },
  },
  // Bare absolute impossibility claims without nearby constraints/proof
  {
    pattern: /\b(?:it\s+is\s+|it's\s+|this\s+is\s+|that\s+is\s+|that's\s+)?(?:completely\s+|utterly\s+|simply\s+|literally\s+)?impossible(?:\s+to\s+(?:do|solve|fix|prove|build|achieve|know|predict|verify))?\b/gi,
    replacement: "not shown to be possible (not proven impossible without stated constraints and proof)",
    shouldSkip: (match, source) =>
      hasNearbyImpossibilityQualification(source, match.index, match[0].length),
  },
  {
    pattern: /\bcannot\s+(?:ever\s+)?be\s+(?:done|solved|proven|proved|built|achieved)\b/gi,
    replacement: "has no known method under stated info (not proven impossible)",
    shouldSkip: (match, source) =>
      hasNearbyImpossibilityQualification(source, match.index, match[0].length),
  },
  {
    pattern: /\b(?:is|are)\s+(?:unprovable|undecidable)\b/gi,
    replacement: "is not known to be provable/decidable (specify the formal system and conditions)",
    shouldSkip: (match, source) =>
      hasNearbyImpossibilityQualification(source, match.index, match[0].length),
  },
];

function normalizeForQuoteMatch(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function isQuotedFromUser(segmentText: string, userPromptNormalized: string): boolean {
  if (!userPromptNormalized) return false;
  const inner = segmentText.slice(1, -1);
  const normInner = normalizeForQuoteMatch(inner);
  return normInner.length >= 3 && userPromptNormalized.includes(normInner);
}

/**
 * Splits a string into protected segments (fenced code blocks, inline code,
 * Markdown blockquotes, and double-quoted phrases) and editable prose segments.
 */
function guardProseSegment(
  prose: string,
  flaggedPhrases: Set<string>
): string {
  let out = prose;
  for (const rule of OVERCLAIM_RULES) {
    out = out.replace(rule.pattern, (...args) => {
      const fullMatch = args[0] as string;
      const offset = args[args.length - 2] as number;
      const source = args[args.length - 1] as string;
      if (isAlreadyNegated(source, offset)) {
        return fullMatch;
      }
      const execLike = Object.assign([fullMatch], {
        index: offset,
        input: source,
      }) as RegExpExecArray;
      if (rule.shouldSkip?.(execLike, source)) {
        return fullMatch;
      }
      flaggedPhrases.add(fullMatch);
      return rule.replacement;
    });
  }
  return out;
}

/**
 * Lightweight output guard that detects and softens absolute-certainty phrases in prose
 * WITHOUT mangling fenced code blocks, inline code, Markdown blockquotes, quoted user text,
 * or mathematical percentage expressions (e.g. "100% of 50 = 50", "0.5 = 50%").
 */
export function guardEpistemicOutput(
  text: string,
  opts?: { userPrompt?: string }
): EpistemicGuardResult {
  if (!text) {
    return { text: "", flaggedPhrases: [], modified: false };
  }

  const userPromptNormalized = normalizeForQuoteMatch(opts?.userPrompt || "");
  const flaggedPhrases = new Set<string>();

  // 1. Protect fenced code blocks (```...```) and process line-by-line outside them.
  const fencedParts = text.split(/(```[\s\S]*?```)/g);
  const guardedParts = fencedParts.map((part, idx) => {
    if (idx % 2 === 1) {
      // Inside fenced code block: leave untouched
      return part;
    }

    const lines = part.split("\n");
    return lines
      .map((line) => {
        // Leave Markdown blockquotes untouched (often quoting user or external source)
        if (/^\s*>/.test(line)) {
          return line;
        }
        // Leave pure inline code & double-quoted user excerpts untouched
        const tokenParts = line.split(/(`[^`\n]*`|"[^"\n]{1,160}")/g);
        return tokenParts
          .map((tok, tIdx) => {
            if (tIdx % 2 === 1) {
              if (tok.startsWith("`")) return tok;
              if (isQuotedFromUser(tok, userPromptNormalized)) return tok;
              // Leave quoted text untouched in general so citations/direct quotes stay verbatim
              return tok;
            }
            return guardProseSegment(tok, flaggedPhrases);
          })
          .join("");
      })
      .join("\n");
  });

  const nextText = guardedParts.join("");
  return {
    text: nextText,
    flaggedPhrases: Array.from(flaggedPhrases),
    modified: nextText !== text,
  };
}
