import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeBaselineAssumption,
  evaluateDiscreteMonotonicity,
  solveContinuousInitialConditions,
  solveDiscreteInitialConditions,
  solveQuadraticCharacteristic,
  verifyMonotonicInductionStep,
  verifyObservedSequenceMonotonicity,
} from "./characteristicEquation.ts";
import { buildSystemInstruction } from "../../functions/api/chat.ts";
import { OMNI_BRAIN_TOOLS, buildToolPromptAddon } from "./omniBrain.ts";

const EPS = 1e-8;
function assertClose(actual: number, expected: number, eps = EPS) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

test("worked example: r^2 + r - 2 = 0 (D=9, sign trap, r=1,-2), V0=1, V1=4 => C1=2, C2=-1, V2=-2", () => {
  const q = solveQuadraticCharacteristic(1, 1, -2, { mode: "discrete" });
  assert.equal(q.discriminant, 9);
  assert.match(q.discriminantSteps, /\(1\)² - 4\(1\)\(-2\) = 1 \+ 8 = 9/);
  assert.ok(q.signTrapNote && /ADDS to b²/i.test(q.signTrapNote));
  assert.equal(q.sqrtDiscriminant.display, "3");
  assert.equal(q.kind, "two_distinct_real");
  assert.equal(q.roots[0].exactDisplay, "1");
  assert.equal(q.roots[1].exactDisplay, "-2");
  assert.equal(q.vietaCheckPassed, true);

  const negRoot = q.classifications[1];
  assert.equal(negRoot.isNegativeReal, true);
  assert.equal(negRoot.alternatesSign, true);
  assert.equal(negRoot.oscillates, false);
  assert.equal(negRoot.stability, "growth_unbounded");
  assert.equal(negRoot.isDominant, true);
  assert.match(negRoot.summary, /alternates sign.*\|r2\| = 2 > 1.*alternating growth/i);
  assert.equal(q.hasMaskedAlternation, false);

  const ic = solveDiscreteInitialConditions(q, [
    { n: 0, value: 1 },
    { n: 1, value: 4 },
  ]);
  assert.equal(ic.status, "solved");
  assert.equal(ic.c1Display, "2");
  assert.equal(ic.c2Display, "-1");
  assert.equal(ic.allInitialConditionsVerified, true);
  assert.equal(ic.systemEquations.length, 2);
  assert.ok(ic.previewTerms && ic.previewTerms.length >= 4);
  assertClose(ic.previewTerms[0].value, 1); // V0
  assertClose(ic.previewTerms[1].value, 4); // V1
  assertClose(ic.previewTerms[2].value, -2); // V2 = 2 - (-2)^2 = -2
  assertClose(ic.previewTerms[3].value, 10); // V3 = 2 - (-2)^3 = 10 = -(-2) + 2(4)
  assert.equal(ic.nextTwoRecurrenceVerified, true);
});

test("exact rational fractions for C1 and C2 and shifted discrete indices (n=1,2)", () => {
  const q = solveQuadraticCharacteristic(1, 1, -2, { mode: "discrete" });
  const fracSol = solveDiscreteInitialConditions(q, [
    { n: 0, value: 1 },
    { n: 1, value: 0 },
  ]);
  assert.equal(fracSol.status, "solved");
  assert.equal(fracSol.c1Display, "2/3");
  assert.equal(fracSol.c2Display, "1/3");
  assert.equal(fracSol.allInitialConditionsVerified, true);

  // Shifted initial conditions matching V_n = 2 - (-2)^n: V1=4, V2=-2
  const shifted = solveDiscreteInitialConditions(q, [
    { n: 1, value: 4 },
    { n: 2, value: -2 },
  ]);
  assert.equal(shifted.status, "solved");
  assert.equal(shifted.c1Display, "2");
  assert.equal(shifted.c2Display, "-1");
  assert.equal(shifted.allInitialConditionsVerified, true);
});

test("underdetermined systems (missing V1 or missing y'(0)) never invent constants", () => {
  const qDisc = solveQuadraticCharacteristic(1, 1, -2, { mode: "discrete" });
  const missingV1 = solveDiscreteInitialConditions(qDisc, [{ n: 0, value: 1 }]);
  assert.equal(missingV1.status, "underdetermined");
  assert.equal(missingV1.c1, null);
  assert.equal(missingV1.c2, null);
  assert.match(missingV1.note, /V_1/i);

  const qCont = solveQuadraticCharacteristic(1, 3, 2, { mode: "continuous" });
  const missingDy = solveContinuousInitialConditions(qCont, { t0: 0, y0: 5 });
  assert.equal(missingDy.status, "underdetermined");
  assert.equal(missingDy.c1, null);
  assert.equal(missingDy.c2, null);
  assert.match(missingDy.note, /y'\(0\)/i);
});

test("discrete negative real root magnitude cases: |r|<1 decay, |r|=1 period-2, |r|>1 growth, and masked alternation", () => {
  // |r| < 1: (r + 0.5)(r - 0.25) = r^2 + 0.25r - 0.125 = 0
  const decay = solveQuadraticCharacteristic(1, 0.25, -0.125, { mode: "discrete" });
  const negDecay = decay.classifications.find((cl) => cl.isNegativeReal);
  assert.ok(negDecay);
  assert.equal(negDecay.alternatesSign, true);
  assert.equal(negDecay.stability, "decay_to_zero");
  assert.match(negDecay.summary, /alternating decay to 0/i);

  // |r| = 1: r^2 - 1 = 0 => r = 1, -1
  const marginal = solveQuadraticCharacteristic(1, 0, -1, { mode: "discrete" });
  const negMarg = marginal.classifications.find((cl) => cl.isNegativeReal);
  assert.ok(negMarg);
  assert.equal(negMarg.alternatesSign, true);
  assert.equal(negMarg.stability, "marginal_bounded");
  assert.equal(negMarg.periodStepsOrTime, 2);
  assert.match(negMarg.summary, /persistent alternation.*period 2/i);

  // Non-dominant negative root: r = 3, -0.5 => r^2 - 2.5r - 1.5 = 0
  const masked = solveQuadraticCharacteristic(1, -2.5, -1.5, { mode: "discrete" });
  assert.equal(masked.hasMaskedAlternation, true);
  assert.match(masked.dominantSummary, /may be masked/i);
});

test("continuous ODE negative real root has NO oscillation, while complex roots oscillate", () => {
  const realNeg = solveQuadraticCharacteristic(1, 3, 2, { mode: "continuous" }); // r = -1, -2
  assert.equal(realNeg.kind, "two_distinct_real");
  for (const cl of realNeg.classifications) {
    assert.equal(cl.isNegativeReal, true);
    assert.equal(cl.alternatesSign, false);
    assert.equal(cl.oscillates, false);
    assert.equal(cl.stability, "decay_to_zero");
    assert.match(cl.summary, /NO oscillation(?:,| and) NO sign alternation/i);
  }
  const contIC = solveContinuousInitialConditions(realNeg, { t0: 0, y0: 3, dy0: -4 });
  assert.equal(contIC.status, "solved");
  assert.equal(contIC.c1Display, "2"); // 2 + 1 = 3, -2 - 2 = -4
  assert.equal(contIC.c2Display, "1");
  assert.equal(contIC.allInitialConditionsVerified, true);

  // Complex damped ODE: r^2 + 2r + 5 = 0 => D = 4 - 20 = -16, r = -1 +/- 2i
  const complexOde = solveQuadraticCharacteristic(1, 2, 5, { mode: "continuous" });
  assert.equal(complexOde.discriminant, -16);
  assert.equal(complexOde.kind, "complex_conjugate");
  assert.equal(complexOde.vietaCheckPassed, true);
  assert.equal(complexOde.classifications[0].oscillates, true);
  assert.equal(complexOde.classifications[0].stability, "decay_to_zero");
  assertClose(complexOde.classifications[0].periodStepsOrTime ?? 0, Math.PI);
  const cIc = solveContinuousInitialConditions(complexOde, { t0: 0, y0: 1, dy0: 1 });
  assert.equal(cIc.status, "solved");
  assert.equal(cIc.c1Display, "1");
  assert.equal(cIc.c2Display, "1");
  assert.equal(cIc.allInitialConditionsVerified, true);
});

test("D=0 repeated real root and non-perfect-square simplified radical", () => {
  const repeated = solveQuadraticCharacteristic(1, -4, 4, { mode: "discrete" });
  assert.equal(repeated.discriminant, 0);
  assert.equal(repeated.kind, "repeated_real");
  assert.equal(repeated.roots[0].exactDisplay, "2");
  const repIC = solveDiscreteInitialConditions(repeated, [
    { n: 0, value: 3 },
    { n: 1, value: 10 }, // (3 + C2)*2 = 10 => C2 = 2
  ]);
  assert.equal(repIC.status, "solved");
  assert.equal(repIC.c1Display, "3");
  assert.equal(repIC.c2Display, "2");
  assert.equal(repIC.allInitialConditionsVerified, true);

  // Non-perfect-square radical: r^2 - 2r - 1 = 0 => D = 8, sqrt(8) = 2√2
  const radical = solveQuadraticCharacteristic(1, -2, -1, { mode: "discrete" });
  assert.equal(radical.discriminant, 8);
  assert.equal(radical.sqrtDiscriminant.display, "2√2");
  assert.equal(radical.vietaCheckPassed, true);
});

test("central epistemic policy and math-step-solver enforce ODE/recurrence/discriminant completeness", () => {
  const sys = buildSystemInstruction("Nadia", "", "Solve V_n = -V_{n-1} + 2V_{n-2}, V0=1, V1=4");
  assert.match(sys, /INITIAL CONDITIONS -> EXACT C1, C2/i);
  assert.match(sys, /OSCILLATION vs SIGN ALTERNATION/i);
  assert.match(sys, /FULL FINAL DISCRIMINANT/i);
  assert.match(sys, /V_n = 2 − \(−2\)\^n/);

  const mathSolver = OMNI_BRAIN_TOOLS.find((t) => t.id === "math-step-solver");
  assert.ok(mathSolver);
  const addon = buildToolPromptAddon(mathSolver);
  assert.match(addon, /ODE\/recurrence\/quadratic completeness/i);
  assert.match(addon, /full D=b²−4ac/i);
  assert.match(addon, /NEVER claim monotonic OR non-monotonic from roots alone/i);
  assert.match(addon, /preserved ratio bound/i);
  assert.match(addon, /assuming L0=0 — not given\/confirmed/i);
});

test("r^2 - 0.9r - 0.004962 = 0: roots correct, monotonicity NOT guaranteed from roots alone, counterexamples detected", () => {
  const q = solveQuadraticCharacteristic(1, -0.9, -0.004962, { mode: "discrete" });
  assertClose(q.discriminant, 0.829848, 1e-6);
  assert.match(q.discriminantSteps, /0\.81 \+ 0\.019848 = 0\.829848/);
  assert.ok(q.signTrapNote);
  assertClose(q.roots[0].real, 0.90548, 1e-5);
  assertClose(q.roots[1].real, -0.00548, 1e-5);
  assertClose(q.vietaSumActual, 0.9, 1e-5);
  assertClose(q.vietaProductActual, -0.004962, 1e-6);
  assert.equal(q.vietaCheckPassed, true);

  // Without C1, C2: must NOT claim monotonic decrease from roots alone
  assert.equal(q.monotonicStatus, "not guaranteed from roots alone");
  const fromRootsOnly = evaluateDiscreteMonotonicity(q);
  assert.equal(fromRootsOnly.monotonic, "not guaranteed from roots alone");
  assert.equal(fromRootsOnly.provenForAllN, false);
  assert.match(fromRootsOnly.conditionsSummary, /C1 > 0/);
  assert.match(fromRootsOnly.conditionsSummary, /NOT monotonic decrease/i);

  // Counterexample 1: C1=0, C2=1 => V_n = (-0.00548)^n = 1, -0.00548, +0.0000300...
  const ce1 = evaluateDiscreteMonotonicity(q, { c1: 0, c2: 1 });
  assert.equal(ce1.monotonic, "non_monotonic");
  assert.ok(ce1.sampleTerms && ce1.sampleTerms.length >= 3);
  assertClose(ce1.sampleTerms[0].value, 1, 1e-6);
  assertClose(ce1.sampleTerms[1].value, -0.00548, 1e-5);
  assertClose(ce1.sampleTerms[2].value, 0.00003003, 1e-6);

  // Counterexample 2: C1=1, C2=100 => V0=101, V1≈0.35748, V2≈0.82290 (decreases then INCREASES)
  const ce2 = evaluateDiscreteMonotonicity(q, { c1: 1, c2: 100 });
  assert.equal(ce2.monotonic, "non_monotonic");
  assert.equal(ce2.reversalIndex, 1);
  assert.ok(ce2.sampleTerms && ce2.sampleTerms.length >= 3);
  assertClose(ce2.sampleTerms[0].value, 101, 1e-5);
  assertClose(ce2.sampleTerms[1].value, 0.35748, 1e-4);
  assertClose(ce2.sampleTerms[2].value, 0.8229, 1e-4);

  // Counterexample 3: C1<0, C2=0 => increases toward 0 (NOT decreases)
  const ce3 = evaluateDiscreteMonotonicity(q, { c1: -1, c2: 0 });
  assert.equal(ce3.monotonic, "monotonic_increasing");
  assert.equal(ce3.provenForAllN, true);

  // Genuinely monotonic decreasing case: C1>0, C2=0
  const monoDec = evaluateDiscreteMonotonicity(q, { c1: 1, c2: 0 });
  assert.equal(monoDec.monotonic, "monotonic_decreasing");
  assert.equal(monoDec.provenForAllN, true);

  // Small C2 inside exact analytic bound (C2 = 15 < ~15.53) still strictly decreases
  const boundedDec = evaluateDiscreteMonotonicity(q, { c1: 1, c2: 15 });
  assert.equal(boundedDec.monotonic, "monotonic_decreasing");
  assert.equal(boundedDec.provenForAllN, true);
  assert.ok((boundedDec.maxPositiveC2ForDecrease ?? 0) > 15 && (boundedDec.maxPositiveC2ForDecrease ?? 0) < 16);

  // Just outside bound (C2 = 16 > ~15.53) flips non-monotonic
  const justOutside = evaluateDiscreteMonotonicity(q, { c1: 1, c2: 16 });
  assert.equal(justOutside.monotonic, "non_monotonic");

  // Full initial-condition solver propagates monotonicity analysis
  const solved = solveDiscreteInitialConditions(q, [
    { n: 0, value: 101 },
    { n: 1, value: 0.35748 },
  ]);
  assert.equal(solved.status, "solved");
  assert.equal(solved.monotonicity?.monotonic, "non_monotonic");
});

test("L0=0 baseline assumption is explicitly labeled as ASSUMPTION with separate L0 term and sensitivity", () => {
  const q = solveQuadraticCharacteristic(1, -0.9, -0.004962, { mode: "discrete" });
  const unconfirmed = analyzeBaselineAssumption({
    variableName: "L0",
    assumedValue: 0,
    isGiven: false,
    quad: q,
    conditions: [
      { n: 0, value: 10 },
      { n: 1, value: 9 },
    ],
  });
  assert.equal(unconfirmed.isAssumption, true);
  assert.equal(unconfirmed.status, "assumed_not_confirmed");
  assert.equal(unconfirmed.unconditionalAllowed, false);
  assert.match(unconfirmed.label, /ASSUMPTION.*assuming L0=0 — not given\/confirmed/i);
  assert.match(unconfirmed.symbolicFormula, /L0/);
  assert.ok(unconfirmed.deltaC1PerL0 !== null && unconfirmed.deltaC2PerL0 !== null);
  // Check exact shift invariance: with V_n = C1 r1^n + C2 r2^n + L0 fixed at V0=10, V1=9,
  // shifting L0 by +1 subtracts 1 from both V0 and V1 so ΔC1 + ΔC2 = -1.
  assertClose((unconfirmed.deltaC1PerL0 ?? 0) + (unconfirmed.deltaC2PerL0 ?? 0), -1, 1e-6);
  assert.match(unconfirmed.sensitivitySummary, /If L0 ≠ 0/);

  const confirmed = analyzeBaselineAssumption({
    variableName: "L0",
    assumedValue: 0,
    isGiven: true,
    givenSource: "stated in problem statement",
  });
  assert.equal(confirmed.isAssumption, false);
  assert.equal(confirmed.status, "given");
  assert.equal(confirmed.unconditionalAllowed, true);
  assert.match(confirmed.label, /^Given: L0 = 0/);
});

test("negative root r2=-0.00548 does NOT make V0=1000, V1=900 non-monotonic; observed sequence strictly decreases", () => {
  const q = solveQuadraticCharacteristic(1, -0.9, -0.004962, { mode: "discrete" });
  const ic = solveDiscreteInitialConditions(q, [
    { n: 0, value: 1000 },
    { n: 1, value: 900 },
  ]);
  assert.equal(ic.status, "solved");
  assertClose(ic.c1 ?? 0, 993.984368, 1e-4);
  assertClose(ic.c2 ?? 0, 6.015632, 1e-4);

  // Solver classifies this specific sequence as strictly decreasing with proof/bound
  assert.ok(ic.monotonicity);
  assert.equal(ic.monotonicity.monotonic, "monotonic_decreasing");
  assert.equal(ic.monotonicity.provenForAllN, true);
  assert.match(ic.monotonicity.conditionsSummary, /Only the small r_neg/i);
  assert.match(ic.monotonicity.conditionsSummary, /does NOT oscillate or alternate/i);

  // Required observed sequence check: strictly decreasing with explicit residual note
  const observed = [1000, 900, 815, 737.25, 666.0875, 601.4213];
  const obsCheck = verifyObservedSequenceMonotonicity(observed, {
    quad: q,
    c1: ic.c1!,
    c2: ic.c2!,
  });
  assert.equal(obsCheck.strictlyDecreasing, true);
  assert.equal(obsCheck.monotonic, "monotonic_decreasing");
  assertClose(obsCheck.steps[1].diffFromPrev ?? 0, -100, 1e-6);
  assertClose(obsCheck.steps[2].diffFromPrev ?? 0, -85, 1e-6);
  assertClose(obsCheck.steps[3].diffFromPrev ?? 0, -77.75, 1e-6);
  assertClose(obsCheck.steps[4].diffFromPrev ?? 0, -71.1625, 1e-6);
  assertClose(obsCheck.steps[5].diffFromPrev ?? 0, -64.6662, 1e-4);
  assert.ok((obsCheck.minObservedRatio ?? 0) >= 0.899 && (obsCheck.maxObservedRatio ?? 0) <= 0.906);
  assert.ok((obsCheck.maxAbsResidual ?? 0) > 0);
  assert.match(obsCheck.residualNote, /rounded coefficients\/values explicitly/i);
});

test("induction proof requires proved ratio bound: catches V(k)<V(k-1) gap (1000->1) and validates strengthened hypothesis", () => {
  // Flawed induction: assumes only V(k) < V(k-1) without ratio bound m
  const flawed = verifyMonotonicInductionStep({
    p: 0.9,
    q: 0.005,
    v0: 1000,
    v1: 900,
    v2: 815,
  });
  assert.equal(flawed.status, "incomplete_induction");
  assertClose(flawed.requiredRatioThreshold, 0.05, 1e-9);
  assert.equal(flawed.monotonicityStepProved, false);
  assert.equal(flawed.ratioPreservationProved, false);
  assert.ok(flawed.counterexample);
  assert.equal(flawed.counterexample.prev, 1000);
  assert.equal(flawed.counterexample.curr, 1);
  assertClose(flawed.counterexample.lhs, 5, 1e-9);
  assertClose(flawed.counterexample.rhs, 0.1, 1e-9);

  // Strengthened induction: 0 < 0.85*V(k-1) <= V(k) < V(k-1) with m=0.85 > 0.05 and <= 0.905
  const valid = verifyMonotonicInductionStep({
    p: 0.9,
    q: 0.005,
    v0: 1000,
    v1: 900,
    v2: 815,
    ratioBoundM: 0.85,
  });
  assert.equal(valid.status, "valid_strengthened_induction");
  assert.equal(valid.monotonicityStepProved, true);
  assert.equal(valid.ratioPreservationProved, true);
  assert.ok(valid.baseCasesChecked.every((b) => b.passed));
  assert.match(valid.summary, /preserving the ratio bound for k\+1/i);

  // Over-strong bound m=0.95 cannot be proved preserved (exceeds p+q=0.905)
  const unpreserved = verifyMonotonicInductionStep({
    p: 0.9,
    q: 0.005,
    v0: 1000,
    v1: 900,
    ratioBoundM: 0.95,
  });
  assert.equal(unpreserved.status, "incomplete_induction");
  assert.equal(unpreserved.ratioPreservationProved, false);
  assert.match(unpreserved.summary, /closed-form C1, C2/i);
});


