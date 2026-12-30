import assert from "node:assert/strict";
import test from "node:test";
import {
  detectVoiceCallLanguage,
  resolveInitialVoiceCallLanguage,
  voiceCallLanguageOption,
} from "./voiceLanguage.ts";

test("voice call language switch maps to recognition locales", () => {
  assert.equal(voiceCallLanguageOption("en").recognitionLang, "en-US");
  assert.equal(voiceCallLanguageOption("ja").recognitionLang, "ja-JP");
  assert.equal(voiceCallLanguageOption("zh").recognitionLang, "zh-CN");
});

test("stored call language wins over settings, settings beat English default", () => {
  assert.equal(resolveInitialVoiceCallLanguage("zh", "ja-JP", "Japanese"), "zh");
  assert.equal(resolveInitialVoiceCallLanguage(null, "auto", "Japanese (\u65e5\u672c\u8a9e)"), "ja");
  assert.equal(resolveInitialVoiceCallLanguage(null, "zh-CN", "auto"), "zh");
  assert.equal(resolveInitialVoiceCallLanguage(null, "auto", "auto"), "en");
});

test("detects the spoken language from the transcript script", () => {
  assert.equal(detectVoiceCallLanguage("\u3053\u3093\u306b\u3061\u306f"), "ja");
  assert.equal(detectVoiceCallLanguage("\u4f60\u597d\u4e16\u754c"), "zh");
  assert.equal(detectVoiceCallLanguage("hello there"), "en");
  assert.equal(detectVoiceCallLanguage("123"), null);
});
