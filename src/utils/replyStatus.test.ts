import assert from "node:assert/strict";
import {
  classifyReplyStatus,
  createInitialReplyStatus,
  getStatusDisplayFromText,
  getStatusEmoji,
  getStatusLabel,
  transitionReplyStatus,
} from "./replyStatus.ts";

function runReplyStatusTests() {
  // 1. Lookup / current / local / factual questions -> Searching...
  assert.equal(classifyReplyStatus("What is the weather in Lahore today?"), "searching");
  assert.equal(classifyReplyStatus("Who won the cricket match latest score"), "searching");
  assert.equal(classifyReplyStatus("Sadiqabad mein mobile market kahan hai?"), "searching");
  assert.equal(classifyReplyStatus("Aaj ka gold rate kya hai"), "searching");
  assert.equal(classifyReplyStatus("Best restaurants near me"), "searching");
  assert.equal(classifyReplyStatus("Dollar rate in Pakistan 2026"), "searching");

  // 2. Writing / drafting / coding / translation -> Writing your reply...
  assert.equal(classifyReplyStatus("Write an email to my teacher for sick leave"), "writing");
  assert.equal(classifyReplyStatus("Write Python code for binary search"), "writing");
  assert.equal(classifyReplyStatus("Draft a proposal for a coffee shop"), "writing");
  assert.equal(classifyReplyStatus("Translate this paragraph into Urdu"), "writing");
  assert.equal(classifyReplyStatus("Summarize the water cycle cleanly"), "writing");

  // 3. Reasoning / general / study / attachments -> Thinking...
  assert.equal(classifyReplyStatus("Explain photosynthesis in biology for class 10"), "thinking");
  assert.equal(classifyReplyStatus("Why is the sky blue?"), "thinking");
  assert.equal(classifyReplyStatus("Assalam o Alaikum kaise ho?"), "thinking");
  assert.equal(classifyReplyStatus("What is the weather in Lahore today?", true), "thinking");

  // 4. Emoji + display mapping
  assert.equal(getStatusLabel("searching"), "Searching...");
  assert.equal(getStatusEmoji("searching"), "🔍");
  assert.equal(getStatusLabel("thinking"), "Thinking...");
  assert.equal(getStatusEmoji("thinking"), "💭");
  assert.equal(getStatusLabel("writing"), "Writing your reply...");
  assert.equal(getStatusEmoji("writing"), "✍️");
  assert.equal(getStatusLabel("almost_ready"), "Almost ready...");
  assert.equal(getStatusEmoji("almost_ready"), "✨");

  assert.deepEqual(getStatusDisplayFromText("Searching..."), {
    phase: "searching",
    emoji: "🔍",
    text: "Searching...",
  });
  assert.deepEqual(getStatusDisplayFromText("Thinking..."), {
    phase: "thinking",
    emoji: "💭",
    text: "Thinking...",
  });
  assert.deepEqual(getStatusDisplayFromText("Writing your reply..."), {
    phase: "writing",
    emoji: "✍️",
    text: "Writing your reply...",
  });
  assert.deepEqual(getStatusDisplayFromText("Almost ready..."), {
    phase: "almost_ready",
    emoji: "✨",
    text: "Almost ready...",
  });
  assert.equal(getStatusDisplayFromText(""), null);

  // 5. Forward-only state transitions & clean clearing
  const initialSearch = createInitialReplyStatus("Sadiqabad mein mobile market kahan hai?");
  assert.deepEqual(initialSearch, { phase: "searching", text: "Searching..." });

  // Server "Thinking..." should not overwrite or regress once "almost_ready" is reached
  const almostReady = transitionReplyStatus(initialSearch, {
    type: "server_status",
    text: "Almost ready...",
  });
  assert.deepEqual(almostReady, { phase: "almost_ready", text: "Almost ready..." });

  const noRegression = transitionReplyStatus(almostReady, {
    type: "server_status",
    text: "Searching...",
  });
  assert.deepEqual(noRegression, { phase: "almost_ready", text: "Almost ready..." });

  const clearedByFirstChunk = transitionReplyStatus(almostReady, { type: "first_chunk" });
  assert.deepEqual(clearedByFirstChunk, { phase: "done", text: "" });

  // After done, server_status cannot resurrect status banner
  const staysDone = transitionReplyStatus(clearedByFirstChunk, {
    type: "server_status",
    text: "Almost ready...",
  });
  assert.deepEqual(staysDone, { phase: "done", text: "" });

  // Error path clears cleanly
  const initialThinking = createInitialReplyStatus("Explain reproduction in biology");
  const clearedByError = transitionReplyStatus(initialThinking, { type: "error" });
  assert.deepEqual(clearedByError, { phase: "error", text: "" });

  // 6. Image generation starts with Creating image... and surfaces auto-retry updates
  const initialImg = createInitialReplyStatus("16:9 poster: pahad park neeli nehar");
  assert.deepEqual(initialImg, { phase: "thinking", text: "Creating image..." });
  const retryingImg = transitionReplyStatus(initialImg, {
    type: "server_status",
    text: "Creating image… trying another model…",
  });
  assert.deepEqual(retryingImg, {
    phase: "thinking",
    text: "Creating image… trying another model…",
  });
  const backupImg = transitionReplyStatus(retryingImg, {
    type: "server_status",
    text: "Trying backup image engine...",
  });
  assert.deepEqual(backupImg, {
    phase: "thinking",
    text: "Trying backup image engine...",
  });
  assert.deepEqual(getStatusDisplayFromText(retryingImg.text), {
    phase: "thinking",
    emoji: "🎨",
    text: "Creating image… trying another model…",
  });

  console.log("ALL REPLY STATUS TESTS PASSED!");
}

runReplyStatusTests();
