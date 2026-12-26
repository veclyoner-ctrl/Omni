import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateLossRecovery,
  calculateSequentialPercentSteps,
} from "./sequentialPercent.ts";
import { buildSystemInstruction } from "../../functions/api/chat.ts";
import { OMNI_BRAIN_TOOLS, buildToolPromptAddon } from "./omniBrain.ts";

const EPS = 1e-9;

function assertClose(actual: number, expected: number, eps = EPS) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

test("canonical worked example: V0=100, 10% loss, 5% of previous loss => P=10, V1=90, R=0.5, V2=90.5, remaining=9.5", () => {
  const res = calculateLossRecovery({
    startValue: 100,
    lossRatePercent: 10,
    recoveryRatePercent: 5,
    recoveryMode: "of_previous_loss",
  });

  assertClose(res.previousLoss, 10);
  assertClose(res.valueAfterLoss, 90);
  assertClose(res.recoveryBaseValue, 10);
  assertClose(res.recoveryAmount, 0.5);
  assertClose(res.finalValue, 90.5);
  assertClose(res.remainingLoss, 9.5);
  assert.notEqual(res.finalValue, 95);
  assert.notEqual(res.finalValue, 94.5);
  assert.equal(res.conservationCheckPassed, true);
  assertClose(res.finalValue + res.remainingLoss, res.startValue);
  assert.equal(res.steps.length, 2);
  assert.match(res.steps[1].baseLabel, /previous loss/i);
});

test("contrasts 5% gain on current value (94.5) and 5% of original value (95) against 5% of previous loss (90.5)", () => {
  const onCurrent = calculateLossRecovery({
    startValue: 100,
    lossRatePercent: 10,
    recoveryRatePercent: 5,
    recoveryMode: "of_current_value",
  });
  assertClose(onCurrent.previousLoss, 10);
  assertClose(onCurrent.valueAfterLoss, 90);
  assertClose(onCurrent.recoveryBaseValue, 90);
  assertClose(onCurrent.recoveryAmount, 4.5);
  assertClose(onCurrent.finalValue, 94.5);
  assertClose(onCurrent.remainingLoss, 5.5);
  assert.equal(onCurrent.conservationCheckPassed, true);

  const onOriginal = calculateLossRecovery({
    startValue: 100,
    lossRatePercent: 10,
    recoveryRatePercent: 5,
    recoveryMode: "of_original_value",
  });
  assertClose(onOriginal.recoveryBaseValue, 100);
  assertClose(onOriginal.recoveryAmount, 5);
  assertClose(onOriginal.finalValue, 95);
  assertClose(onOriginal.remainingLoss, 5);
  assert.equal(onOriginal.conservationCheckPassed, true);
});

test("break-even gain on current value after 10% loss is 11.111...%, not 10%", () => {
  const res = calculateLossRecovery({
    startValue: 100,
    lossRatePercent: 10,
    recoveryRatePercent: 5,
    recoveryMode: "of_previous_loss",
  });
  assert.ok(res.breakEvenGainPercentOnCurrent !== null);
  assertClose(res.breakEvenGainPercentOnCurrent, 100 / 9, 1e-9);
  assert.match(res.breakEvenNote, /11\.1111%/);
  assert.match(res.breakEvenNote, /not 10%/i);
});

test("multi-step sequential percentages track order, recompute bases, and pass conservation check", () => {
  const lossThenRecover = calculateSequentialPercentSteps(100, [
    { label: "Loss 10%", kind: "loss", ratePercent: 10, dependency: "original_value" },
    { label: "Recover 5% of P", kind: "recover", ratePercent: 5, dependency: "previous_loss" },
    { label: "Recover 10% of remaining loss", kind: "recover", ratePercent: 10, dependency: "remaining_loss" },
  ]);
  assertClose(lossThenRecover.previousLoss, 10);
  assertClose(lossThenRecover.steps[0].newValue, 90);
  assertClose(lossThenRecover.steps[1].amount, 0.5);
  assertClose(lossThenRecover.steps[1].newValue, 90.5);
  assertClose(lossThenRecover.steps[1].remainingLoss, 9.5);
  assertClose(lossThenRecover.steps[2].baseValue, 9.5);
  assertClose(lossThenRecover.steps[2].amount, 0.95);
  assertClose(lossThenRecover.finalValue, 91.45);
  assertClose(lossThenRecover.remainingLoss, 8.55);
  assert.equal(lossThenRecover.conservationCheckPassed, true);

  // Order dependence: gain then loss vs loss then gain
  const gainThenLoss = calculateSequentialPercentSteps(100, [
    { label: "Gain 20%", kind: "gain", ratePercent: 20, dependency: "previous_value" },
    { label: "Loss 20%", kind: "loss", ratePercent: 20, dependency: "previous_value" },
  ]);
  const lossThenGain = calculateSequentialPercentSteps(100, [
    { label: "Loss 20%", kind: "loss", ratePercent: 20, dependency: "previous_value" },
    { label: "Gain 20%", kind: "gain", ratePercent: 20, dependency: "previous_value" },
  ]);
  assertClose(gainThenLoss.finalValue, 96);
  assertClose(lossThenGain.finalValue, 96);
  assertClose(gainThenLoss.previousLoss, 24);
  assertClose(lossThenGain.previousLoss, 20);
  assert.notEqual(gainThenLoss.previousLoss, lossThenGain.previousLoss);
});

test("0% and 100% loss edge cases behave accurately", () => {
  const zeroLoss = calculateLossRecovery({
    startValue: 200,
    lossRatePercent: 0,
    recoveryRatePercent: 5,
    recoveryMode: "of_previous_loss",
  });
  assertClose(zeroLoss.previousLoss, 0);
  assertClose(zeroLoss.valueAfterLoss, 200);
  assertClose(zeroLoss.recoveryAmount, 0);
  assertClose(zeroLoss.finalValue, 200);
  assertClose(zeroLoss.remainingLoss, 0);
  assertClose(zeroLoss.breakEvenGainPercentOnCurrent ?? -1, 0);
  assert.equal(zeroLoss.conservationCheckPassed, true);

  // 100% loss + % gain on current value (V1 = 0) recovers nothing!
  const fullLossPctGain = calculateLossRecovery({
    startValue: 100,
    lossRatePercent: 100,
    recoveryRatePercent: 50,
    recoveryMode: "of_current_value",
  });
  assertClose(fullLossPctGain.previousLoss, 100);
  assertClose(fullLossPctGain.valueAfterLoss, 0);
  assertClose(fullLossPctGain.recoveryAmount, 0);
  assertClose(fullLossPctGain.finalValue, 0);
  assertClose(fullLossPctGain.remainingLoss, 100);
  assert.equal(fullLossPctGain.breakEvenGainPercentOnCurrent, null);
  assert.match(fullLossPctGain.breakEvenNote, /absolute amount/i);
  assert.match(fullLossPctGain.steps[1].note || "", /recovers? 0|yields 0/i);
  assert.equal(fullLossPctGain.conservationCheckPassed, true);

  // 100% loss + % recovery of previous loss P (P = 100) recovers 50
  const fullLossOfP = calculateLossRecovery({
    startValue: 100,
    lossRatePercent: 100,
    recoveryRatePercent: 50,
    recoveryMode: "of_previous_loss",
  });
  assertClose(fullLossOfP.recoveryAmount, 50);
  assertClose(fullLossOfP.finalValue, 50);
  assertClose(fullLossOfP.remainingLoss, 50);
  assert.equal(fullLossOfP.conservationCheckPassed, true);
});

test("central epistemic policy and math Brain tools carry sequential percentage & loss-recovery rules", () => {
  const sys = buildSystemInstruction("Ali", "", "100 lost 10% then recovered 5% of previous loss");
  assert.match(sys, /Sequential percentages & loss recovery/i);
  assert.match(sys, /P = L × V0/);
  assert.match(sys, /V2=90\.5/);
  assert.match(sys, /11\.111\.\.\.%/);

  const pctTool = OMNI_BRAIN_TOOLS.find((t) => t.id === "calc-percentage");
  const discTool = OMNI_BRAIN_TOOLS.find((t) => t.id === "calc-discount");
  const finTool = OMNI_BRAIN_TOOLS.find((t) => t.id === "math-finance-emi");
  assert.ok(pctTool && discTool && finTool);
  for (const tool of [pctTool, discTool, finTool]) {
    const addon = buildToolPromptAddon(tool);
    assert.match(addon, /Sequential % & loss recovery/i);
    assert.match(addon, /90\.5/);
  }
});
