import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseDiagramBlock } from "../components/DiagramCard.tsx";

function runStudyCardTests() {
  const cfSource = fs.readFileSync(path.resolve("functions/api/chat.ts"), "utf8");
  const serverSource = fs.readFileSync(path.resolve("server.ts"), "utf8");

  const requiredPromptMarkers = [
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
    "EVERY OTHER TOPIC",
  ];

  for (const marker of requiredPromptMarkers) {
    assert.ok(
      cfSource.includes(marker),
      `functions/api/chat.ts missing study-card prompt marker: ${marker}`
    );
    assert.ok(
      serverSource.includes(marker),
      `server.ts missing study-card prompt marker: ${marker}`
    );
  }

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
