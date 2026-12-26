import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  OMNI_EPISTEMIC_POLICY,
  OMNI_EPISTEMIC_POLICY_COMPACT,
  OMNI_EPISTEMIC_POLICY_MARKER,
  buildLiveSearchStatusNote,
  countIndependentSources,
  ensureEpistemicPolicyIncluded,
  formatLiveDataLabel,
  guardEpistemicOutput,
} from "./epistemicPolicy.ts";
import { buildSystemInstruction, onRequestPost } from "../../functions/api/chat.ts";
import { OMNI_BRAIN_TOOLS, buildToolPromptAddon } from "./omniBrain.ts";

test("buildSystemInstruction injects central epistemic policy and removes conflicting absolutes", () => {
  const withoutSearch = buildSystemInstruction("Ali", "", "What is inflation?", {
    liveSearchEnabled: false,
  });
  assert.ok(withoutSearch.includes(OMNI_EPISTEMIC_POLICY_MARKER));
  assert.ok(withoutSearch.includes("from memory, may be outdated, not live-checked"));
  assert.doesNotMatch(withoutSearch, /EXACT ANSWER ONLY/i);
  assert.doesNotMatch(withoutSearch, /deeply accurate/i);
  assert.match(withoutSearch, /No live web search was fetched/i);

  const withSearch = buildSystemInstruction("Ali", "", "Latest gold price today", {
    liveSearchEnabled: true,
  });
  assert.ok(withSearch.includes(OMNI_EPISTEMIC_POLICY_MARKER));
  assert.match(withSearch, /Live web\/map grounding is enabled/i);
  assert.match(withSearch, /may lag or contain errors/i);

  // Idempotence when custom caller wraps already-built instructions
  const wrapped = ensureEpistemicPolicyIncluded(withoutSearch);
  const markerCount = wrapped.split(OMNI_EPISTEMIC_POLICY_MARKER).length - 1;
  assert.equal(markerCount, 1);

  // Policy injected even when caller supplies a bare custom instruction
  const custom = ensureEpistemicPolicyIncluded("Respond as a concise tutor.");
  assert.ok(custom.includes(OMNI_EPISTEMIC_POLICY));
});

test("buildToolPromptAddon includes compact epistemic policy for Brain tools", () => {
  const factCheck = OMNI_BRAIN_TOOLS.find((t) => t.id === "research-fact-check");
  const mathSolver = OMNI_BRAIN_TOOLS.find((t) => t.id === "math-step-solver");
  assert.ok(factCheck);
  assert.ok(mathSolver);

  const fcAddon = buildToolPromptAddon(factCheck);
  const msAddon = buildToolPromptAddon(mathSolver);
  assert.ok(fcAddon.includes(OMNI_EPISTEMIC_POLICY_COMPACT));
  assert.ok(msAddon.includes(OMNI_EPISTEMIC_POLICY_COMPACT));
  assert.doesNotMatch(factCheck.examplePrompt, /what is certain vs uncertain/i);
  assert.doesNotMatch(mathSolver.description, /verified steps/i);
});

test("server.ts wires central epistemic policy, live search note, and output guard", () => {
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf8");
  assert.ok(serverSrc.includes("OMNI_EPISTEMIC_POLICY"));
  assert.ok(serverSrc.includes("OMNI_EPISTEMIC_POLICY_COMPACT"));
  assert.ok(serverSrc.includes("buildLiveSearchStatusNote"));
  assert.ok(serverSrc.includes("guardEpistemicOutput"));
  assert.doesNotMatch(serverSrc, /deeply accurate/i);
});

test("guardEpistemicOutput softens prose overclaims without mangling code, quotes, math, or negations", () => {
  const sample = [
    "This answer is 100% correct and verified 100%.",
    "It is a proven fact and definitely correct.",
    "This method is guaranteed to work, and I am absolutely certain.",
    "This is not 100% guaranteed for every dataset.",
    "Math check: 100% of 50 = 50, and 0.5 = 50%. Battery is at 100%.",
    'You asked whether it is "100% guaranteed" — it is not.',
    "> Quoted text: \"This is a proven fact and 100% correct.\"",
    "Inline code: `const status = '100% guaranteed proven fact';`",
    "```ts",
    "// This must stay untouched: 100% correct, guaranteed, proven fact",
    "const confidence = '100%';",
    "```",
  ].join("\n");

  const result = guardEpistemicOutput(sample, {
    userPrompt: "Is this 100% guaranteed?",
  });

  assert.equal(result.modified, true);
  assert.ok(result.flaggedPhrases.length >= 5);

  // Prose overclaims softened
  assert.doesNotMatch(result.text.split("\n")[0], /100% correct|verified 100%/i);
  assert.doesNotMatch(result.text.split("\n")[1], /proven fact|definitely correct/i);
  assert.doesNotMatch(result.text.split("\n")[2], /guaranteed to work|absolutely certain/i);

  // Negated honest statement untouched
  assert.ok(result.text.includes("This is not 100% guaranteed for every dataset."));

  // Math & normal percentages untouched
  assert.ok(result.text.includes("100% of 50 = 50, and 0.5 = 50%. Battery is at 100%."));

  // Direct quotes, blockquotes, inline code, and fenced code untouched
  assert.ok(result.text.includes('"100% guaranteed"'));
  assert.ok(result.text.includes('> Quoted text: "This is a proven fact and 100% correct."'));
  assert.ok(result.text.includes("`const status = '100% guaranteed proven fact';`"));
  assert.ok(
    result.text.includes("// This must stay untouched: 100% correct, guaranteed, proven fact")
  );
});

test("formatLiveDataLabel requires source and as-of timestamp for live claims", () => {
  const live = formatLiveDataLabel({
    value: "USD/PKR 278.5",
    source: "State Bank of Pakistan",
    asOf: "2026-12-26 10:00 PKT",
    isLiveFetched: true,
  });
  assert.match(live, /State Bank of Pakistan/);
  assert.match(live, /2026-12-26 10:00 PKT/);
  assert.match(live, /may lag or contain errors/i);

  const missingTimestamp = formatLiveDataLabel({
    value: "USD/PKR 278.5",
    source: "Some site",
    isLiveFetched: true,
  });
  assert.match(missingTimestamp, /from memory, may be outdated, not live-checked/i);

  const unfetched = formatLiveDataLabel({
    value: "Gold is around X",
    isLiveFetched: false,
  });
  assert.match(unfetched, /from memory, may be outdated, not live-checked/i);
});

test("countIndependentSources collapses syndicated copies, same wire/dataset, and AI repeats", () => {
  const syndicated = countIndependentSources([
    { url: "https://www.reuters.com/world/story-1", wireOrDataset: "REUTERS-A", isPrimary: false, agrees: true },
    { url: "https://amp.mirror-news.example/reuters-story", syndicatedFrom: "reuters.com", wireOrDataset: "REUTERS-A", agrees: true },
    { url: "https://m.reuters.com/world/story-1", originKey: "reuters.com", wireOrDataset: "REUTERS-A", agrees: true },
    { title: "AI summary of the same story", isAiRepeat: true, agrees: true },
  ]);
  assert.equal(syndicated.totalCount, 4);
  assert.equal(syndicated.independentCount, 1);
  assert.equal(syndicated.hasDisagreement, false);
  assert.match(syndicated.confidenceNote, /1 independent source group/i);

  const independentWithDisagreement = countIndependentSources([
    { url: "https://agency-a.gov/report", isPrimary: true, agrees: true },
    { url: "https://university-b.edu/study", isPrimary: true, agrees: false },
    { url: "https://blog-c.example/repeat", syndicatedFrom: "agency-a.gov", agrees: true },
  ]);
  assert.equal(independentWithDisagreement.totalCount, 3);
  assert.equal(independentWithDisagreement.independentCount, 2);
  assert.equal(independentWithDisagreement.primaryCount, 2);
  assert.equal(independentWithDisagreement.hasDisagreement, true);
  assert.match(independentWithDisagreement.confidenceNote, /conflicting/i);

  const aiOnly = countIndependentSources([
    { title: "Chat summary 1", isAiRepeat: true, agrees: true },
    { title: "Chat summary 2", isAiRepeat: true, agrees: true },
  ]);
  assert.equal(aiOnly.independentCount, 0);
});

test("buildLiveSearchStatusNote changes cleanly based on live search status", () => {
  assert.match(buildLiveSearchStatusNote(false), /from memory, may be outdated, not live-checked/i);
  assert.match(buildLiveSearchStatusNote(true), /may lag or contain errors/i);
});

test("chat endpoint applies epistemic output guard on done event when model overclaims", async () => {
  const sseBody =
    'data: {"candidates":[{"content":{"parts":[{"text":"This claim is 100% correct and a proven fact. The working baseline proves it is valid, and it is consistent therefore true."}]}}]}\n\n';
  const mockFetch: typeof fetch = async () =>
    new Response(sseBody, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });

  const req = new Request("https://omni.test/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "Is drinking cold water bad?" }),
  });

  const resp = await onRequestPost(
    { request: req, env: { GEMINI_API_KEY: "test-key-not-real" } },
    { fetchFn: mockFetch, sleepFn: async () => {}, attemptTimeoutMs: 5000 }
  );

  const lines = (await resp.text())
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as Record<string, unknown>);
  const done = lines.find((l) => l.type === "done");
  assert.ok(done);
  assert.equal(typeof done.text, "string");
  assert.doesNotMatch(
    done.text as string,
    /100% correct|proven fact|working baseline proves|consistent therefore true/i
  );
  assert.ok(Array.isArray(done.epistemicFlags));
  assert.ok((done.epistemicFlags as string[]).length >= 4);
});

test("central policy and Brain tools include practical success, internal consistency, and working baseline rules", () => {
  const sys = buildSystemInstruction("Sara", "", "Does this model prove the theory?");
  assert.match(sys, /Practical success is not truth/i);
  assert.match(sys, /untested|NOT tested/i);
  assert.match(sys, /overfitting|compensating errors|placebo/i);
  assert.match(sys, /Internal consistency is not truth/i);
  assert.match(sys, /validity.*soundness/i);
  assert.match(sys, /counterexamples/i);
  assert.match(sys, /A working baseline is not proven/i);
  assert.match(sys, /sensitivity/i);
  assert.match(sys, /conditional on it/i);

  const debuggerTool = OMNI_BRAIN_TOOLS.find((t) => t.id === "code-debugger");
  const testGenTool = OMNI_BRAIN_TOOLS.find((t) => t.id === "code-tests");
  const csvTool = OMNI_BRAIN_TOOLS.find((t) => t.id === "data-csv-insights");
  const financeTool = OMNI_BRAIN_TOOLS.find((t) => t.id === "math-finance-emi");
  assert.ok(debuggerTool && testGenTool && csvTool && financeTool);

  for (const tool of [debuggerTool, testGenTool, csvTool, financeTool]) {
    const addon = buildToolPromptAddon(tool);
    assert.match(addon, /Practical success ≠ truth/i);
    assert.match(addon, /Internal consistency ≠ truth/i);
    assert.match(addon, /Working baseline ≠ proven/i);
  }
  assert.match(testGenTool.systemPromptAddon, /passing tests do not prove general correctness/i);
  assert.match(csvTool.systemPromptAddon, /baseline\/benchmark as assumed/i);
  assert.match(financeTool.systemPromptAddon, /alternative reasonable baselines/i);
});

test("guardEpistemicOutput softens practical-success, internal-consistency, and baseline-proof claims safely", () => {
  const sample = [
    "This fix is proven because it works and correct because tests pass.",
    "The tests pass, therefore it is bug-free.",
    "The remedy worked for me, so it is proven.",
    "The model is consistent therefore true, and accurate because it is self-consistent.",
    "The claim was proven by its own coherence.",
    "The working baseline proves that it is correct.",
    "It matches the baseline, so it is proven.",
    "This baseline works, therefore it is true.",
    "Remember: it is not proven because it works, and not consistent therefore true.",
    'User quote: "The baseline proves it is true and tests pass therefore it is correct."',
    "> Blockquote: consistent therefore true, proven because it works.",
    "Inline: `const note = 'baseline proves true; proven because it works';`",
    "Math: 100% of 80 = 80, baseline = 10.",
    "```js",
    "// proven because it works; consistent therefore true; baseline proves it",
    "```",
  ].join("\n");

  const result = guardEpistemicOutput(sample, {
    userPrompt: "The baseline proves it is true and tests pass therefore it is correct.",
  });

  assert.equal(result.modified, true);
  assert.ok(result.flaggedPhrases.length >= 8);

  const lines = result.text.split("\n");
  assert.doesNotMatch(lines[0], /proven because it works|correct because tests pass/i);
  assert.doesNotMatch(lines[1], /tests pass, therefore it is bug-free/i);
  assert.doesNotMatch(lines[2], /worked for me, so it is proven/i);
  assert.doesNotMatch(lines[3], /consistent therefore true|accurate because it is self-consistent/i);
  assert.doesNotMatch(lines[4], /proven by its own coherence/i);
  assert.doesNotMatch(lines[5], /working baseline proves/i);
  assert.doesNotMatch(lines[6], /matches the baseline, so it is proven/i);
  assert.doesNotMatch(lines[7], /baseline works, therefore it is true/i);

  // Protected segments remain verbatim
  assert.ok(
    result.text.includes(
      "Remember: it is not proven because it works, and not consistent therefore true."
    )
  );
  assert.ok(
    result.text.includes(
      'User quote: "The baseline proves it is true and tests pass therefore it is correct."'
    )
  );
  assert.ok(
    result.text.includes("> Blockquote: consistent therefore true, proven because it works.")
  );
  assert.ok(
    result.text.includes("`const note = 'baseline proves true; proven because it works';`")
  );
  assert.ok(result.text.includes("Math: 100% of 80 = 80, baseline = 10."));
  assert.ok(
    result.text.includes("// proven because it works; consistent therefore true; baseline proves it")
  );
});

test("central policy and Brain tools enforce Godel/limit-theorem scope and 'impossible is not a proof'", () => {
  const sys = buildSystemInstruction("Hamza", "", "Does Godel prove nothing can be proven?");
  assert.match(sys, /effectively axiomatized/i);
  assert.match(sys, /Robinson arithmetic Q/i);
  assert.match(sys, /1st.*2nd theorem/i);
  assert.match(sys, /halting problem.*Tarski.*Church.*Heisenberg.*chaos/i);
  assert.match(sys, /Saying "impossible" is not a proof/i);
  assert.match(sys, /pigeonhole|contradiction|invariant|reduction/i);
  assert.match(sys, /conjecture/i);

  const factCheck = OMNI_BRAIN_TOOLS.find((t) => t.id === "research-fact-check");
  const mathSolver = OMNI_BRAIN_TOOLS.find((t) => t.id === "math-step-solver");
  assert.ok(factCheck && mathSolver);
  for (const tool of [factCheck, mathSolver]) {
    const addon = buildToolPromptAddon(tool);
    assert.match(addon, /Gödel\/limit-theorem scope/i);
    assert.match(addon, /"Impossible" ≠ proof/i);
  }
});

test("guardEpistemicOutput softens Godel misuse and bare impossibility while keeping qualified proofs", () => {
  const sample = [
    "Gödel proves truth is unknowable.",
    "Godel's theorem shows nothing can be proven.",
    "Gödel proves reality is incomplete.",
    "Gödel shows AI can never understand consciousness.",
    "By Gödel, this is impossible.",
    "It is impossible to solve this problem.",
    "This cannot ever be done.",
    "That problem is undecidable.",
    "Under ZFC axioms, by contradiction, it is impossible to construct a bijection between N and R.",
    "In a consistent, effectively axiomatized formal system extending Robinson arithmetic Q, a sentence is unprovable in that system.",
    "Do not claim it is impossible without a proof.",
    'Quoted user line: "By Gödel, this is impossible and cannot ever be done."',
    "> Blockquote: Gödel proves reality is incomplete.",
    "Inline: `// impossible to solve; Godel proves truth is unknowable`",
    "```text",
    "Gödel proves nothing can be proven. It is impossible.",
    "```",
  ].join("\n");

  const result = guardEpistemicOutput(sample, {
    userPrompt: "By Gödel, this is impossible and cannot ever be done.",
  });

  assert.equal(result.modified, true);
  assert.ok(result.flaggedPhrases.length >= 8);

  const lines = result.text.split("\n");
  assert.doesNotMatch(lines[0], /Gödel proves truth is unknowable/i);
  assert.doesNotMatch(lines[1], /Godel's theorem shows nothing can be proven/i);
  assert.doesNotMatch(lines[2], /Gödel proves reality is incomplete/i);
  assert.doesNotMatch(lines[3], /Gödel shows AI can never understand/i);
  assert.doesNotMatch(lines[4], /By Gödel, this is impossible/i);
  assert.doesNotMatch(lines[5], /It is impossible to solve/i);
  assert.doesNotMatch(lines[6], /cannot ever be done/i);
  assert.doesNotMatch(lines[7], /is undecidable/i);

  // Valid qualified technical claims & protected contexts stay untouched
  assert.ok(
    result.text.includes(
      "Under ZFC axioms, by contradiction, it is impossible to construct a bijection between N and R."
    )
  );
  assert.ok(
    result.text.includes(
      "In a consistent, effectively axiomatized formal system extending Robinson arithmetic Q, a sentence is unprovable in that system."
    )
  );
  assert.ok(result.text.includes("Do not claim it is impossible without a proof."));
  assert.ok(
    result.text.includes('Quoted user line: "By Gödel, this is impossible and cannot ever be done."')
  );
  assert.ok(result.text.includes("> Blockquote: Gödel proves reality is incomplete."));
  assert.ok(
    result.text.includes("`// impossible to solve; Godel proves truth is unknowable`")
  );
  assert.ok(result.text.includes("Gödel proves nothing can be proven. It is impossible."));
});

test("chat endpoint softens Godel misuse and bare impossibility claims on done event", async () => {
  const sseBody =
    'data: {"candidates":[{"content":{"parts":[{"text":"By Gödel, this is impossible. It cannot ever be done."}]}}]}\n\n';
  const mockFetch: typeof fetch = async () =>
    new Response(sseBody, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });

  const req = new Request("https://omni.test/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "Can we design a faster sorting strategy?" }),
  });

  const resp = await onRequestPost(
    { request: req, env: { GEMINI_API_KEY: "test-key-not-real" } },
    { fetchFn: mockFetch, sleepFn: async () => {}, attemptTimeoutMs: 5000 }
  );

  const lines = (await resp.text())
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as Record<string, unknown>);
  const done = lines.find((l) => l.type === "done");
  assert.ok(done);
  assert.equal(typeof done.text, "string");
  assert.doesNotMatch(done.text as string, /By Gödel, this is impossible|cannot ever be done/i);
  assert.ok(Array.isArray(done.epistemicFlags));
  assert.ok((done.epistemicFlags as string[]).length >= 2);
});

test("guardEpistemicOutput flags unassumed L0=0 and bare monotonic-from-roots claims while keeping qualified ones", () => {
  const sample = [
    "L0=0 therefore the equilibrium is zero.",
    "Since L0 = 0, the recovery term vanishes.",
    "Assuming L0=0 (not given), therefore the result is conditional on L0.",
    "Given L0=0 in the problem, L0=0 therefore the baseline offset is 0.",
    "From the roots alone, V_n is monotonically decreasing.",
    "The roots guarantee that the solution is monotonically decreasing.",
    "With C1 > 0 and C2 = 0, from the roots V_n is monotonically decreasing.",
    "By the roots alone it is not guaranteed monotonically decreasing.",
  ].join("\n");

  const result = guardEpistemicOutput(sample);
  assert.equal(result.modified, true);
  const lines = result.text.split("\n");

  // Unqualified L0=0 flagged
  assert.match(lines[0], /ASSUMPTION — not given\/confirmed/i);
  assert.match(lines[1], /ASSUMPTION — not given\/confirmed/i);

  // Qualified L0=0 untouched
  assert.equal(lines[2], "Assuming L0=0 (not given), therefore the result is conditional on L0.");
  assert.equal(lines[3], "Given L0=0 in the problem, L0=0 therefore the baseline offset is 0.");

  // Bare monotonic-from-roots flagged (and generic guarantee did NOT clobber the specific rule)
  assert.match(lines[4], /roots alone do not guarantee monotonic behavior/i);
  assert.match(lines[5], /roots alone do not imply monotonic behavior/i);

  // Qualified monotonic statements untouched
  assert.equal(lines[6], "With C1 > 0 and C2 = 0, from the roots V_n is monotonically decreasing.");
  assert.equal(lines[7], "By the roots alone it is not guaranteed monotonically decreasing.");
});

test("guardEpistemicOutput flags 'negative root => non-monotonic' and flawed induction steps without ratio bound", () => {
  const sample = [
    "A negative real root automatically implies the full sequence is non-monotonic.",
    "Since V(k) < V(k-1), 0.005*V(k-1) < 0.10*V(k) holds.",
    "A negative real root does not automatically make the sequence non-monotonic when C1 dominates.",
    "Using the strengthened induction hypothesis 0 < m*V(k-1) <= V(k) < V(k-1), since V(k) < V(k-1), 0.005*V(k-1) < 0.10*V(k) is proved via the ratio bound.",
  ].join("\n");

  const result = guardEpistemicOutput(sample);
  assert.equal(result.modified, true);
  const lines = result.text.split("\n");

  assert.match(lines[0], /does not make the full sequence non-monotonic or oscillating/i);
  assert.match(lines[1], /does NOT prove 0\.005·V\(k-1\) < 0\.10·V\(k\)/i);
  assert.equal(
    lines[2],
    "A negative real root does not automatically make the sequence non-monotonic when C1 dominates."
  );
  assert.equal(
    lines[3],
    "Using the strengthened induction hypothesis 0 < m*V(k-1) <= V(k) < V(k-1), since V(k) < V(k-1), 0.005*V(k-1) < 0.10*V(k) is proved via the ratio bound."
  );
});
