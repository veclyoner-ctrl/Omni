import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  OMNI_BRAIN_CATEGORIES,
  OMNI_BRAIN_TOOLS,
  getOmniBrainStats,
  getToolById,
  matchToolByIntent,
  searchOmniBrainTools,
} from "./omniBrain.ts";

describe("Omni Brain 100-tool registry", () => {
  it("contains EXACTLY 100 distinct tools", () => {
    assert.equal(OMNI_BRAIN_TOOLS.length, 100, `Expected 100 tools, found ${OMNI_BRAIN_TOOLS.length}`);
    const ids = new Set(OMNI_BRAIN_TOOLS.map((t) => t.id));
    assert.equal(ids.size, 100, "Tool IDs must be unique");
    const names = new Set(OMNI_BRAIN_TOOLS.map((t) => t.name.toLowerCase()));
    assert.equal(names.size, 100, "Tool names must be unique");
  });

  it("populates all required metadata and non-dead execution modes", () => {
    const allowedModes = new Set([
      "chat",
      "image_create",
      "image_edit",
      "video_studio",
      "tts",
      "local_utility",
    ]);
    for (const tool of OMNI_BRAIN_TOOLS) {
      assert.ok(tool.id.trim().length > 2);
      assert.ok(tool.name.trim().length > 2);
      assert.ok(OMNI_BRAIN_CATEGORIES.includes(tool.category));
      assert.ok(tool.description.trim().length > 10);
      assert.ok(tool.inputHint.trim().length > 5);
      assert.ok(tool.examplePrompt.trim().length > 5);
      assert.ok(typeof tool.creditCost === "number" && tool.creditCost >= 0);
      assert.ok(allowedModes.has(tool.executionMode));
      assert.ok(tool.systemPromptAddon.trim().length > 10);
      assert.ok(tool.keywords.length >= 1);
      if (tool.executionMode === "local_utility" || tool.executionMode === "video_studio") {
        assert.ok(tool.localTab, `Tool ${tool.id} must define localTab`);
      }
    }
  });

  it("computes live stats matching the registry", () => {
    const stats = getOmniBrainStats();
    assert.equal(stats.totalTools, 100);
    assert.equal(stats.categoryCount, OMNI_BRAIN_CATEGORIES.length);
    const sum = Object.values(stats.byCategory).reduce((a, b) => a + b, 0);
    assert.equal(sum, 100);
    assert.ok(stats.byExecutionMode.chat > 0);
    assert.ok(stats.byExecutionMode.image_create > 0);
    assert.ok(stats.byExecutionMode.image_edit > 0);
    assert.ok(stats.byExecutionMode.video_studio > 0);
    assert.ok(stats.byExecutionMode.tts > 0);
    assert.ok(stats.byExecutionMode.local_utility > 0);
  });

  it("filters accurately by search query and category", () => {
    const all = searchOmniBrainTools("", "All");
    assert.equal(all.length, 100);
    const zakat = searchOmniBrainTools("zakat", "Math & Calculators");
    assert.ok(zakat.some((t) => t.id === "calc-zakat"));
    const videoTools = searchOmniBrainTools("", "Video Creation & Editing");
    assert.ok(videoTools.length >= 5);
  });

  it("routes intent matching to relevant Brain tools", () => {
    assert.equal(matchToolByIntent("remove background from my photo", true)?.id, "img-edit-bg");
    assert.equal(matchToolByIntent("blur video background please", false, true)?.id, "vid-studio-bg");
    assert.equal(matchToolByIntent("write a python unit test suite")?.id, "code-tests");
    assert.equal(matchToolByIntent("build a zakat calculation")?.id, "calc-zakat");
    assert.equal(getToolById("vid-studio-bg")?.executionMode, "video_studio");
  });
});
