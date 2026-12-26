/**
 * Deterministic quadratic / characteristic-equation & initial-condition solver.
 * Pure TypeScript (no DOM, Node, or third-party deps).
 *
 * Enforces math completeness:
 * 1) Always computes and displays full discriminant D = b^2 - 4ac, exact sqrt(D),
 *    roots, classification, and Vieta sum/product cross-checks.
 * 2) Distinguishes discrete sign alternation (negative real root, stability by |r|,
 *    dominant root) from continuous ODE oscillation (requires complex roots alpha +/- i*beta).
 * 3) Solves the explicit 2x2 system for exact C1, C2 using ALL initial conditions
 *    (never dropping V1 or y'(t0)), verifies back-substitution, and flags
 *    underdetermined systems instead of inventing missing conditions.
 */

export type EquationMode = "discrete" | "continuous";
export type DiscriminantKind = "two_distinct_real" | "repeated_real" | "complex_conjugate";

export interface ExactFraction {
  num: number;
  den: number;
}

export interface ExactRadical {
  coeff: number;
  radicand: number;
  display: string;
}

export interface RootClassification {
  index: 1 | 2;
  valueDisplay: string;
  realPart: number;
  imagPart: number;
  magnitude: number;
  isReal: boolean;
  isNegativeReal: boolean;
  alternatesSign: boolean;
  oscillates: boolean;
  stability:
    | "decay_to_zero"
    | "marginal_bounded"
    | "growth_unbounded"
    | "vanishes_after_start";
  periodStepsOrTime: number | null;
  frequencyHzOrRad: number | null;
  isDominant: boolean;
  summary: string;
}

export type MonotonicStatus =
  | "not guaranteed from roots alone"
  | "monotonic_decreasing"
  | "monotonic_increasing"
  | "constant"
  | "non_monotonic"
  | "conditional";

export interface MonotonicityAnalysis {
  monotonic: MonotonicStatus;
  provenForAllN: boolean;
  differenceFormula: string;
  conditionsSummary: string;
  maxPositiveC2ForDecrease?: number | null;
  maxAbsNegativeC2ForDecrease?: number | null;
  reversalIndex?: number | null;
  sampleTerms?: Array<{ n: number; value: number }>;
  sampleDifferences?: Array<{ n: number; diff: number }>;
  explanation: string;
}

export interface BaselineAssumptionInput {
  variableName?: string;
  assumedValue?: number;
  isGiven: boolean;
  givenSource?: string;
  quad?: QuadraticCharacteristicResult;
  conditions?: Array<{ n: number; value: number }>;
  /** Multiplier k in V_n = homogeneous_n + k * L0 (defaults to 1). */
  offsetPerL0?: number;
  /** Optional shift applied to the two initial condition RHS values per unit L0. */
  initialShiftPerL0?: [number, number];
}

export interface BaselineAssumptionAnalysis {
  variableName: string;
  assumedValue: number;
  isAssumption: boolean;
  status: "given" | "assumed_not_confirmed";
  unconditionalAllowed: boolean;
  label: string;
  symbolicFormula: string;
  offsetPerL0: number;
  deltaC1PerL0: number | null;
  deltaC2PerL0: number | null;
  sensitivitySummary: string;
}

export interface ObservedSequenceStep {
  n: number;
  value: number;
  diffFromPrev: number | null;
  ratioToPrev: number | null;
  modelValue: number | null;
  residual: number | null;
}

export interface ObservedSequenceAnalysis {
  strictlyDecreasing: boolean;
  strictlyIncreasing: boolean;
  monotonic: "monotonic_decreasing" | "monotonic_increasing" | "non_monotonic";
  minObservedRatio: number | null;
  maxObservedRatio: number | null;
  maxAbsResidual: number | null;
  residualNote: string;
  steps: ObservedSequenceStep[];
}

export interface InductionProofInput {
  /** Coefficient p on V_k in V_{k+1} = p*V_k + q*V_{k-1} */
  p: number;
  /** Coefficient q on V_{k-1} in V_{k+1} = p*V_k + q*V_{k-1} */
  q: number;
  /** Initial values V0, V1 (optionally V2) */
  v0: number;
  v1: number;
  v2?: number;
  /**
   * Proposed lower ratio bound m in 0 < m*V(k-1) <= V(k) < V(k-1).
   * Omit to inspect the flawed un-strengthened induction assumption V(k) < V(k-1) alone.
   */
  ratioBoundM?: number;
}

export interface InductionProofResult {
  status: "valid_strengthened_induction" | "incomplete_induction";
  requiredRatioThreshold: number;
  thresholdInequality: string;
  counterexample: {
    prev: number;
    curr: number;
    lhs: number;
    rhs: number;
    explanation: string;
  } | null;
  baseCasesChecked: Array<{ label: string; passed: boolean; detail: string }>;
  monotonicityStepProved: boolean;
  ratioPreservationProved: boolean;
  fallbackRecommendation: string;
  summary: string;
}

export interface QuadraticCharacteristicResult {
  mode: EquationMode;
  a: number;
  b: number;
  c: number;
  discriminant: number;
  discriminantSteps: string;
  signTrapNote: string | null;
  sqrtDiscriminant: ExactRadical;
  kind: DiscriminantKind;
  roots: [
    { real: number; imag: number; exactDisplay: string; fraction: ExactFraction | null },
    { real: number; imag: number; exactDisplay: string; fraction: ExactFraction | null },
  ];
  vietaSumExpected: number;
  vietaSumActual: number;
  vietaProductExpected: number;
  vietaProductActual: number;
  vietaCheckPassed: boolean;
  classifications: RootClassification[];
  dominantSummary: string;
  hasMaskedAlternation: boolean;
  monotonicStatus: "not guaranteed from roots alone";
  monotonicNote: string;
  generalSolutionForm: string;
}

export interface InitialConditionVerification {
  label: string;
  expected: number;
  actual: number;
  passed: boolean;
}

export interface C1C2SolutionResult {
  status: "solved" | "underdetermined" | "singular";
  mode: EquationMode;
  c1: number | null;
  c2: number | null;
  c1Exact: ExactFraction | null;
  c2Exact: ExactFraction | null;
  c1Display: string | null;
  c2Display: string | null;
  systemEquations: string[];
  particularSolution: string | null;
  verification: InitialConditionVerification[];
  allInitialConditionsVerified: boolean;
  previewTerms?: Array<{ index: number; value: number }>;
  nextTwoRecurrenceVerified?: boolean;
  monotonicity?: MonotonicityAnalysis;
  note: string;
}

const EPS = 1e-9;

function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function isSafeInt(n: number): boolean {
  return Number.isFinite(n) && Math.abs(n - Math.round(n)) < 1e-10 && Math.abs(n) <= 1e7;
}

export function makeExactFraction(num: number, den: number): ExactFraction | null {
  if (!isSafeInt(num) || !isSafeInt(den) || Math.round(den) === 0) return null;
  let n = Math.round(num);
  let d = Math.round(den);
  if (d < 0) {
    n = -n;
    d = -d;
  }
  const g = gcdInt(n, d);
  return { num: n / g, den: d / g };
}

export function formatExactFraction(f: ExactFraction): string {
  if (f.den === 1) return `${f.num}`;
  return `${f.num}/${f.den}`;
}

export function simplifySqrtAbs(n: number): ExactRadical {
  const absN = Math.abs(n);
  if (absN === 0) return { coeff: 0, radicand: 0, display: "0" };
  if (isSafeInt(absN)) {
    let rem = Math.round(absN);
    let outside = 1;
    let factor = 2;
    while (factor * factor <= rem) {
      while (rem % (factor * factor) === 0) {
        outside *= factor;
        rem /= factor * factor;
      }
      factor += 1;
    }
    if (rem === 1) {
      return { coeff: outside, radicand: 1, display: `${outside}` };
    }
    return {
      coeff: outside,
      radicand: rem,
      display: outside === 1 ? `√${rem}` : `${outside}√${rem}`,
    };
  }
  const val = Math.sqrt(absN);
  return { coeff: val, radicand: 1, display: `√${absN}` };
}

function formatNum(v: number): string {
  if (Math.abs(v) < 1e-12) return "0";
  const rounded = Number(v.toFixed(6));
  return `${rounded}`;
}

function fmtCoeff(v: number): string {
  return formatNum(v);
}

function formatRealRootExact(
  minusB: number,
  sign: 1 | -1,
  sqrtD: ExactRadical,
  twoA: number
): { value: number; display: string; fraction: ExactFraction | null } {
  const sqrtVal = sqrtD.radicand === 1 ? sqrtD.coeff : sqrtD.coeff * Math.sqrt(sqrtD.radicand);
  const value = (minusB + sign * sqrtVal) / twoA;

  if (sqrtD.radicand === 0) {
    const f = makeExactFraction(minusB, twoA);
    return { value, display: f ? formatExactFraction(f) : formatNum(value), fraction: f };
  }
  if (sqrtD.radicand === 1 && isSafeInt(sqrtD.coeff)) {
    const f = makeExactFraction(minusB + sign * sqrtD.coeff, twoA);
    return { value, display: f ? formatExactFraction(f) : formatNum(value), fraction: f };
  }
  const signStr = sign === 1 ? "+" : "-";
  const display = `(${fmtCoeff(minusB)} ${signStr} ${sqrtD.display})/${fmtCoeff(twoA)}`;
  return { value, display, fraction: null };
}

function formatComplexPairExact(
  minusB: number,
  sqrtAbsD: ExactRadical,
  twoA: number,
  sign: 1 | -1
): string {
  const realFrac = makeExactFraction(minusB, twoA);
  const realStr = realFrac ? formatExactFraction(realFrac) : formatNum(minusB / twoA);
  const signStr = sign === 1 ? "+" : "-";
  const imagPart =
    sqrtAbsD.radicand === 1 && isSafeInt(sqrtAbsD.coeff)
      ? (() => {
          const f = makeExactFraction(Math.abs(sqrtAbsD.coeff), Math.abs(twoA));
          return f ? formatExactFraction(f) : formatNum(Math.abs(sqrtAbsD.coeff / twoA));
        })()
      : `${sqrtAbsD.display}/${fmtCoeff(Math.abs(twoA))}`;
  if (realStr === "0") {
    return `${sign === -1 ? "-" : ""}${imagPart}i`;
  }
  return `${realStr} ${signStr} ${imagPart}i`;
}

function classifySingleRoot(
  index: 1 | 2,
  real: number,
  imag: number,
  exactDisplay: string,
  mode: EquationMode,
  isDominant: boolean
): RootClassification {
  const isReal = Math.abs(imag) < EPS;
  const magnitude = Math.hypot(real, imag);

  if (mode === "discrete") {
    if (isReal) {
      if (Math.abs(real) < EPS) {
        return {
          index,
          valueDisplay: exactDisplay,
          realPart: 0,
          imagPart: 0,
          magnitude: 0,
          isReal: true,
          isNegativeReal: false,
          alternatesSign: false,
          oscillates: false,
          stability: "vanishes_after_start",
          periodStepsOrTime: null,
          frequencyHzOrRad: null,
          isDominant,
          summary: `r${index} = ${exactDisplay}: zero real root, no alternation, vanishes for n >= 1.`,
        };
      }
      const isNeg = real < 0;
      const absR = Math.abs(real);
      let stability: RootClassification["stability"];
      let magPhrase: string;
      let longTerm: string;
      if (absR < 1 - EPS) {
        stability = "decay_to_zero";
        magPhrase = `|r${index}| = ${formatNum(absR)} < 1`;
        longTerm = isNeg
          ? "alternating decay to 0"
          : "single-term decay to 0 (full-solution monotonicity NOT guaranteed from roots alone)";
      } else if (Math.abs(absR - 1) <= EPS) {
        stability = "marginal_bounded";
        magPhrase = `|r${index}| = 1`;
        longTerm = isNeg
          ? "persistent alternation (period 2, bounded, does not decay or grow)"
          : "constant term (bounded, does not decay or grow)";
      } else {
        stability = "growth_unbounded";
        magPhrase = `|r${index}| = ${formatNum(absR)} > 1`;
        longTerm = isNeg
          ? "alternating growth in magnitude (unbounded, sign flips every step)"
          : "single-term growth (unbounded; full-solution monotonicity depends on C1, C2)";
      }
      return {
        index,
        valueDisplay: exactDisplay,
        realPart: real,
        imagPart: 0,
        magnitude: absR,
        isReal: true,
        isNegativeReal: isNeg,
        alternatesSign: isNeg,
        oscillates: false,
        stability,
        periodStepsOrTime: isNeg && Math.abs(absR - 1) <= EPS ? 2 : null,
        frequencyHzOrRad: null,
        isDominant,
        summary: `r${index} = ${exactDisplay}: ${
          isNeg
            ? "negative real root — this root's component alternates sign each step (component sign-alternation, not complex oscillation; whether the full sequence V_n alternates or stays monotonic depends on C1, C2)"
            : "positive real root, no sign alternation"
        }; ${magPhrase} => ${longTerm}.`,
      };
    }

    // Complex discrete root
    const theta = Math.atan2(Math.abs(imag), real);
    const period = theta > EPS ? (2 * Math.PI) / theta : null;
    const stability: RootClassification["stability"] =
      magnitude < 1 - EPS
        ? "decay_to_zero"
        : Math.abs(magnitude - 1) <= EPS
        ? "marginal_bounded"
        : "growth_unbounded";
    const stabPhrase =
      stability === "decay_to_zero"
        ? "damped oscillation decaying to 0"
        : stability === "marginal_bounded"
        ? "sustained bounded oscillation"
        : "growing unbounded oscillation";
    return {
      index,
      valueDisplay: exactDisplay,
      realPart: real,
      imagPart: imag,
      magnitude,
      isReal: false,
      isNegativeReal: false,
      alternatesSign: false,
      oscillates: true,
      stability,
      periodStepsOrTime: period,
      frequencyHzOrRad: theta / (2 * Math.PI),
      isDominant,
      summary: `r${index} = ${exactDisplay}: complex root, modulus |r${index}| = ${formatNum(
        magnitude
      )}, angle θ = ${formatNum(theta)} rad (period ≈ ${
        period ? `${formatNum(period)} steps` : "—"
      }) => ${stabPhrase}.`,
    };
  }

  // Continuous ODE mode
  if (isReal) {
    if (Math.abs(real) < EPS) {
      return {
        index,
        valueDisplay: exactDisplay,
        realPart: 0,
        imagPart: 0,
        magnitude: 0,
        isReal: true,
        isNegativeReal: false,
        alternatesSign: false,
        oscillates: false,
        stability: "marginal_bounded",
        periodStepsOrTime: null,
        frequencyHzOrRad: null,
        isDominant,
        summary: `r${index} = ${exactDisplay}: zero real root, NO oscillation, constant term (bounded).`,
      };
    }
    const isNeg = real < 0;
    return {
      index,
      valueDisplay: exactDisplay,
      realPart: real,
      imagPart: 0,
      magnitude: Math.abs(real),
      isReal: true,
      isNegativeReal: isNeg,
      alternatesSign: false,
      oscillates: false,
      stability: isNeg ? "decay_to_zero" : "growth_unbounded",
      periodStepsOrTime: null,
      frequencyHzOrRad: null,
      isDominant,
      summary: `r${index} = ${exactDisplay}: ${
        isNeg
          ? "negative real ODE root, NO oscillation and NO sign alternation; single term e^(rt) decays to 0 (combined solution monotonicity depends on C1, C2)"
          : "positive real ODE root, NO oscillation; single term e^(rt) grows (unbounded; combined solution monotonicity depends on C1, C2)"
      }.`,
    };
  }

  // Complex continuous root: alpha +/- i*beta
  const beta = Math.abs(imag);
  const period = beta > EPS ? (2 * Math.PI) / beta : null;
  const freq = beta / (2 * Math.PI);
  const stability: RootClassification["stability"] =
    real < -EPS
      ? "decay_to_zero"
      : Math.abs(real) <= EPS
      ? "marginal_bounded"
      : "growth_unbounded";
  const stabPhrase =
    stability === "decay_to_zero"
      ? "damped oscillation decaying to 0 (α < 0)"
      : stability === "marginal_bounded"
      ? "sustained oscillation, constant amplitude (α = 0)"
      : "growing unbounded oscillation (α > 0)";
  return {
    index,
    valueDisplay: exactDisplay,
    realPart: real,
    imagPart: imag,
    magnitude,
    isReal: false,
    isNegativeReal: false,
    alternatesSign: false,
    oscillates: true,
    stability,
    periodStepsOrTime: period,
    frequencyHzOrRad: freq,
    isDominant,
    summary: `r${index} = ${exactDisplay}: complex conjugate root (α = ${formatNum(
      real
    )}, β = ${formatNum(beta)}), true oscillation with frequency ${formatNum(
      freq
    )} and period ${period ? formatNum(period) : "—"} => ${stabPhrase}.`,
  };
}

/**
 * Solves a*r^2 + b*r + c = 0 with full discriminant steps, exact sqrt(D),
 * Vieta sum/product cross-checks, and discrete vs continuous root classification.
 */
export function solveQuadraticCharacteristic(
  a: number,
  b: number,
  c: number,
  options?: { mode?: EquationMode }
): QuadraticCharacteristicResult {
  if (!Number.isFinite(a) || Math.abs(a) < EPS) {
    throw new Error("Quadratic characteristic equation requires a != 0.");
  }
  const mode: EquationMode = options?.mode ?? "discrete";
  const bSq = b * b;
  const fourAC = 4 * a * c;
  const negFourAC = -fourAC;
  const D = bSq - fourAC;
  const signPart = negFourAC >= 0 ? `+ ${formatNum(negFourAC)}` : `- ${formatNum(Math.abs(negFourAC))}`;
  const discriminantSteps = `a=${formatNum(a)}, b=${formatNum(b)}, c=${formatNum(
    c
  )} | D = b² - 4ac = (${formatNum(b)})² - 4(${formatNum(a)})(${formatNum(c)}) = ${formatNum(
    bSq
  )} ${signPart} = ${formatNum(D)}`;

  const signTrapNote =
    a * c < 0
      ? "Sign-trap check: since a·c < 0, -4ac is positive and ADDS to b² (and b² is never negative)."
      : null;

  const sqrtDiscriminant = simplifySqrtAbs(D);
  const twoA = 2 * a;

  let kind: DiscriminantKind;
  let roots: QuadraticCharacteristicResult["roots"];
  let generalSolutionForm: string;

  if (Math.abs(D) < EPS) {
    kind = "repeated_real";
    const r = formatRealRootExact(-b, 1, { coeff: 0, radicand: 0, display: "0" }, twoA);
    roots = [
      { real: r.value, imag: 0, exactDisplay: r.display, fraction: r.fraction },
      { real: r.value, imag: 0, exactDisplay: r.display, fraction: r.fraction },
    ];
    generalSolutionForm =
      mode === "discrete"
        ? `V_n = (C1 + C2·n)(${r.display})^n`
        : `y(t) = (C1 + C2·t)e^(${r.display}t)`;
  } else if (D > 0) {
    kind = "two_distinct_real";
    const r1 = formatRealRootExact(-b, 1, sqrtDiscriminant, twoA);
    const r2 = formatRealRootExact(-b, -1, sqrtDiscriminant, twoA);
    roots = [
      { real: r1.value, imag: 0, exactDisplay: r1.display, fraction: r1.fraction },
      { real: r2.value, imag: 0, exactDisplay: r2.display, fraction: r2.fraction },
    ];
    generalSolutionForm =
      mode === "discrete"
        ? `V_n = C1(${r1.display})^n + C2(${r2.display})^n`
        : `y(t) = C1 e^(${r1.display}t) + C2 e^(${r2.display}t)`;
  } else {
    kind = "complex_conjugate";
    const realPart = -b / twoA;
    const imagAbs = Math.sqrt(Math.abs(D)) / Math.abs(twoA);
    const d1 = formatComplexPairExact(-b, sqrtDiscriminant, twoA, 1);
    const d2 = formatComplexPairExact(-b, sqrtDiscriminant, twoA, -1);
    roots = [
      { real: realPart, imag: imagAbs, exactDisplay: d1, fraction: null },
      { real: realPart, imag: -imagAbs, exactDisplay: d2, fraction: null },
    ];
    generalSolutionForm =
      mode === "discrete"
        ? `V_n = (${formatNum(Math.hypot(realPart, imagAbs))})^n (C1 cos(nθ) + C2 sin(nθ))`
        : `y(t) = e^(${formatNum(realPart)}t) (C1 cos(${formatNum(imagAbs)}t) + C2 sin(${formatNum(imagAbs)}t))`;
  }

  const vietaSumExpected = -b / a;
  const vietaSumActual = roots[0].real + roots[1].real;
  const vietaProductExpected = c / a;
  const vietaProductActual =
    roots[0].real * roots[1].real - roots[0].imag * roots[1].imag;
  const vietaCheckPassed =
    Math.abs(vietaSumExpected - vietaSumActual) < 1e-7 &&
    Math.abs(vietaProductExpected - vietaProductActual) < 1e-7;

  const m1 = mode === "discrete" ? Math.hypot(roots[0].real, roots[0].imag) : roots[0].real;
  const m2 = mode === "discrete" ? Math.hypot(roots[1].real, roots[1].imag) : roots[1].real;
  const dom1 = m1 >= m2 - EPS;
  const dom2 = m2 >= m1 - EPS;

  const classifications: RootClassification[] = [
    classifySingleRoot(1, roots[0].real, roots[0].imag, roots[0].exactDisplay, mode, dom1),
    classifySingleRoot(2, roots[1].real, roots[1].imag, roots[1].exactDisplay, mode, dom2),
  ];

  const hasNeg = classifications.some((cl) => cl.isNegativeReal);
  const negIsDominant = classifications.some((cl) => cl.isNegativeReal && cl.isDominant);
  const hasMaskedAlternation = mode === "discrete" && hasNeg && !negIsDominant;

  let dominantSummary: string;
  if (mode === "discrete") {
    if (Math.abs(m1 - m2) <= EPS) {
      dominantSummary = `Both roots share equal magnitude |r| = ${formatNum(m1)}, so neither strictly dominates.`;
    } else {
      const dom = dom1 ? classifications[0] : classifications[1];
      dominantSummary = `Dominant root is r${dom.index} = ${dom.valueDisplay} (|r| = ${formatNum(
        dom.magnitude
      )}), which controls long-term behavior.${
        hasMaskedAlternation
          ? " Note: the negative real root component is NOT dominant, so its component alternation may be masked and the full sequence can still be strictly monotonic depending on C1, C2."
          : ""
      }`;
    }
  } else {
    const dom = dom1 ? classifications[0] : classifications[1];
    dominantSummary = `Dominant ODE root is r${dom.index} = ${dom.valueDisplay} (Re(r) = ${formatNum(
      dom.realPart
    )}), which governs long-term behavior.`;
  }

  return {
    mode,
    a,
    b,
    c,
    discriminant: D,
    discriminantSteps,
    signTrapNote,
    sqrtDiscriminant,
    kind,
    roots,
    vietaSumExpected,
    vietaSumActual,
    vietaProductExpected,
    vietaProductActual,
    vietaCheckPassed,
    classifications,
    dominantSummary,
    hasMaskedAlternation,
    monotonicStatus: "not guaranteed from roots alone",
    monotonicNote:
      "Monotonicity is NOT guaranteed from characteristic roots alone in either direction: |r|<1 (decay to 0) does not guarantee monotonic decrease, and a negative real root r2<0 does NOT automatically make the sequence non-monotonic or oscillating (only the r2 component alternates; a dominant C1·r1^n can make V_n strictly decreasing for all n). Decide case by case from C1, C2 and V_{n+1} - V_n.",
    generalSolutionForm,
  };
}

function solve2x2System(
  a11: number,
  a12: number,
  b1: number,
  a21: number,
  a22: number,
  b2: number
): {
  c1: number;
  c2: number;
  c1Exact: ExactFraction | null;
  c2Exact: ExactFraction | null;
} | null {
  const det = a11 * a22 - a12 * a21;
  if (Math.abs(det) < 1e-12) return null;
  const num1 = b1 * a22 - b2 * a12;
  const num2 = a11 * b2 - a21 * b1;
  const c1 = num1 / det;
  const c2 = num2 / det;
  const c1Exact = makeExactFraction(num1, det);
  const c2Exact = makeExactFraction(num2, det);
  return { c1, c2, c1Exact, c2Exact };
}

/**
 * Solves for exact C1, C2 in a 2nd-order linear homogeneous discrete recurrence
 * using ALL supplied initial conditions (including V1 / shifted indices like n=1,2).
 */
export function solveDiscreteInitialConditions(
  quad: QuadraticCharacteristicResult,
  conditions: Array<{ n: number; value: number }>
): C1C2SolutionResult {
  const unique = new Map<number, number>();
  for (const cond of conditions) {
    if (Number.isFinite(cond.n) && Number.isFinite(cond.value)) {
      unique.set(Math.round(cond.n), cond.value);
    }
  }
  const sorted = Array.from(unique.entries())
    .sort((x, y) => x[0] - y[0])
    .map(([n, value]) => ({ n, value }));

  if (sorted.length < 2) {
    const have = sorted.map((s) => `V_${s.n}=${s.value}`).join(", ") || "none";
    const missingHint =
      sorted.length === 1 && sorted[0].n === 0
        ? "Provide V_1 (the second initial condition) to determine both C1 and C2."
        : "Provide two distinct initial values (e.g., V_0 and V_1) to determine both C1 and C2.";
    return {
      status: "underdetermined",
      mode: "discrete",
      c1: null,
      c2: null,
      c1Exact: null,
      c2Exact: null,
      c1Display: null,
      c2Display: null,
      systemEquations: [],
      particularSolution: null,
      verification: [],
      allInitialConditionsVerified: false,
      note: `Underdetermined: only ${sorted.length} initial condition(s) supplied (${have}). C1 and C2 cannot both be determined. ${missingHint} General family: ${quad.generalSolutionForm}`,
    };
  }

  const [ic1, ic2] = sorted;
  const r1 = quad.roots[0].real;
  const r2 = quad.roots[1].real;
  const imag = quad.roots[0].imag;

  let evalBasis: (n: number) => [number, number];
  let formatParticular: (c1Str: string, c2Str: string) => string;

  if (quad.kind === "two_distinct_real") {
    evalBasis = (n) => [Math.pow(r1, n), Math.pow(r2, n)];
    formatParticular = (c1Str, c2Str) =>
      `V_n = (${c1Str})(${quad.roots[0].exactDisplay})^n + (${c2Str})(${quad.roots[1].exactDisplay})^n`;
  } else if (quad.kind === "repeated_real") {
    evalBasis = (n) => [Math.pow(r1, n), n * Math.pow(r1, n)];
    formatParticular = (c1Str, c2Str) =>
      `V_n = (${c1Str} + (${c2Str})n)(${quad.roots[0].exactDisplay})^n`;
  } else {
    const rho = Math.hypot(r1, imag);
    const theta = Math.atan2(Math.abs(imag), r1);
    evalBasis = (n) => [Math.pow(rho, n) * Math.cos(n * theta), Math.pow(rho, n) * Math.sin(n * theta)];
    formatParticular = (c1Str, c2Str) =>
      `V_n = (${formatNum(rho)})^n ((${c1Str})cos(n·${formatNum(theta)}) + (${c2Str})sin(n·${formatNum(theta)}))`;
  }

  const [a11, a12] = evalBasis(ic1.n);
  const [a21, a22] = evalBasis(ic2.n);
  const systemEquations = [
    `n=${ic1.n}: (${formatNum(a11)})C1 + (${formatNum(a12)})C2 = ${formatNum(ic1.value)}`,
    `n=${ic2.n}: (${formatNum(a21)})C1 + (${formatNum(a22)})C2 = ${formatNum(ic2.value)}`,
  ];

  const solved = solve2x2System(a11, a12, ic1.value, a21, a22, ic2.value);
  if (!solved) {
    return {
      status: "singular",
      mode: "discrete",
      c1: null,
      c2: null,
      c1Exact: null,
      c2Exact: null,
      c1Display: null,
      c2Display: null,
      systemEquations,
      particularSolution: null,
      verification: [],
      allInitialConditionsVerified: false,
      note: "The 2×2 system for C1, C2 is singular (degenerate bases at the chosen indices).",
    };
  }

  const c1Display = solved.c1Exact ? formatExactFraction(solved.c1Exact) : formatNum(solved.c1);
  const c2Display = solved.c2Exact ? formatExactFraction(solved.c2Exact) : formatNum(solved.c2);

  const verification: InitialConditionVerification[] = [ic1, ic2].map((ic) => {
    const [b1, b2] = evalBasis(ic.n);
    const actual = solved.c1 * b1 + solved.c2 * b2;
    return {
      label: `V_${ic.n}`,
      expected: ic.value,
      actual,
      passed: Math.abs(actual - ic.value) < 1e-7,
    };
  });

  const nextN = Math.max(ic1.n, ic2.n) + 1;
  const [nb1, nb2] = evalBasis(nextN);
  const nextVal = solved.c1 * nb1 + solved.c2 * nb2;

  const nextN2 = nextN + 1;
  const [nb2_1, nb2_2] = evalBasis(nextN2);
  const nextVal2 = solved.c1 * nb2_1 + solved.c2 * nb2_2;

  let nextTwoRecurrenceVerified: boolean | undefined;
  const ordered = [ic1, ic2].sort((x, y) => x.n - y.n);
  if (ordered[1].n - ordered[0].n === 1 && Math.abs(quad.a) > EPS) {
    const directNext1 = (-quad.b * ordered[1].value - quad.c * ordered[0].value) / quad.a;
    const directNext2 = (-quad.b * directNext1 - quad.c * ordered[1].value) / quad.a;
    const tol1 = Math.max(1e-6, 1e-6 * Math.abs(directNext1));
    const tol2 = Math.max(1e-6, 1e-6 * Math.abs(directNext2));
    nextTwoRecurrenceVerified =
      Math.abs(nextVal - directNext1) <= tol1 && Math.abs(nextVal2 - directNext2) <= tol2;
  }

  const monotonicity =
    quad.kind === "two_distinct_real"
      ? evaluateDiscreteMonotonicity(quad, { c1: solved.c1, c2: solved.c2 })
      : undefined;

  return {
    status: "solved",
    mode: "discrete",
    c1: solved.c1,
    c2: solved.c2,
    c1Exact: solved.c1Exact,
    c2Exact: solved.c2Exact,
    c1Display,
    c2Display,
    systemEquations,
    particularSolution: formatParticular(c1Display, c2Display),
    verification,
    allInitialConditionsVerified: verification.every((v) => v.passed),
    previewTerms: [
      ...verification.map((v, i) => ({ index: i === 0 ? ic1.n : ic2.n, value: v.actual })),
      { index: nextN, value: nextVal },
      { index: nextN2, value: nextVal2 },
    ],
    ...(nextTwoRecurrenceVerified !== undefined ? { nextTwoRecurrenceVerified } : {}),
    ...(monotonicity ? { monotonicity } : {}),
    note:
      solved.c1Exact && solved.c2Exact
        ? "Exact rational C1, C2 solved from both initial conditions and checked by back-substitution and the next two direct recurrence terms."
        : "C1, C2 solved from both initial conditions (floating-point display rounded for readability) and checked by back-substitution and the next two direct recurrence terms.",
  };
}

/**
 * Solves for exact C1, C2 in a 2nd-order linear homogeneous continuous ODE
 * using y(t0) and y'(t0) (works for t0=0 or shifted t0 != 0).
 */
export function solveContinuousInitialConditions(
  quad: QuadraticCharacteristicResult,
  ic: { t0?: number; y0?: number; dy0?: number }
): C1C2SolutionResult {
  const t0 = typeof ic.t0 === "number" && Number.isFinite(ic.t0) ? ic.t0 : 0;
  const hasY = typeof ic.y0 === "number" && Number.isFinite(ic.y0);
  const hasDy = typeof ic.dy0 === "number" && Number.isFinite(ic.dy0);

  if (!hasY || !hasDy) {
    return {
      status: "underdetermined",
      mode: "continuous",
      c1: null,
      c2: null,
      c1Exact: null,
      c2Exact: null,
      c1Display: null,
      c2Display: null,
      systemEquations: [],
      particularSolution: null,
      verification: [],
      allInitialConditionsVerified: false,
      note: `Underdetermined: need both y(${formatNum(t0)}) and y'(${formatNum(
        t0
      )}) to determine C1 and C2. General family: ${quad.generalSolutionForm}`,
    };
  }

  const y0 = ic.y0 as number;
  const dy0 = ic.dy0 as number;
  const r1 = quad.roots[0].real;
  const r2 = quad.roots[1].real;
  const beta = Math.abs(quad.roots[0].imag);

  let evalY: (t: number) => [number, number];
  let evalDy: (t: number) => [number, number];
  let formatParticular: (c1Str: string, c2Str: string) => string;

  if (quad.kind === "two_distinct_real") {
    evalY = (t) => [Math.exp(r1 * t), Math.exp(r2 * t)];
    evalDy = (t) => [r1 * Math.exp(r1 * t), r2 * Math.exp(r2 * t)];
    formatParticular = (c1Str, c2Str) =>
      `y(t) = (${c1Str})e^(${quad.roots[0].exactDisplay}t) + (${c2Str})e^(${quad.roots[1].exactDisplay}t)`;
  } else if (quad.kind === "repeated_real") {
    evalY = (t) => [Math.exp(r1 * t), t * Math.exp(r1 * t)];
    evalDy = (t) => [r1 * Math.exp(r1 * t), (1 + r1 * t) * Math.exp(r1 * t)];
    formatParticular = (c1Str, c2Str) =>
      `y(t) = (${c1Str} + (${c2Str})t)e^(${quad.roots[0].exactDisplay}t)`;
  } else {
    evalY = (t) => [Math.exp(r1 * t) * Math.cos(beta * t), Math.exp(r1 * t) * Math.sin(beta * t)];
    evalDy = (t) => [
      Math.exp(r1 * t) * (r1 * Math.cos(beta * t) - beta * Math.sin(beta * t)),
      Math.exp(r1 * t) * (r1 * Math.sin(beta * t) + beta * Math.cos(beta * t)),
    ];
    formatParticular = (c1Str, c2Str) =>
      `y(t) = e^(${formatNum(r1)}t) ((${c1Str})cos(${formatNum(beta)}t) + (${c2Str})sin(${formatNum(beta)}t))`;
  }

  const [a11, a12] = evalY(t0);
  const [a21, a22] = evalDy(t0);
  const systemEquations = [
    `y(${formatNum(t0)}): (${formatNum(a11)})C1 + (${formatNum(a12)})C2 = ${formatNum(y0)}`,
    `y'(${formatNum(t0)}): (${formatNum(a21)})C1 + (${formatNum(a22)})C2 = ${formatNum(dy0)}`,
  ];

  const solved = solve2x2System(a11, a12, y0, a21, a22, dy0);
  if (!solved) {
    return {
      status: "singular",
      mode: "continuous",
      c1: null,
      c2: null,
      c1Exact: null,
      c2Exact: null,
      c1Display: null,
      c2Display: null,
      systemEquations,
      particularSolution: null,
      verification: [],
      allInitialConditionsVerified: false,
      note: "The 2×2 system for C1, C2 is singular.",
    };
  }

  const c1Display = solved.c1Exact ? formatExactFraction(solved.c1Exact) : formatNum(solved.c1);
  const c2Display = solved.c2Exact ? formatExactFraction(solved.c2Exact) : formatNum(solved.c2);

  const actualY = solved.c1 * a11 + solved.c2 * a12;
  const actualDy = solved.c1 * a21 + solved.c2 * a22;
  const verification: InitialConditionVerification[] = [
    { label: `y(${formatNum(t0)})`, expected: y0, actual: actualY, passed: Math.abs(actualY - y0) < 1e-7 },
    { label: `y'(${formatNum(t0)})`, expected: dy0, actual: actualDy, passed: Math.abs(actualDy - dy0) < 1e-7 },
  ];

  return {
    status: "solved",
    mode: "continuous",
    c1: solved.c1,
    c2: solved.c2,
    c1Exact: solved.c1Exact,
    c2Exact: solved.c2Exact,
    c1Display,
    c2Display,
    systemEquations,
    particularSolution: formatParticular(c1Display, c2Display),
    verification,
    allInitialConditionsVerified: verification.every((v) => v.passed),
    note:
      solved.c1Exact && solved.c2Exact
        ? "Exact rational C1, C2 solved from y(t0) and y'(t0) and checked by back-substitution."
        : "C1, C2 solved from y(t0) and y'(t0) and checked by back-substitution.",
  };
}

/**
 * Evaluates monotonicity of a discrete 2nd-order solution V_n = C1*r1^n + C2*r2^n (+ optional offset).
 * Without C1, C2 it always returns "not guaranteed from roots alone" — stability (|r|<1)
 * does NOT prove monotonic decrease.
 */
export function evaluateDiscreteMonotonicity(
  quad: QuadraticCharacteristicResult,
  coeffs?: { c1: number; c2: number; offset?: number; checkSteps?: number }
): MonotonicityAnalysis {
  const differenceFormula = "V_{n+1} - V_n = C1·r1^n(r1 - 1) + C2·r2^n(r2 - 1)";

  // Identify positive-decaying + smaller negative root case (0 < rPos < 1, -1 < rNeg < 0, |rNeg| < rPos)
  let rPos: number | null = null;
  let rNeg: number | null = null;
  let posIsFirst = true;
  if (quad.kind === "two_distinct_real") {
    const a = quad.roots[0].real;
    const b = quad.roots[1].real;
    if (a > 0 && a < 1 && b < 0 && b > -1 && Math.abs(b) < a) {
      rPos = a;
      rNeg = b;
      posIsFirst = true;
    } else if (b > 0 && b < 1 && a < 0 && a > -1 && Math.abs(a) < b) {
      rPos = b;
      rNeg = a;
      posIsFirst = false;
    }
  }

  if (!coeffs) {
    const conditionsSummary =
      rPos !== null && rNeg !== null
        ? `Monotonic decrease is conditional: require C1 > 0 and small |C2| so the alternating r2 term never reverses V_{n+1} - V_n (sufficient bounds: if C2 > 0, C2 < C1·${formatNum(
            (rPos * (1 - rPos)) / (Math.abs(rNeg) * (1 - rNeg))
          )}; if C2 < 0, |C2| < C1·${formatNum((1 - rPos) / (1 - rNeg))}). Note: decay to 0 (|r|<1) is NOT monotonic decrease.`
        : "Monotonicity cannot be determined from characteristic roots alone. Supply C1, C2 (all initial conditions) and any particular/baseline offset to evaluate V_{n+1} - V_n.";
    return {
      monotonic: "not guaranteed from roots alone",
      provenForAllN: false,
      differenceFormula,
      conditionsSummary,
      maxPositiveC2ForDecrease: null,
      maxAbsNegativeC2ForDecrease: null,
      reversalIndex: null,
      explanation: conditionsSummary,
    };
  }

  const c1 = coeffs.c1;
  const c2 = coeffs.c2;
  const offset = coeffs.offset ?? 0;
  const steps = Math.max(4, Math.min(200, Math.round(coeffs.checkSteps ?? 20)));

  const evalV = (n: number): number => {
    if (quad.kind === "two_distinct_real") {
      return c1 * Math.pow(quad.roots[0].real, n) + c2 * Math.pow(quad.roots[1].real, n) + offset;
    }
    if (quad.kind === "repeated_real") {
      const r = quad.roots[0].real;
      return (c1 + c2 * n) * Math.pow(r, n) + offset;
    }
    const rho = Math.hypot(quad.roots[0].real, quad.roots[0].imag);
    const theta = Math.atan2(Math.abs(quad.roots[0].imag), quad.roots[0].real);
    return Math.pow(rho, n) * (c1 * Math.cos(n * theta) + c2 * Math.sin(n * theta)) + offset;
  };

  const sampleTerms: Array<{ n: number; value: number }> = [];
  const sampleDifferences: Array<{ n: number; diff: number }> = [];
  for (let n = 0; n <= steps; n++) {
    sampleTerms.push({ n, value: evalV(n) });
  }
  for (let n = 0; n < steps; n++) {
    sampleDifferences.push({ n, diff: sampleTerms[n + 1].value - sampleTerms[n].value });
  }

  let hasPos = false;
  let hasNeg = false;
  let reversalIndex: number | null = null;
  for (const d of sampleDifferences) {
    if (d.diff > 1e-12) hasPos = true;
    if (d.diff < -1e-12) hasNeg = true;
    if (hasPos && hasNeg && reversalIndex === null) {
      reversalIndex = d.n;
    }
  }

  if (Math.abs(c1) < EPS && Math.abs(c2) < EPS) {
    return {
      monotonic: "constant",
      provenForAllN: true,
      differenceFormula,
      conditionsSummary: "C1 = 0 and C2 = 0 => V_n is constant for all n >= 0.",
      reversalIndex: null,
      sampleTerms: sampleTerms.slice(0, 6),
      sampleDifferences: sampleDifferences.slice(0, 5),
      explanation: `Constant sequence V_n = ${formatNum(offset)} (difference is 0 for all n >= 0).`,
    };
  }

  if (hasPos && hasNeg) {
    const prevD = sampleDifferences.find((d) =>
      reversalIndex !== null ? d.n < reversalIndex && Math.abs(d.diff) > 1e-12 : false
    );
    return {
      monotonic: "non_monotonic",
      provenForAllN: true,
      differenceFormula,
      conditionsSummary:
        "Disproved by explicit sign reversal in V_{n+1} - V_n; stability (|r|<1) does not imply monotonicity.",
      reversalIndex,
      sampleTerms: sampleTerms.slice(0, Math.max(4, (reversalIndex ?? 2) + 2)),
      sampleDifferences: sampleDifferences.slice(0, Math.max(3, (reversalIndex ?? 2) + 1)),
      explanation: `Non-monotonic: difference flips sign at n=${reversalIndex} (earlier diff ${
        prevD ? formatNum(prevD.diff) : "?"
      } vs diff at n=${reversalIndex}: ${formatNum(
        sampleDifferences[reversalIndex ?? 0].diff
      )}).`,
    };
  }

  // Analytic all-n check for the key (0 < rPos < 1, -1 < rNeg < 0, |rNeg| < rPos) case
  if (rPos !== null && rNeg !== null) {
    const cPos = posIsFirst ? c1 : c2;
    const cNeg = posIsFirst ? c2 : c1;
    const maxPosC2 =
      cPos > 0 ? (cPos * rPos * (1 - rPos)) / (Math.abs(rNeg) * (1 - rNeg)) : null;
    const maxAbsNegC2 = cPos > 0 ? (cPos * (1 - rPos)) / (1 - rNeg) : null;

    if (Math.abs(cPos) < EPS && Math.abs(cNeg) > EPS) {
      return {
        monotonic: "non_monotonic",
        provenForAllN: true,
        differenceFormula,
        conditionsSummary: "With C_pos = 0 and C_neg != 0, the negative real root alternates sign every step.",
        maxPositiveC2ForDecrease: 0,
        maxAbsNegativeC2ForDecrease: 0,
        reversalIndex: 1,
        sampleTerms: sampleTerms.slice(0, 5),
        sampleDifferences: sampleDifferences.slice(0, 4),
        explanation: `Non-monotonic: pure negative root term (${formatNum(cNeg)})(${formatNum(
          rNeg
        )})^n alternates sign every step.`,
      };
    }

    if (Math.abs(cNeg) < EPS) {
      const dec = cPos > 0;
      return {
        monotonic: dec ? "monotonic_decreasing" : "monotonic_increasing",
        provenForAllN: true,
        differenceFormula,
        conditionsSummary: `With C_neg = 0 and 0 < ${formatNum(rPos)} < 1, V_{n+1} - V_n has constant sign for all n >= 0.`,
        maxPositiveC2ForDecrease: maxPosC2,
        maxAbsNegativeC2ForDecrease: maxAbsNegC2,
        reversalIndex: null,
        sampleTerms: sampleTerms.slice(0, 6),
        sampleDifferences: sampleDifferences.slice(0, 5),
        explanation: `${
          dec ? "Monotonically decreasing" : "Monotonically increasing"
        } for all n >= 0 because C_neg = 0 and V_{n+1} - V_n = (${formatNum(
          cPos * (rPos - 1)
        )})(${formatNum(rPos)})^n keeps the same sign.`,
      };
    }

    const posBoundOk =
      cPos > 0
        ? cNeg > 0
          ? cNeg < (maxPosC2 as number) - EPS
          : Math.abs(cNeg) < (maxAbsNegC2 as number) - EPS
        : false;

    if (posBoundOk) {
      const negCompNote =
        rNeg < 0
          ? ` Only the small r_neg=${formatNum(rNeg)} component alternates; the full sequence V_n does NOT oscillate or alternate and is strictly decreasing for all n >= 0.`
          : "";
      return {
        monotonic: "monotonic_decreasing",
        provenForAllN: true,
        differenceFormula,
        conditionsSummary: `Proven for all n >= 0: C_pos = ${formatNum(
          cPos
        )} > 0 dominates the r_neg term (bound: C_neg < ${formatNum(
          maxPosC2 as number
        )} if positive, |C_neg| < ${formatNum(maxAbsNegC2 as number)} if negative).${negCompNote}`,
        maxPositiveC2ForDecrease: maxPosC2,
        maxAbsNegativeC2ForDecrease: maxAbsNegC2,
        reversalIndex: null,
        sampleTerms: sampleTerms.slice(0, 6),
        sampleDifferences: sampleDifferences.slice(0, 5),
        explanation: `Monotonically decreasing for all n >= 0: since |r_neg|/r_pos < 1, the r_neg term is strictly dominated by the positive decay term.${negCompNote}`,
      };
    }

    if (cPos < 0) {
      const absCPos = Math.abs(cPos);
      const incPosBound = (absCPos * rPos * (1 - rPos)) / (Math.abs(rNeg) * (1 - rNeg));
      const incNegBound = (absCPos * (1 - rPos)) / (1 - rNeg);
      const incOk =
        cNeg < 0 ? Math.abs(cNeg) < incPosBound - EPS : cNeg < incNegBound - EPS;
      if (incOk) {
        return {
          monotonic: "monotonic_increasing",
          provenForAllN: true,
          differenceFormula,
          conditionsSummary: `Proven for all n >= 0: C_pos = ${formatNum(
            cPos
          )} < 0 makes V_n increase toward the offset.`,
          reversalIndex: null,
          sampleTerms: sampleTerms.slice(0, 6),
          sampleDifferences: sampleDifferences.slice(0, 5),
          explanation: `Monotonically increasing toward ${formatNum(
            offset
          )} for all n >= 0 (NOT decreasing — sign of C_pos flips direction).`,
        };
      }
    }
  }

  return {
    monotonic: "conditional",
    provenForAllN: false,
    differenceFormula,
    conditionsSummary:
      `No sign reversal seen in n=0..${steps}, but an all-n analytic proof was not established automatically.`,
    reversalIndex: null,
    sampleTerms: sampleTerms.slice(0, 6),
    sampleDifferences: sampleDifferences.slice(0, 5),
    explanation: `Conditional: differences for n=0..${steps - 1} are all ${
      hasPos ? "non-negative" : "non-positive"
    }; verify V_{n+1} - V_n analytically for all n >= 0 before claiming global monotonicity.`,
  };
}

/**
 * Evaluates a baseline/initial-value assumption such as L0 = 0.
 * If not explicitly given/confirmed, labels it as an ASSUMPTION, keeps the variable
 * separate in the formula, and computes sensitivity of C1, C2 and the offset to L0 != 0.
 */
export function analyzeBaselineAssumption(
  input: BaselineAssumptionInput
): BaselineAssumptionAnalysis {
  const variableName = (input.variableName || "L0").trim() || "L0";
  const assumedValue = input.assumedValue ?? 0;
  const offsetPerL0 = input.offsetPerL0 ?? 1;
  const isAssumption = !input.isGiven;

  const label = input.isGiven
    ? `Given: ${variableName} = ${formatNum(assumedValue)}${
        input.givenSource ? ` (${input.givenSource})` : ""
      }`
    : `ASSUMPTION: assuming ${variableName}=${formatNum(
        assumedValue
      )} — not given/confirmed`;

  const offsetTerm =
    Math.abs(offsetPerL0 - 1) < EPS
      ? variableName
      : `${formatNum(offsetPerL0)}·${variableName}`;

  let deltaC1PerL0: number | null = null;
  let deltaC2PerL0: number | null = null;

  if (input.quad && input.conditions && input.conditions.length >= 2) {
    const sorted = [...input.conditions]
      .filter((c) => Number.isFinite(c.n) && Number.isFinite(c.value))
      .sort((x, y) => x.n - y.n);
    if (sorted.length >= 2) {
      const [ic1, ic2] = sorted;
      const evalBasis = (n: number): [number, number] => {
        if (input.quad!.kind === "two_distinct_real") {
          return [Math.pow(input.quad!.roots[0].real, n), Math.pow(input.quad!.roots[1].real, n)];
        }
        if (input.quad!.kind === "repeated_real") {
          const r = input.quad!.roots[0].real;
          return [Math.pow(r, n), n * Math.pow(r, n)];
        }
        const rho = Math.hypot(input.quad!.roots[0].real, input.quad!.roots[0].imag);
        const theta = Math.atan2(
          Math.abs(input.quad!.roots[0].imag),
          input.quad!.roots[0].real
        );
        return [
          Math.pow(rho, n) * Math.cos(n * theta),
          Math.pow(rho, n) * Math.sin(n * theta),
        ];
      };
      const [a11, a12] = evalBasis(ic1.n);
      const [a21, a22] = evalBasis(ic2.n);
      const shift: [number, number] = input.initialShiftPerL0 ?? [-offsetPerL0, -offsetPerL0];
      const delta = solve2x2System(a11, a12, shift[0], a21, a22, shift[1]);
      if (delta) {
        deltaC1PerL0 = delta.c1;
        deltaC2PerL0 = delta.c2;
      }
    }
  }

  const symbolicFormula =
    deltaC1PerL0 !== null && deltaC2PerL0 !== null
      ? `V_n = (C1_0 + (${formatNum(deltaC1PerL0)})·${variableName})·r1^n + (C2_0 + (${formatNum(
          deltaC2PerL0
        )})·${variableName})·r2^n + ${offsetTerm}`
      : `V_n = C1(${variableName})·r1^n + C2(${variableName})·r2^n + ${offsetTerm}`;

  const sensitivitySummary =
    deltaC1PerL0 !== null && deltaC2PerL0 !== null
      ? isAssumption
        ? `If ${variableName} ≠ ${formatNum(assumedValue)}, the offset shifts by ${offsetTerm}, C1 shifts by (${formatNum(
            deltaC1PerL0
          )})·${variableName}, and C2 shifts by (${formatNum(
            deltaC2PerL0
          )})·${variableName}. Do NOT state conclusions requiring ${variableName}=${formatNum(
            assumedValue
          )} as unconditional facts.`
        : `Given ${variableName}=${formatNum(
            assumedValue
          )}; sensitivity if changed: offset ${offsetTerm}, ΔC1 = (${formatNum(
            deltaC1PerL0
          )})·Δ${variableName}, ΔC2 = (${formatNum(deltaC2PerL0)})·Δ${variableName}.`
      : isAssumption
      ? `If ${variableName} ≠ ${formatNum(
          assumedValue
        )}, keep ${variableName} as a separate variable: the particular/offset term (${offsetTerm}) shifts and C1, C2 shift when re-solving the initial-condition system. State conclusions as conditional on ${variableName}=${formatNum(
          assumedValue
        )} or ask for the actual ${variableName}.`
      : `Given ${variableName}=${formatNum(
          assumedValue
        )}; offset shifts linearly as ${offsetTerm} if ${variableName} changes.`;

  return {
    variableName,
    assumedValue,
    isAssumption,
    status: input.isGiven ? "given" : "assumed_not_confirmed",
    unconditionalAllowed: input.isGiven,
    label,
    symbolicFormula,
    offsetPerL0,
    deltaC1PerL0,
    deltaC2PerL0,
    sensitivitySummary,
  };
}

/**
 * Checks an observed sequence (e.g. V0=1000, V1=900, V2=815, ...) for step-by-step monotonicity,
 * consecutive ratios, and (when a closed-form C1, C2 solution is supplied) residuals caused by
 * rounded coefficients/roots rather than forcing exactness.
 */
export function verifyObservedSequenceMonotonicity(
  values: number[],
  model?: { quad: QuadraticCharacteristicResult; c1: number; c2: number; offset?: number }
): ObservedSequenceAnalysis {
  const offset = model?.offset ?? 0;
  const evalModel = (n: number): number | null => {
    if (!model) return null;
    const { quad, c1, c2 } = model;
    if (quad.kind === "two_distinct_real") {
      return c1 * Math.pow(quad.roots[0].real, n) + c2 * Math.pow(quad.roots[1].real, n) + offset;
    }
    if (quad.kind === "repeated_real") {
      return (c1 + c2 * n) * Math.pow(quad.roots[0].real, n) + offset;
    }
    const rho = Math.hypot(quad.roots[0].real, quad.roots[0].imag);
    const theta = Math.atan2(Math.abs(quad.roots[0].imag), quad.roots[0].real);
    return Math.pow(rho, n) * (c1 * Math.cos(n * theta) + c2 * Math.sin(n * theta)) + offset;
  };

  let allDec = values.length >= 2;
  let allInc = values.length >= 2;
  let minRatio: number | null = null;
  let maxRatio: number | null = null;
  let maxAbsResidual: number | null = null;

  const steps: ObservedSequenceStep[] = values.map((value, n) => {
    const prev = n > 0 ? values[n - 1] : null;
    const diffFromPrev = prev !== null ? value - prev : null;
    const ratioToPrev =
      prev !== null && Math.abs(prev) > EPS ? value / prev : null;

    if (diffFromPrev !== null) {
      if (!(diffFromPrev < -1e-12)) allDec = false;
      if (!(diffFromPrev > 1e-12)) allInc = false;
    }
    if (ratioToPrev !== null) {
      minRatio = minRatio === null ? ratioToPrev : Math.min(minRatio, ratioToPrev);
      maxRatio = maxRatio === null ? ratioToPrev : Math.max(maxRatio, ratioToPrev);
    }

    const modelValue = evalModel(n);
    const residual = modelValue !== null ? value - modelValue : null;
    if (residual !== null) {
      const absRes = Math.abs(residual);
      maxAbsResidual = maxAbsResidual === null ? absRes : Math.max(maxAbsResidual, absRes);
    }
    return { n, value, diffFromPrev, ratioToPrev, modelValue, residual };
  });

  const monotonic: ObservedSequenceAnalysis["monotonic"] = allDec
    ? "monotonic_decreasing"
    : allInc
    ? "monotonic_increasing"
    : "non_monotonic";

  const residualNote =
    maxAbsResidual === null
      ? "No closed-form reference supplied; checked observed consecutive differences and ratios only."
      : maxAbsResidual <= 1e-6
      ? "Observed values match the closed-form recurrence within 1e-6."
      : `Non-zero residuals detected (max |observed - model| = ${formatNum(
          maxAbsResidual
        )}): report rounded coefficients/values explicitly rather than forcing exact equality.`;

  return {
    strictlyDecreasing: allDec,
    strictlyIncreasing: allInc,
    monotonic,
    minObservedRatio: minRatio,
    maxObservedRatio: maxRatio,
    maxAbsResidual,
    residualNote,
    steps,
  };
}

/**
 * Verifies an induction proof for decreasing monotonicity of V_{k+1} = p*V_k + q*V_{k-1} (q > 0, p < 1).
 *
 * - If no ratioBoundM is supplied, flags the classic flawed induction gap: V(k) < V(k-1) alone only
 *   gives V(k)/V(k-1) < 1 and does NOT prove q*V(k-1) < (1-p)*V(k) (which needs V(k)/V(k-1) > q/(1-p)).
 *   Demonstrates the explicit counterexample V(k-1)=1000, V(k)=1.
 * - If ratioBoundM IS supplied, verifies:
 *     (1) m > q/(1-p) so the step inequality holds,
 *     (2) base cases 0 < m*V0 <= V1 < V0 (and V2 < V1 if provided),
 *     (3) V_{k+1} < V_k follows from the strengthened hypothesis, and
 *     (4) V_{k+1} >= m*V_k is PRESERVED (for p>0, q>=0, V_{k-1}>V_k>0 => V_{k+1} > (p+q)V_k >= m V_k).
 */
export function verifyMonotonicInductionStep(
  input: InductionProofInput
): InductionProofResult {
  const { p, q, v0, v1, v2, ratioBoundM } = input;
  const oneMinusP = 1 - p;

  if (!(oneMinusP > EPS) || q < 0 || p < 0) {
    return {
      status: "incomplete_induction",
      requiredRatioThreshold: NaN,
      thresholdInequality: "Requires p >= 0, q >= 0, and p < 1 for the standard ratio-preserving induction.",
      counterexample: null,
      baseCasesChecked: [],
      monotonicityStepProved: false,
      ratioPreservationProved: false,
      fallbackRecommendation:
        "Use the closed-form C1, C2 difference proof V_{n+1} - V_n instead of naive two-step induction.",
      summary:
        "Incomplete induction: coefficients do not support this positive two-step ratio induction; prove monotonicity from closed-form C1, C2.",
    };
  }

  const threshold = q / oneMinusP;
  const thresholdInequality = `${formatNum(q)}·V(k-1) < ${formatNum(
    oneMinusP
  )}·V(k)  <=>  V(k)/V(k-1) > ${formatNum(threshold)} (i.e. V(k-1)/V(k) < ${formatNum(
    oneMinusP / q
  )})`;

  // Always check classic counterexample V(k-1)=1000, V(k)=1 (or adjusted if threshold >= 1)
  const cePrev = 1000;
  const ceCurr = 1;
  const ceLhs = q * cePrev;
  const ceRhs = oneMinusP * ceCurr;
  const counterexample =
    ceCurr < cePrev && !(ceLhs < ceRhs)
      ? {
          prev: cePrev,
          curr: ceCurr,
          lhs: ceLhs,
          rhs: ceRhs,
          explanation: `Counterexample: V(k-1)=${cePrev}, V(k)=${ceCurr} satisfies V(k) < V(k-1), yet ${formatNum(
            q
          )}·${cePrev} = ${formatNum(ceLhs)} is NOT < ${formatNum(oneMinusP)}·${ceCurr} = ${formatNum(
            ceRhs
          )}.`,
        }
      : null;

  if (typeof ratioBoundM !== "number" || !Number.isFinite(ratioBoundM)) {
    return {
      status: "incomplete_induction",
      requiredRatioThreshold: threshold,
      thresholdInequality,
      counterexample,
      baseCasesChecked: [],
      monotonicityStepProved: false,
      ratioPreservationProved: false,
      fallbackRecommendation:
        `Strengthen the induction hypothesis to 0 < m·V(k-1) <= V(k) < V(k-1) with ${formatNum(
          threshold
        )} < m <= ${formatNum(p + q)} (e.g. m=${formatNum(
          Math.min(p, Math.max(threshold + 0.05, 0.85))
        )}), or prove via closed-form C1, C2 differences.`,
      summary: `INCOMPLETE INDUCTION GAP: assuming V(k) < V(k-1) alone only gives V(k)/V(k-1) < 1 (no positive lower bound) and does NOT prove ${thresholdInequality}. ${
        counterexample ? counterexample.explanation : ""
      }`,
    };
  }

  const m = ratioBoundM;
  const baseCasesChecked: InductionProofResult["baseCasesChecked"] = [
    {
      label: "positivity_V0_V1",
      passed: v0 > 0 && v1 > 0,
      detail: `V0=${formatNum(v0)} > 0 and V1=${formatNum(v1)} > 0`,
    },
    {
      label: "ratio_bound_V1_vs_V0",
      passed: v1 >= m * v0 - 1e-12 && v1 < v0,
      detail: `Check ${formatNum(m)}·V0 = ${formatNum(m * v0)} <= V1 = ${formatNum(
        v1
      )} < V0 = ${formatNum(v0)} (ratio V1/V0 = ${formatNum(v1 / v0)})`,
    },
  ];
  if (typeof v2 === "number" && Number.isFinite(v2)) {
    baseCasesChecked.push({
      label: "ratio_bound_V2_vs_V1",
      passed: v2 >= m * v1 - 1e-12 && v2 < v1 && v2 > 0,
      detail: `Check ${formatNum(m)}·V1 = ${formatNum(m * v1)} <= V2 = ${formatNum(
        v2
      )} < V1 = ${formatNum(v1)} (ratio V2/V1 = ${formatNum(v2 / v1)})`,
    });
  }

  const allBasesOk = baseCasesChecked.every((b) => b.passed);
  const mAboveThreshold = m > threshold + EPS;
  // Since V_{k-1} > V_k > 0 and q >= 0, V_{k+1} = p V_k + q V_{k-1} > (p + q) V_k (and > p V_k).
  const preservedByRecurrence = m <= p + q + 1e-12;

  const monotonicityStepProved = allBasesOk && mAboveThreshold;
  const ratioPreservationProved = allBasesOk && preservedByRecurrence;
  const valid = monotonicityStepProved && ratioPreservationProved;

  return {
    status: valid ? "valid_strengthened_induction" : "incomplete_induction",
    requiredRatioThreshold: threshold,
    thresholdInequality,
    counterexample,
    baseCasesChecked,
    monotonicityStepProved,
    ratioPreservationProved,
    fallbackRecommendation: valid
      ? "Strengthened induction proof is complete and preserves both V(k+1) < V(k) and the ratio lower bound."
      : "Cannot prove ratio bound is preserved for the chosen m (or base case failed); either choose m in (q/(1-p), p+q] matching base cases or use the closed-form C1, C2 difference proof.",
    summary: valid
      ? `Valid strengthened induction with 0 < ${formatNum(m)}·V(k-1) <= V(k) < V(k-1): (1) m=${formatNum(
          m
        )} > ${formatNum(threshold)} proves V(k+1) - V(k) <= (${formatNum(
          p - 1 + q / m
        )})·V(k) < 0; (2) since V(k-1) > V(k) > 0 and q >= 0, V(k+1) = ${formatNum(
          p
        )}·V(k) + ${formatNum(q)}·V(k-1) > ${formatNum(p + q)}·V(k) >= ${formatNum(
          m
        )}·V(k), preserving the ratio bound for k+1.`
      : `Incomplete induction: ${
          !allBasesOk
            ? "base case failed for the chosen m"
            : !mAboveThreshold
            ? `m=${formatNum(m)} must exceed threshold ${formatNum(threshold)}`
            : `m=${formatNum(m)} exceeds p+q=${formatNum(
                p + q
              )}, so preservation of V(k+1) >= m·V(k) is NOT proved`
        }. Use the closed-form C1, C2 difference proof instead.`,
  };
}


