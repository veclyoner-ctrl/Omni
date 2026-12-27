import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseDiagramBlock } from "../components/DiagramCard.tsx";

import { buildSystemInstruction } from "./systemPrompt.ts";

function runStudyCardTests() {
  const sharedPromptSource = fs.readFileSync(path.resolve("src/utils/systemPrompt.ts"), "utf8");
  const cfSource = fs.readFileSync(path.resolve("functions/api/chat.ts"), "utf8");
  const serverSource = fs.readFileSync(path.resolve("server.ts"), "utf8");

  assert.match(
    cfSource,
    /from\s+["']\.\.\/\.\.\/src\/utils\/systemPrompt\.ts["']/,
    "functions/api/chat.ts must import shared systemPrompt.ts"
  );
  assert.match(
    serverSource,
    /from\s+["']\.\/src\/utils\/systemPrompt\.ts["']/,
    "server.ts must import shared systemPrompt.ts"
  );
  assert.doesNotMatch(
    cfSource,
    /function\s+buildSystemInstruction/,
    "functions/api/chat.ts must not duplicate buildSystemInstruction"
  );
  assert.doesNotMatch(
    serverSource,
    /function\s+buildSystemInstruction/,
    "server.ts must not duplicate buildSystemInstruction"
  );

  const studyPrompt = buildSystemInstruction("Student", "", "Photosynthesis Class 9 Biology");
  const generalPrompt = buildSystemInstruction("Student", "", "What is inflation?");

  const studyMarkers = [
    "STUDY & EDUCATIONAL TOPICS",
    "Key Definitions (English)",
    "Process / Steps",
    "Examples",
    "Important Points & Exam Tips",
    "Short Questions",
    "Long Questions",
    "### MCQs",
    "MCQ Answer Key:",
    "Mini Test",
    "Test Answer Key:",
    "Quick Revision:",
    "```diagram",
    "+---+",
    "=====",
    "*****",
    "-----",
  ];

  const normalizedPromptSource = sharedPromptSource.replace(/\\`/g, "`");

  for (const marker of studyMarkers) {
    assert.ok(
      normalizedPromptSource.includes(marker),
      `src/utils/systemPrompt.ts missing study-card prompt marker: ${marker}`
    );
    assert.ok(
      studyPrompt.includes(marker),
      `buildSystemInstruction study output missing study-card marker: ${marker}`
    );
  }
  assert.ok(
    normalizedPromptSource.includes("EVERY OTHER TOPIC") && generalPrompt.includes("EVERY OTHER TOPIC"),
    "General prompt must include EVERY OTHER TOPIC rule"
  );

  // Voice Note Answer Setting Tests (Every topic, proportional length, boxed card, tts unchanged)
  const voiceNotePrompt = buildSystemInstruction("Student", "", "Explain photosynthesis", { isVoiceNote: true });
  assert.match(voiceNotePrompt, /Voice-note & Transcribed Question Rule/i);
  assert.match(voiceNotePrompt, /Math, Science, Biology/i);
  assert.match(voiceNotePrompt, /Proportional Answer Length/i);
  assert.match(voiceNotePrompt, /ChatGPT-Style Boxed Card Look/i);

  // Small math and biology voice-note questions are answerable without login wall or image timer
  const mathVoicePrompt = buildSystemInstruction("Ali", "", "What is 15 times 4?", { isVoiceNote: true });
  const bioVoicePrompt = buildSystemInstruction("Sara", "", "What is a cell?", { isVoiceNote: true });
  assert.ok(mathVoicePrompt.includes("Voice-note & Transcribed Question Rule"));
  assert.ok(bioVoicePrompt.includes("Voice-note & Transcribed Question Rule"));

  // Verify exact documented ```diagram syntax parses cleanly in DiagramCard
  const cycleBlock = [
    "Title: Reproduction Cycle in Plants",
    "Type: cycle",
    "Pollination -> Fertilization -> Seed Formation -> Germination",
  ].join("\n");
  const parsedCycle = parseDiagramBlock(cycleBlock, false);
  assert.equal(parsedCycle.title, "Reproduction Cycle in Plants");
  assert.equal(parsedCycle.kind, "cycle");
  assert.equal(parsedCycle.tracks.length, 1);
  assert.deepEqual(
    parsedCycle.tracks[0].steps.map((s) => s.label),
    ["Pollination", "Fertilization", "Seed Formation", "Germination"]
  );

  const compareBlock = [
    "Title: Asexual vs Sexual Reproduction",
    "Type: compare",
    "Asexual: Single Parent -> Mitosis -> Identical Offspring",
    "Sexual: Two Parents -> Gametes -> Fertilization -> Genetic Variation",
  ].join("\n");
  const parsedCompare = parseDiagramBlock(compareBlock, false);
  assert.equal(parsedCompare.kind, "compare");
  assert.equal(parsedCompare.tracks.length, 2);
  assert.equal(parsedCompare.tracks[0].trackLabel, "Asexual");
  assert.equal(parsedCompare.tracks[1].trackLabel, "Sexual");
  assert.equal(parsedCompare.tracks[1].steps.length, 4);

  // Streaming resilience: incomplete last line/arrow does not emit empty/broken nodes
  const partialStreaming = [
    "Title: Cell Division",
    "Type: flow",
    "Interphase -> Mitosis -> ",
  ].join("\n");
  const parsedStreaming = parseDiagramBlock(partialStreaming, true);
  assert.equal(parsedStreaming.tracks.length, 1);
  assert.deepEqual(
    parsedStreaming.tracks[0].steps.map((s) => s.label),
    ["Interphase", "Mitosis"]
  );

  console.log("ALL STUDY CARD & DIAGRAM PARITY TESTS PASSED!");
}

runStudyCardTests();
