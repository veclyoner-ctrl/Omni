import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildSystemInstruction,
  detectExplicitLanguageRequest,
  detectLanguageDirective,
} from "./systemPrompt.ts";

describe("explicit language/script requests", () => {
  it("treats 'Roman Urdu nahi, Urdu ma likho' as Urdu script", () => {
    const prompt = "Roman Urdu nahi kha mana kha Urdu ma likho";
    assert.equal(detectExplicitLanguageRequest(prompt), "urdu");
    const directive = detectLanguageDirective(prompt);
    assert.match(directive, /Urdu script \(اردو\), NOT Roman Urdu/);
    assert.match(directive, /NO system restriction/);
    assert.doesNotMatch(directive, /strictly in Roman Urdu/);
  });
  it("honors Urdu, Roman Urdu and English requests", () => {
    assert.equal(detectExplicitLanguageRequest("Urdu mein likho"), "urdu");
    assert.equal(detectExplicitLanguageRequest("Roman Urdu mein likho"), "roman-urdu");
    assert.equal(detectExplicitLanguageRequest("English mein likho"), "english");
    assert.match(detectLanguageDirective("Roman Urdu mein likho"), /Roman Urdu \(Latin alphabet\)/);
    assert.match(detectLanguageDirective("English mein likho"), /English ONLY/);
  });
  it("system prompt forbids the Roman-Urdu-only restriction excuse", () => {
    const sys = buildSystemInstruction("", "", "Roman Urdu nahi, Urdu ma likho");
    assert.match(sys, /NO system restriction\/pabandi limiting you to Roman Urdu/);
    assert.match(sys, /'Urdu ma likho' or 'Roman Urdu nahi' means Urdu script/);
    assert.doesNotMatch(sys, /sirf Roman Urdu mein hi likh sakta/);
  });
});
