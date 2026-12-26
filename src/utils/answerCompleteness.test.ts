import test from "node:test";
import assert from "node:assert/strict";
import {
  CHAT_OUTPUT_TOKEN_LIMITS,
  computeChatMaxOutputTokens,
  dedupeContinuationText,
  detectAnswerTruncation,
  sanitizeUnclosedLatexForRender,
} from "./answerCompleteness.ts";
import {
  OMNI_EPISTEMIC_POLICY,
  OMNI_EPISTEMIC_POLICY_COMPACT,
} from "./epistemicPolicy.ts";
import { buildSystemInstruction } from "../../functions/api/chat.ts";
import { buildToolPromptAddon, OMNI_BRAIN_TOOLS } from "./omniBrain.ts";
import {
  evaluateDiscreteMonotonicity,
  solveDiscreteInitialConditions,
  solveQuadraticCharacteristic,
} from "./characteristicEquation.ts";

test("detectAnswerTruncation flags live mid-equation $$ cutoffs, finishReason=MAX_TOKENS, unclosed fences, and abrupt tails", () => {
  const liveCutoff = "The general solution for the recurrence is: $$V_n = C_1 r_1^n";
  const r1 = detectAnswerTruncation({ text: liveCutoff });
  assert.equal(r1.truncated, true);
  assert.ok(r1.reasons.includes("unclosed_display_latex"));
  assert.ok(r1.reasons.includes("dangling_equation"));

  const maxTokensRes = detectAnswerTruncation({
    text: "Therefore, the sequence decreases strictly at each step.",
    finishReason: "MAX_TOKENS",
  });
  assert.equal(maxTokensRes.truncated, true);
  assert.ok(maxTokensRes.reasons.includes("finish_reason_max_tokens"));

  const lengthRes = detectAnswerTruncation({
    text: "Complete sentence.",
    finishReason: "length",
  });
  assert.equal(lengthRes.truncated, true);
  assert.ok(lengthRes.reasons.includes("finish_reason_max_tokens"));

  const unclosedInline = detectAnswerTruncation({
    text: "We get $C_1 = \\frac{1000 -",
  });
  assert.equal(unclosedInline.truncated, true);

  const unclosedFence = detectAnswerTruncation({
    text: "Code:\n```ts\nfunction solve() {",
  });
  assert.equal(unclosedFence.truncated, true);
  assert.ok(unclosedFence.reasons.includes("unclosed_code_fence"));

  const danglingFrac = detectAnswerTruncation({
    text: "Solving the 2x2 linear system gives $C_1 = \\frac{900 - 1000 r_2}{",
  });
  assert.equal(danglingFrac.truncated, true);
});

test("detectAnswerTruncation leaves complete math, prose, markdown tables, rules, and currency untouched", () => {
  const completeMath = [
    "### Exact Constants and Discriminant",
    "Discriminant $D = 0.829848$, roots $r_1 \\approx 0.90548$ and $r_2 \\approx -0.00548$.",
    "$$V_n = C_1 r_1^n + C_2 r_2^n$$",
    "Applying $V_0 = 1000$ and $V_1 = 900$ gives $C_1 \\approx 993.9844$ and $C_2 \\approx 6.0156$ (rounded to 4 decimal places).",
    "",
    "**Conclusion:** Strictly decreasing for all $n \\ge 0$.",
  ].join("\n");

  const res1 = detectAnswerTruncation({ text: completeMath, finishReason: "STOP" });
  assert.equal(res1.truncated, false);
  assert.deepEqual(res1.reasons, []);

  const resCurrency = detectAnswerTruncation({
    text: "After a 10% loss and 5% recovery of previous loss on $100, remaining value is $90.50.",
    finishReason: "STOP",
  });
  assert.equal(resCurrency.truncated, false);

  const resTable = detectAnswerTruncation({
    text: "| n | Value |\n| --- | --- |\n| 0 | 1000 |\n| 1 | 900 |",
  });
  assert.equal(resTable.truncated, false);

  const resRule = detectAnswerTruncation({
    text: "Section summary complete.\n\n---",
  });
  assert.equal(resRule.truncated, false);
});

test("sanitizeUnclosedLatexForRender safely closes dangling $$ or $ without breaking currency or valid blocks", () => {
  const raw =
    "Valid block $$D = 0.829848$$ and price $100.\n\nThe general solution for the recurrence is: $$V_n = C_1 r_1^n";
  const rendered = sanitizeUnclosedLatexForRender(raw, { isStreaming: false });
  assert.match(rendered, /\$\$D = 0\.829848\$\$/);
  assert.match(rendered, /\$100\./);
  assert.match(rendered, /`V_n = C_1 r_1\^n` …$/);
  assert.equal(rendered.split("$$").length - 1, 2);

  // During active streaming, raw text is preserved verbatim until completion
  assert.equal(sanitizeUnclosedLatexForRender(raw, { isStreaming: true }), raw);
});

test("dedupeContinuationText strips overlapping tail/prefix text cleanly", () => {
  const existing = "The general solution for the recurrence is: $$V_n = C_1 r_1^n";
  const continuation = "V_n = C_1 r_1^n + C_2 r_2^n$$ where C1 ≈ 993.9844 and C2 ≈ 6.0156.";
  assert.equal(
    dedupeContinuationText(existing, continuation),
    " + C_2 r_2^n$$ where C1 ≈ 993.9844 and C2 ≈ 6.0156."
  );
});

test("computeChatMaxOutputTokens gives full headroom for multi-part math/ODE/induction prompts and raises all tiers", () => {
  assert.equal(
    computeChatMaxOutputTokens({ prompt: "Hi", responseLength: "concise" }),
    CHAT_OUTPUT_TOKEN_LIMITS.concise
  );
  assert.equal(
    computeChatMaxOutputTokens({ prompt: "What is 2+2?", responseLength: "balanced" }),
    CHAT_OUTPUT_TOKEN_LIMITS.balanced
  );
  assert.equal(
    computeChatMaxOutputTokens({
      prompt:
        "roots r1=0.90548 r2=-0.00548, V0=1000 V1=900 V2=815 V3=737.25 V4=666.0875 V5=601.4213, monotonic? negative root? induction inequality? discriminant + exact C1 C2",
      responseLength: "balanced",
    }),
    8192
  );
});

test("completeness budgeting rule is present across central epistemic policy, system prompt builder, and Brain tools", () => {
  assert.match(OMNI_EPISTEMIC_POLICY, /Completeness budgeting/i);
  assert.match(OMNI_EPISTEMIC_POLICY, /never stop mid-equation|never omit or truncate/i);
  assert.match(OMNI_EPISTEMIC_POLICY_COMPACT, /Completeness budgeting/i);

  const sysPrompt = buildSystemInstruction("User", "", "Solve recurrence V0=1000, V1=900");
  assert.match(sysPrompt, /Completeness budgeting/i);
  assert.match(sysPrompt, /NEVER stop mid-equation/i);

  const mathBrainTool = OMNI_BRAIN_TOOLS.find((t) => t.executionMode === "chat");
  assert.ok(mathBrainTool);
  assert.match(buildToolPromptAddon(mathBrainTool), /Completeness budgeting/i);
});

test("characteristic solver produces C1 ≈ 993.9844 and C2 ≈ 6.0156 for V0=1000, V1=900 with rounding stated", () => {
  const quad = solveQuadraticCharacteristic(1, -0.9, -0.004962);
  assert.ok(Math.abs(quad.discriminant - 0.829848) < 1e-6);

  const ic = solveDiscreteInitialConditions(quad, [
    { n: 0, value: 1000 },
    { n: 1, value: 900 },
  ]);
  assert.equal(ic.status, "solved");
  assert.ok(ic.c1 !== null && ic.c2 !== null);
  assert.ok(Math.abs(ic.c1 - 993.9844) < 0.01);
  assert.ok(Math.abs(ic.c2 - 6.0156) < 0.01);
  assert.match(ic.note, /rounded|float/i);

  const mono = evaluateDiscreteMonotonicity(quad, { c1: ic.c1, c2: ic.c2 });
  assert.equal(mono.monotonic, "monotonic_decreasing");
  assert.equal(mono.provenForAllN, true);
});
