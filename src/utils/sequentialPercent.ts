/**
 * Deterministic sequential-percentage and loss-recovery helpers.
 * Pure TypeScript (no DOM, Node, or third-party deps).
 *
 * Core rule: never collapse multi-step percentage changes into one step,
 * always keep previous loss (P) as its own variable, and always state
 * the exact base each percentage applies to.
 */

export type PercentBaseDependency =
  | "original_value"
  | "previous_value"
  | "previous_loss"
  | "remaining_loss"
  | "absolute";

export type RecoveryMode =
  | "of_previous_loss"
  | "of_current_value"
  | "of_original_value";

export interface SequentialPercentStepInput {
  label: string;
  kind: "loss" | "gain" | "recover" | "absolute_change";
  ratePercent?: number;
  /** Used when kind === "absolute_change" or dependency === "absolute". */
  amount?: number;
  dependency: PercentBaseDependency;
}

export interface SequentialPercentStepResult {
  step: number;
  label: string;
  baseLabel: string;
  baseValue: number;
  ratePercent: number | null;
  /** Signed delta applied to the value (negative for loss, positive for gain/recovery). */
  amount: number;
  newValue: number;
  remainingLoss: number;
  note?: string;
}

export interface SequentialPercentResult {
  startValue: number;
  finalValue: number;
  /** Separate variable tracking the most recent loss amount (P). */
  previousLoss: number;
  /** Unrecovered amount relative to startValue (startValue - finalValue when below start, else 0). */
  remainingLoss: number;
  conservationDiff: number;
  conservationCheckPassed: boolean;
  steps: SequentialPercentStepResult[];
}

export interface LossRecoveryInput {
  startValue: number;
  lossRatePercent: number;
  recoveryRatePercent: number;
  recoveryMode?: RecoveryMode;
}

export interface LossRecoveryResult {
  startValue: number;
  lossRatePercent: number;
  /** P = L × V0 (kept strictly separate from V1 and R). */
  previousLoss: number;
  /** V1 = V0 − P = V0 × (1 − L). */
  valueAfterLoss: number;
  recoveryRatePercent: number;
  recoveryMode: RecoveryMode;
  recoveryBaseLabel: string;
  recoveryBaseValue: number;
  /** R = r × chosen base. */
  recoveryAmount: number;
  /** V2 = V1 + R. */
  finalValue: number;
  /** P − R when below V0 (0 if fully recovered or above V0). */
  remainingLoss: number;
  /** Exact signed gap (startValue - finalValue). */
  netGapFromStart: number;
  conservationCheckPassed: boolean;
  /** Required % gain on V1 to return to V0: L / (1 − L) × 100. Null if V1 === 0 and P > 0. */
  breakEvenGainPercentOnCurrent: number | null;
  breakEvenNote: string;
  roundingNote: string;
  steps: SequentialPercentStepResult[];
}

function finiteOrZero(n: number | undefined): number {
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

export function formatPercentNumber(value: number, maxDecimals = 4): string {
  if (!Number.isFinite(value)) return "—";
  const rounded = Number(value.toFixed(maxDecimals));
  return rounded.toLocaleString(undefined, {
    maximumFractionDigits: maxDecimals,
  });
}

function describeBase(dep: PercentBaseDependency): string {
  switch (dep) {
    case "original_value":
      return "V0 (original value)";
    case "previous_value":
      return "V(n-1) (previous value)";
    case "previous_loss":
      return "P (previous loss)";
    case "remaining_loss":
      return "Remaining loss (V0 - V(n-1))";
    case "absolute":
      return "Absolute amount";
  }
}

/**
 * Evaluates a sequence of percentage or absolute steps strictly in order,
 * recomputing the base at every step and keeping previousLoss (P) separate.
 */
export function calculateSequentialPercentSteps(
  startValue: number,
  inputs: SequentialPercentStepInput[]
): SequentialPercentResult {
  const V0 = finiteOrZero(startValue);
  let current = V0;
  let previousLoss = 0;
  const steps: SequentialPercentStepResult[] = [];

  inputs.forEach((input, idx) => {
    const remainingBefore = Math.max(0, V0 - current);
    let baseValue = current;
    const baseLabel = describeBase(input.dependency);

    if (input.dependency === "original_value") baseValue = V0;
    else if (input.dependency === "previous_value") baseValue = current;
    else if (input.dependency === "previous_loss") baseValue = previousLoss;
    else if (input.dependency === "remaining_loss") baseValue = remainingBefore;
    else baseValue = finiteOrZero(input.amount);

    let signedAmount = 0;
    let ratePercent: number | null = null;
    let note: string | undefined;

    if (input.kind === "absolute_change" || input.dependency === "absolute") {
      signedAmount = finiteOrZero(input.amount);
      ratePercent = null;
    } else {
      ratePercent = finiteOrZero(input.ratePercent);
      const magnitude = baseValue * (ratePercent / 100);
      if (input.kind === "loss") {
        signedAmount = -magnitude;
        previousLoss = magnitude;
      } else {
        signedAmount = magnitude;
      }

      if (baseValue === 0 && ratePercent > 0 && input.kind !== "loss") {
        note =
          "Base is 0, so any percentage change on 0 yields 0 — recovery requires an absolute amount (or a non-zero base such as previous loss P).";
      }
    }

    const nextValue = current + signedAmount;
    const remainingAfter = Math.max(0, V0 - nextValue);

    steps.push({
      step: idx + 1,
      label: input.label,
      baseLabel,
      baseValue,
      ratePercent,
      amount: signedAmount,
      newValue: nextValue,
      remainingLoss: remainingAfter,
      ...(note ? { note } : {}),
    });

    current = nextValue;
  });

  const remainingLoss = Math.max(0, V0 - current);
  const netGap = V0 - current;
  const conservationDiff =
    current <= V0 ? current + remainingLoss - V0 : current - (V0 + Math.abs(netGap));
  const conservationCheckPassed = Math.abs(conservationDiff) < 1e-9;

  return {
    startValue: V0,
    finalValue: current,
    previousLoss,
    remainingLoss,
    conservationDiff,
    conservationCheckPassed,
    steps,
  };
}

/**
 * Explicit two-step loss & recovery calculator:
 * - Step 1: P = L × V0 (separate variable), V1 = V0 − P
 * - Step 2: Recovery R depends explicitly on `recoveryMode`:
 *   (a) "of_previous_loss": R = r × P  (NOT V1, NOT V0)
 *   (b) "of_current_value": R = r × V1 (standard gain on current value)
 *   (c) "of_original_value": R = r × V0
 * - Break-even gain on V1 = L / (1 − L) × 100 (null when V1 === 0 and P > 0).
 */
export function calculateLossRecovery(input: LossRecoveryInput): LossRecoveryResult {
  const V0 = finiteOrZero(input.startValue);
  const L = finiteOrZero(input.lossRatePercent);
  const r = finiteOrZero(input.recoveryRatePercent);
  const mode: RecoveryMode = input.recoveryMode ?? "of_previous_loss";

  const recoveryDependency: PercentBaseDependency =
    mode === "of_previous_loss"
      ? "previous_loss"
      : mode === "of_current_value"
      ? "previous_value"
      : "original_value";

  const recoveryLabel =
    mode === "of_previous_loss"
      ? `Recover ${formatPercentNumber(r, 2)}% of previous loss (P)`
      : mode === "of_current_value"
      ? `Gain ${formatPercentNumber(r, 2)}% on current value (V1)`
      : `Recover ${formatPercentNumber(r, 2)}% of starting value (V0)`;

  const seq = calculateSequentialPercentSteps(V0, [
    {
      label: `Loss ${formatPercentNumber(L, 2)}% of V0`,
      kind: "loss",
      ratePercent: L,
      dependency: "original_value",
    },
    {
      label: recoveryLabel,
      kind: mode === "of_current_value" ? "gain" : "recover",
      ratePercent: r,
      dependency: recoveryDependency,
    },
  ]);

  const step1 = seq.steps[0];
  const step2 = seq.steps[1];
  const previousLoss = seq.previousLoss;
  const valueAfterLoss = step1.newValue;
  const recoveryAmount = step2.amount;
  const finalValue = seq.finalValue;
  const remainingLoss = seq.remainingLoss;
  const netGapFromStart = V0 - finalValue;

  let breakEvenGainPercentOnCurrent: number | null = null;
  let breakEvenNote: string;
  if (previousLoss === 0) {
    breakEvenGainPercentOnCurrent = 0;
    breakEvenNote = "No loss occurred (P = 0), so 0% gain is needed to break even.";
  } else if (valueAfterLoss <= 0) {
    breakEvenGainPercentOnCurrent = null;
    breakEvenNote =
      "After a 100% (or greater) loss, V1 = 0: any percentage gain on 0 recovers 0, so recovery must be stated as an absolute amount (e.g., +P) or % of P.";
  } else {
    breakEvenGainPercentOnCurrent = (previousLoss / valueAfterLoss) * 100;
    breakEvenNote = `Full recovery from ${formatPercentNumber(valueAfterLoss, 4)} to ${formatPercentNumber(V0, 4)} needs +${formatPercentNumber(previousLoss, 4)} on base ${formatPercentNumber(valueAfterLoss, 4)} = ${formatPercentNumber(breakEvenGainPercentOnCurrent, 4)}% gain (L/(1-L)), not ${formatPercentNumber(L, 2)}%.`;
  }

  return {
    startValue: V0,
    lossRatePercent: L,
    previousLoss,
    valueAfterLoss,
    recoveryRatePercent: r,
    recoveryMode: mode,
    recoveryBaseLabel: step2.baseLabel,
    recoveryBaseValue: step2.baseValue,
    recoveryAmount,
    finalValue,
    remainingLoss,
    netGapFromStart,
    conservationCheckPassed: seq.conservationCheckPassed,
    breakEvenGainPercentOnCurrent,
    breakEvenNote,
    roundingNote:
      "Internal calculations use full floating-point precision; displayed values are rounded for readability only.",
    steps: seq.steps,
  };
}
