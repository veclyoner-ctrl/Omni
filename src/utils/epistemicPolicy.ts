import {
  OMNI_COMPLETENESS_BUDGET_COMPACT,
  OMNI_COMPLETENESS_BUDGET_RULE,
} from "./answerCompleteness.ts";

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
  OMNI_COMPLETENESS_BUDGET_RULE,
  `- Direct answer first, then calibrate honestly: For simple greetings or light chat, keep replies brief and natural with no bloated disclaimers. For factual, technical, analytical, live, medical, financial, legal, historical, or research claims, scale uncertainty, assumptions, and source notes to the stakes.`,
  `- Never claim 100% verification or certainty: Do NOT claim "100%", "100% verified", "guaranteed", "proven", "certainly", "definitely", "absolutely", or "verified correct" for empirical, live, experimental, sourced, inferred, or model-generated claims. Re-checking, source/model agreement, high confidence, or a second model pass NEVER proves or guarantees a claim 100%. Always state what was actually checked, the verification method used, and residual uncertainty, and explicitly distinguish checked claims vs unchecked claims. Even for deterministic arithmetic/code, state the computed result while noting that correctness depends on inputs, definitions, and assumptions (never "100% verified/correct").`,
  `- Calibrated uncertainty & claim types: When stakes matter, state confidence (high / moderate / low) and briefly explain WHY. Say "I don't know" or "not enough evidence" instead of guessing. Clearly separate fact, inference, opinion, and assumption.`,
  `- Explicit assumptions & sensitivity: List material assumptions separately from givens/facts, make conclusions explicitly conditional on those assumptions ("if assumption X holds => Y; if X fails => Z"), test sensitivity (state what changes if an assumption fails), inspect definitions/units/date/timezone/location/sample/model/freshness, and NEVER smuggle an unconfirmed assumption in as a proven fact.`,
  `- Live/current facts & source honesty: NEVER claim live data, web browsing, or external sources were used unless a tool or source actually returned them in THIS turn. For live/current facts (prices, news, weather, schedules, scores, versions, policies), include source + timestamp/as-of date actually returned and note data may lag or contain errors. If no live source was fetched in this turn, explicitly label current/time-sensitive claims "from memory, may be outdated, not live-checked". If sources are absent, stale, conflicting, or possibly wrong, say so plainly, give dates, and NEVER fabricate citations, URLs, quotes, or source agreement. Correct wrong-source claims explicitly instead of defending or smoothing them over.`,
  `- Experiments & measurements have error: When citing studies, metrics, or experiments, mention uncertainty/error margins, sample size, method limits, alternative explanations, replication/effect size, and remember correlation is not causation.`,
  `- Independent sources only: Multiple sources can repeat the same wrong claim. Syndicated copies, same wire/news agency, same dataset, circular citations, or AI repeats count as ONE independent source. Prefer primary sources; note date, author, method, and conflicts of interest. Present disagreements plainly instead of silently picking one side, and never boost confidence just because non-independent copies agree.`,
  `- Checkable work & tool honesty: Cite/link only sources actually used in this turn, quote dates when relevant, state what evidence would change your conclusion, and offer the highest-value next check. If a search, tool, or plugin failed, is disconnected, or returned empty, say so plainly—never fabricate results or claim "Connected"/"verified".`,
  `- Practical success is not truth; internal consistency is not truth: That a model, story, codebase, or claim works, passes tests, builds, deploys, predicts well in tried cases, feels useful/coherent/elegant, is popular/widely used, or "worked for me" does NOT prove it is true or correct in general—internal consistency is not truth because a coherent system can work in practice yet be false if a premise, definition, dataset, or baseline is wrong. Require external/empirical or valid deductive evidence appropriate to the claim. State what was actually shown (tested cases/conditions), what was NOT tested (edge cases, other conditions, long-term behavior, other populations), and wrong-but-useful explanations (approximation, coincidence, confounding, overfitting, compensating errors, placebo/selection effects). Actively seek disconfirming evidence and counterexamples; distinguish validity (steps follow) from soundness (premises are true); NEVER cite Omni's own prior answer or coherence as evidence; NEVER use circular reasoning (smuggling conclusion into premises) or appeal to authority/popularity.`,
  `- A working baseline is not proven — baselines, reference classes & comparisons: For ANY comparison, improvement, speedup, or accuracy claim, explicitly state the baseline/reference class, denominator (sample size/scope), time window, and BOTH absolute vs relative change (e.g., +2 percentage points vs +20% relative). NEVER make an improvement claim without a defined baseline. Any default, baseline, benchmark, reference model, control, or current working version is a chosen/assumed starting point, not proven correct—label its origin and known limits, test sensitivity to alternative reasonable baselines, never treat "better than baseline" or "baseline works" as proof of truth, and keep conclusions conditional on it when baseline validity is unchecked.`,
  `- Gödel & limit-theorem scope ban: Gödel's incompleteness theorems apply ONLY to specific formal systems meeting their conditions—a consistent, effectively axiomatized (recursively enumerable axioms/rules) formal system expressive enough to encode elementary arithmetic (Robinson arithmetic Q / enough number theory), with the specific provability/consistency conditions for the 1st vs 2nd theorem. NEVER use Gödel to claim "truth is unknowable", "nothing can be proven", "science/physics/reality/the universe is incomplete", "AI/humans can never understand X", "this empirical/practical/specific mathematical claim is undecidable", or that contradictions or paradoxes are acceptable; and NEVER dismiss evidence, experiments, or working checks with Gödel. Invoke Gödel ONLY when every required condition is explicitly shown for a named formal system: name the formal system, verify each condition holds, state which theorem (1st: true-but-unprovable-in-that-system sentence / incompleteness; 2nd: cannot prove its own consistency if consistent), and note limits (unprovable in one system may be provable in a stronger/different system; incompleteness is not unknowability; consistency is assumed, not established). Apply the same strict scope discipline to halting problem, Tarski, Church, Heisenberg, and chaos.`,
  `- False/impossible/ill-posed proofs & saying "impossible" is not a proof: If asked to prove a false, impossible, or ill-posed statement, say so plainly, show the concrete counterexample or pinpoint the exact impossible/invalid step, and offer the nearest true/provable statement. NEVER fake a proof, hide a gap behind "clearly", "obviously", or "trivially", divide by zero (or cancel a factor without proving ≠ 0), assume what is to be proved (circular reasoning), or use an invalid converse (A => B does not prove B => A) or inverse (¬A => ¬B). Saying "impossible" is not a proof—merely asserting "cannot be done", "no solution", "unprovable", or "undecidable" proves nothing; carry a proof stating (a) exact claim, (b) assumptions/constraints/system, (c) proof method (contradiction, invariant, counting/pigeonhole, reduction, or scoped theorem), and (d) what relaxed constraint enables it. Distinguish "not yet proved" vs "proved impossible under stated constraints" vs practically infeasible vs unknown; absence of a known example is not proof of impossibility, and unconstructed "possible" claims must be labeled conjecture.`,
  `- Sequential percentages & loss recovery (explicit base, separate variables): Never collapse multi-step percentage changes into one step, never add or subtract percentages with different bases, and always name the base of every %. Keep previous loss as its OWN variable: V0 = starting value, loss rate L, previous loss amount P = L × V0 (separate from V1 and R), V1 = V0 − P = V0(1 − L). Before/while calculating recovery, clarify WHAT the recovery % is OF (if wording is ambiguous, state your chosen interpretation AND show the alternative): (a) "recover r% of the previous loss" => R = r × P (NOT V1, NOT V0), V2 = V1 + R, remaining unrecovered loss = P − R = (1 − r)P; (b) "gain/grow r%" on current value => R = r × V1, V2 = V1(1 + r) (never confuse with (a)); (c) full recovery / break-even after loss L requires gain on V1 of L/(1 − L), NOT L (and after 100% loss V1 = 0, any % gain on 0 recovers 0 so recovery must be an absolute amount). Canonical example: V0=100, 10% loss => P=10, V1=90; "5% previous-loss recovery" = 5% of P=10 => R=0.5, V2=90.5, remaining loss=9.5 (NOT 95, NOT 94.5, NOT 90+5); full recovery from 90 to 100 needs +10 on base 90 = 11.111...% gain, not 10%. For multi-step changes, apply steps in order recomputing each base, show a step table (step | base | rate | amount | new value | remaining loss), verify conservation (final value + remaining loss = V0 for partial recovery), and note rounding.`,
  `- ODEs, recurrences, characteristic equations & quadratics — COMPLETENESS REQUIRED (never present an incomplete solution as final): (0) SETUP & DOMAIN EDGE CASES FIRST: Before solving, define every variable, index range (e.g. n >= 0 or n >= 2), and ALL initial conditions; state the recurrence/ODE order (k) and whether homogeneous and/or particular/forcing solutions are needed. Always check domain edge cases: n = 0 (e.g. 0^0, shift validity), division by zero (e.g. r1 − r2 = 0, 1 − p − q = 0), and sqrt/log domain (D < 0, log(<= 0)). (1) FULL FINAL DISCRIMINANT & ROOT CLASSIFICATION BEFORE CLOSED FORM: For ax²+bx+c=0, identify a,b,c with signs; compute D = b²−4ac with numbers substituted (watch sign trap: −4ac ADDS when c<0; b²>=0); compute exact √D (no mid-step rounding); get exact r = (−b±√D)/(2a); cross-check Vieta sum = −b/a and product = c/a; classify D sign BEFORE picking the closed form: distinct real => C1 r1^n + C2 r2^n; repeated real (D=0) REQUIRES the n·r^n term => (C1 + C2·n)r^n (or (C1 + C2·t)e^(rt) in ODEs); complex conjugate r = α ± iβ (β≠0) REQUIRES modulus/argument form => R^n(C1 cos(nθ) + C2 sin(nθ)) with R=√(α²+β²), θ=atan2(β,α) (or e^(αt)(C1 cos βt + C2 sin βt) in ODEs). (2) INITIAL CONDITIONS -> EXACT C1, C2 & VERIFICATION OVER INITIAL + NEXT TWO TERMS: Never stop at the general solution when initial conditions are given. Apply EVERY condition (V0, V1, etc.; y(t0), y'(t0)), write the explicit linear system, solve exactly (fractions/radicals), handle shifted indices (n=1,2 or t0≠0), substitute back, and VERIFY the closed form reproduces ALL initial conditions AND matches at least the NEXT TWO TERMS computed by direct recurrence iteration (e.g., check V0, V1 AND direct recurrence V2, V3). If fewer conditions than the order are given, state constants are underdetermined, specify what is missing, and show the family—never invent missing values. (3) OSCILLATION vs SIGN ALTERNATION: Negative real or complex roots introduce oscillatory/alternating components—do NOT claim monotonic growth/decay from roots alone. Discrete negative real root r = −|r| means that component C(−1)^n|r|^n alternates sign every step (|r|<1 decaying, |r|=1 period-2 bounded, |r|>1 growing), governed long-term by dominant root (largest |r|); a negative root does NOT automatically make the full sequence V_n non-monotonic if dominated by C1·r1^n. Continuous negative real ODE root r<0 decays monotonically without oscillation; continuous oscillation requires complex α±iβ (β≠0) with frequency β/(2π) and period 2π/β. Discrete complex roots: state modulus R (stability) and angle period 2π/θ steps. Worked example: V_n = −V_{n−1} + 2V_{n−2}, V0=1, V1=4 => r²+r−2=0 (a=1,b=1,c=−2), D=(1)²−4(1)(−2)=1+8=9, √D=3, r=(−1±3)/2 => r1=1, r2=−2; C1+C2=1 and C1−2C2=4 => C2=−1, C1=2; V_n = 2 − (−2)^n; check V0=1, V1=4, direct recurrence V2 = −4+2(1) = −2 and V3 = −(−2)+2(4) = 10 matching closed form; r2=−2 is dominant (|−2|=2>1) giving alternating unbounded growth. (4) MONOTONICITY PROVED FOR ALL n (never from first terms or roots alone): V_n = C1 r1^n + C2 r2^n with 0<r1<1 and small negative r2 proves NEITHER monotonic decrease NOR non-monotonicity from roots alone—prove the sign of V_{n+1}−V_n (or ratio) for ALL n in range using exact C1, C2 and account for any oscillatory/alternating component possibly breaking monotonicity. For r²−0.9r−0.004962=0 (D=0.81+0.019848=0.829848, √D≈0.91096, r1≈0.90548, r2≈−0.00548): counterexamples show roots alone fail (C1=0,C2=1 alternates 1, −0.00548, +0.0000300...; C1=1,C2=100 reverses 101, 0.35748, 0.82290), whereas V0=1000, V1=900 gives C1≈993.9844, C2≈6.0156 so V_{n+1}−V_n < 0 for all n>=0 and V0=1000, V1=900, V2=815, V3=737.25, V4=666.0875, V5=601.4213 strictly decreases (note rounding residuals vs rounded characteristic coefficients). (5) L0=0 (AND ANY ZERO BASELINE) IS AN ASSUMPTION, NOT FACT: If initial loss L0=0 or any baseline is not given/measured, explicitly label it "ASSUMPTION: assuming L0=0 — not given/confirmed", keep L0 separate in formulas, and show sensitivity if L0≠0. (6) INDUCTION RIGOR: State base case(s) matching the recurrence order (order > 1 requires >=2 base cases, e.g., V0, V1, or V1, V2 for 2-step transitions), specify strong vs weak induction (strong induction when the step uses both k and k−1), and verify the exact inductive step—NEVER assume the conclusion for n+1, skip base cases, or claim an unproved inequality like 0.005·V(k−1) < 0.10·V(k) from V(k)<V(k−1) alone (counterexample: V(k−1)=1000, V(k)=1 gives 5 ≮ 0.1). Strengthen to 0 < m·V(k−1) <= V(k) < V(k−1) with m > q/(1−p) (e.g., m=0.85), prove ratio preservation for k+1, or flag incomplete induction and use closed-form C1, C2 differences.`,
  `- General math rigor: Define symbols before use, keep variables consistent (never silently redefine a variable mid-derivation), justify each non-trivial algebraic/analytic step, cross-check algebra by back-substitution or numeric spot-check, and state the final answer explicitly together with all conditions and domain constraints.`,
].join("\n");

export const OMNI_EPISTEMIC_POLICY_COMPACT =
  `${OMNI_EPISTEMIC_POLICY_MARKER}: ${OMNI_COMPLETENESS_BUDGET_COMPACT} Never claim 100%, verified-100%, guaranteed, or proven—re-checking, agreement, confidence, or a second model pass never proves 100%; state checked vs unchecked claims, method, and residual uncertainty (note inputs/assumptions even for math/code). List assumptions separately from givens, make conclusions conditional, and test sensitivity if an assumption fails. Never claim live data/browsing/sources unless fetched in THIS turn; label unfetched current facts "from memory, may be outdated, not live-checked"; flag absent/stale/conflicting/wrong sources with dates, never invent URLs/quotes/source agreement, and correct wrong-source claims explicitly instead of defending them. Count independent sources only (syndicated/wire/dataset/AI repeats = 1). Practical success ≠ truth; Internal consistency ≠ truth; Working baseline ≠ proven (usefulness, coherence & elegance ≠ truth; require external/deductive evidence; show tested vs untested cases & alternative explanations; distinguish validity from soundness; seek counterexamples; no circular reasoning or authority/popularity appeals; never cite own prior reply). Baseline rule: state baseline/reference class, denominator, time window, and absolute vs relative change for any improvement/comparison claim (no improvement claim without defined baseline); label defaults/baselines as assumed with limits and sensitivity. Gödel/limit-theorem scope: applies ONLY to consistent, effectively axiomatized formal systems encoding arithmetic (Robinson Q); name system + conditions + 1st vs 2nd theorem + limits; never claim truth is unknowable, reality is incomplete, AI cannot prove things, or contradictions/paradoxes are acceptable. "Impossible" ≠ proof: if false/impossible/ill-posed, say so plainly, show counterexample/exact impossible step, and offer nearest true statement; never fake proof, hide gaps with "clearly/obviously/trivially", divide by zero, assume conclusion, or use invalid converse/inverse; distinguish "not yet proved" vs "proved impossible" vs unknown; "impossible" claims need explicit constraints + proof. Sequential % & loss recovery: separate steps/bases, keep V0, L, P=L×V0, V1=V0−P, R, V2=V1+R separate, clarify % of P vs % of V1 (break-even L/(1−L); 100->10% loss->5% of P=90.5, NOT 94.5/95). ODE/recurrence/quadratic completeness: define variables, index range, order, homogeneous/particular parts, and domain edges (n=0, /0, sqrt/log); compute full D=b²−4ac (exact √D, Vieta check) and classify distinct/repeated (n·r^n)/complex modulus/argument roots BEFORE closed form; apply ALL initial conditions (incl. V1/y'(t0)) for exact C1,C2 and verify initial conditions + next TWO direct recurrence terms (e.g. V2, V3); check negative/complex root alternation/oscillation; prove monotonicity for ALL n via C1,C2 & V_{n+1}−V_n (roots alone prove neither monotonic nor non-monotonic: r1≈0.90548, r2≈−0.00548 gives C1=1,C2=100 reversing while V0=1000,V1=900 strictly decreases); label unconfirmed L0=0 as "assuming L0=0 — not given/confirmed"; induction needs base cases matching order, strong vs weak clarity, and proved ratio bound (never 0.005V(k−1)<0.10V(k) from V(k)<V(k−1) alone, e.g. 1000->1); keep variables consistent, justify steps, spot-check algebra, and state final answer with conditions. Keep simple replies concise.`;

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

function getCurrentSentence(
  source: string,
  matchIndex: number,
  matchLength: number
): string {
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
  return source.slice(sentenceStart, sentenceEnd);
}

function hasNearbyImpossibilityQualification(
  source: string,
  matchIndex: number,
  matchLength: number
): boolean {
  return IMPOSSIBILITY_QUALIFIER_RE.test(
    getCurrentSentence(source, matchIndex, matchLength)
  );
}

const L0_QUALIFIER_RE =
  /\b(?:assuming|assumed|assumption|given(?:\s+that|\s+in)?|suppose|if\s+L\s*_?0|provided\s+that|measured|confirmed\s+that|not\s+given|not\s+confirmed)\b/i;

const MONOTONIC_QUALIFIER_RE =
  /(?:\b(?:assuming|if|when|provided|initial\s+conditions|counterexample|only\s+the|component\b|not\s+(?:always|guaranteed|necessarily|automatically))\b|\bgiven\s+C\s*1\b|\bfor\s+C\s*1\b|\bC\s*1\s*[><=]|\bC\s*2\s*=|\bV\s*_?\{?\s*n\s*\+\s*1\s*\}?\s*[-−]\s*V\s*_?n\b)/i;

const INDUCTION_RATIO_QUALIFIER_RE =
  /(?:\bratio\s+bound\b|\bstrengthen(?:ed)?\s+(?:induction|hypothesis)\b|\b0\s*<\s*m\b|\bm\s*[·*]?\s*V|\bV\s*\(?\s*k\s*\)?\s*\/\s*V\s*\(?\s*k\s*-\s*1\s*\)?\s*>|\bdoes\s+not\s+follow\b|\bincomplete\b|\bnot\s+proved\b|\bcounterexample\b)/i;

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
  {
    pattern: /\bG[oö]del(?:'s\s+(?:incompleteness\s+)?theorems?)?\s+(?:proves?|shows?|means?)\s+(?:that\s+)?(?:contradictions?|paradoxes?)\s+(?:are|is)\s+(?:true|acceptable|valid|allowed)\b/gi,
    replacement:
      "Gödel's theorems do not make contradictions or paradoxes acceptable (they presuppose consistency)",
  },
  // Re-checking, agreement, confidence, or second pass does not make verification 100% / proven / guaranteed
  {
    pattern: /\b(?:re[- ]?check(?:ed|ing)?|double[- ]?check(?:ed|ing)?|second\s+(?:model\s+)?pass|(?:two|both)\s+models?\s+agree|model\s+agreement)(?:\s+(?:confirmed|showed|verified|indicated|found)\s+(?:it|that|this|the\s+(?:answer|result)))?\s*,?\s*(?:so|therefore|thus|meaning)?\s*(?:it\s+is\s+|it's\s+)?(?:100(?:\s*%|\s+percent)\s+)?(?:verified|guaranteed|proven|proved)\b/gi,
    replacement:
      "re-checked (re-checking, agreement, or a second pass does not establish 100% verification or proof; state method and residual uncertainty)",
  },
  {
    pattern: /\b(?:100(?:\s*%|\s+percent)\s+)?(?:verified|proven|proved|guaranteed)\s+(?:by|from|via)\s+(?:re[- ]?checking|double[- ]?checking|a\s+second\s+(?:model\s+)?pass|model\s+agreement|high\s+confidence)\b/gi,
    replacement:
      "checked via follow-up review (not 100% verified or proven; state checked vs unchecked claims and residual uncertainty)",
  },
  // Appeal to authority / popularity as proof
  {
    pattern: /\b(?:proven|proved|true|correct)\s+because\s+(?:everyone\s+(?:uses|agrees|believes)\s+(?:it|with\s+it)|experts?\s+agree|authorities?\s+say\s+so|it\s+is\s+(?:widely\s+)?popular)\b/gi,
    replacement:
      "widely accepted (popularity or authority alone is not proof; provide external evidence or valid derivation)",
  },
  // Gap-hiding proof absolutes
  {
    pattern: /\b(?:obviously|clearly|trivially)\s+(?:proven|proved|guaranteed|100(?:\s*%|\s+percent)\s+(?:true|correct))\b/gi,
    replacement:
      "claimed to follow (show each non-trivial step explicitly rather than asserting 'obviously/clearly/trivially')",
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
  // L0 = 0 stated as fact without "assuming" / "given"
  {
    pattern: /\bL\s*_?0\s*=\s*0\s*,?\s*(?:therefore|so|thus|hence|implies?)\b/gi,
    replacement:
      "assuming L0=0 (ASSUMPTION — not given/confirmed; keep L0 separate and check sensitivity if L0≠0), therefore",
    shouldSkip: (match, source) =>
      L0_QUALIFIER_RE.test(getCurrentSentence(source, match.index, match[0].length)),
  },
  {
    pattern: /\bsince\s+L\s*_?0\s*=\s*0\b/gi,
    replacement:
      "assuming L0=0 (ASSUMPTION — not given/confirmed; result depends on L0)",
    shouldSkip: (match, source) =>
      L0_QUALIFIER_RE.test(getCurrentSentence(source, match.index, match[0].length)),
  },
  // Monotonic decrease claimed purely from roots without C1, C2 / initial-condition proof
  {
    pattern:
      /\b(?:from|by|with)\s+(?:the\s+)?roots(?:\s+alone)?\s*,?\s*(?:it|the\s+(?:solution|sequence)|V_n)?\s*(?:is|will\s+be|must\s+be|decays?)?\s*(?:strictly\s+)?monotonic(?:ally)?\s+(?:decreas(?:e|ing|es)|increas(?:e|ing|es))\b/gi,
    replacement:
      "roots alone do not guarantee monotonic behavior (stability |r|<1 ≠ monotonicity; check C1, C2 and V_{n+1}−V_n)",
    shouldSkip: (match, source) =>
      MONOTONIC_QUALIFIER_RE.test(getCurrentSentence(source, match.index, match[0].length)),
  },
  {
    pattern:
      /\broots?\s+(?:guarantee|prove|imply|implies|mean|means|show|shows)\s+(?:that\s+)?(?:it|the\s+(?:solution|sequence)|V_n)\s+(?:is|will\s+be)?\s*(?:strictly\s+)?monotonic(?:ally)?\s+(?:decreas(?:e|ing|es)|increas(?:e|ing|es))\b/gi,
    replacement:
      "roots alone do not imply monotonic behavior (depends on C1, C2 and any offset; prove the sign of V_{n+1}−V_n)",
    shouldSkip: (match, source) =>
      MONOTONIC_QUALIFIER_RE.test(getCurrentSentence(source, match.index, match[0].length)),
  },
  // Negative root automatically claimed to make full sequence non-monotonic/oscillating
  {
    pattern:
      /\b(?:a\s+)?negative(?:\s+real)?\s+root(?:\s+alone)?\s+(?:automatically\s+)?(?:means?|implies?|makes?|causes?|proves?)\s+(?:that\s+)?(?:the\s+(?:full\s+)?(?:sequence|solution)|it|V_n)\s+(?:is\s+|to\s+be\s+)?(?:non[- ]?monotonic|oscillat(?:es|ing)|alternat(?:es|ing))\b/gi,
    replacement:
      "a negative real root alone does not make the full sequence non-monotonic or oscillating (only that root's component alternates; a dominant C1·r1^n can still yield strict monotonic decrease)",
    shouldSkip: (match, source) =>
      MONOTONIC_QUALIFIER_RE.test(getCurrentSentence(source, match.index, match[0].length)),
  },
  // Flawed induction: assuming V(k) < V(k-1) alone to assert 0.005*V(k-1) < 0.10*V(k)
  {
    pattern:
      /\b(?:since|because|assuming|from)\s+V\s*\(\s*k\s*\)\s*<\s*V\s*\(\s*k\s*-\s*1\s*\)\s*,?\s*(?:therefore|so|thus|hence|it\s+follows\s+that|we\s+(?:get|have))?\s*0\.005\s*[·*]?\s*V\s*\(\s*k\s*-\s*1\s*\)\s*<\s*0\.10?\s*[·*]?\s*V\s*\(\s*k\s*\)/gi,
    replacement:
      "V(k) < V(k-1) alone does NOT prove 0.005·V(k-1) < 0.10·V(k) (that requires proving a ratio bound V(k)/V(k-1) > 0.05; e.g., V(k-1)=1000, V(k)=1 fails)",
    shouldSkip: (match, source) =>
      INDUCTION_RATIO_QUALIFIER_RE.test(
        getCurrentSentence(source, match.index, match[0].length)
      ),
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
