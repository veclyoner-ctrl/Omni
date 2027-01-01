import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { detectRequestedVoiceLanguage, detectVoiceCallLanguage, resolveInitialVoiceCallLanguage, voiceCallLanguageOption } from "./voiceLanguage.ts";

test("all languages map internally to recognition locales", () => {
  assert.equal(voiceCallLanguageOption("ur").recognitionLang, "ur-PK");
  assert.equal(voiceCallLanguageOption("hi").recognitionLang, "hi-IN");
  assert.equal(voiceCallLanguageOption("ar").recognitionLang, "ar-SA");
  assert.equal(voiceCallLanguageOption("en").recognitionLang, "en-US");
  assert.equal(voiceCallLanguageOption("ja").recognitionLang, "ja-JP");
  assert.equal(voiceCallLanguageOption("zh").recognitionLang, "zh-CN");
  assert.equal(resolveInitialVoiceCallLanguage(null, "auto", "auto"), "ur");
});

test("detects requested and spoken language", () => {
  assert.equal(detectRequestedVoiceLanguage("mujh se Hindi mein baat karo"), "hi");
  assert.equal(detectRequestedVoiceLanguage("Roman Urdu mein jawab do"), "roman-urdu");
  assert.equal(detectRequestedVoiceLanguage("Urdu ma likho"), "ur");
  assert.equal(detectRequestedVoiceLanguage("Arabic mein bolo"), "ar");
  assert.equal(detectRequestedVoiceLanguage("Chinese mein baat karo"), "zh");
  assert.equal(detectVoiceCallLanguage("kya haal hai, batao"), "roman-urdu");
  assert.equal(detectVoiceCallLanguage("hello there"), "en"); assert.equal(detectVoiceCallLanguage("hello assalamu alaikum"), "roman-urdu"); assert.equal(detectVoiceCallLanguage("assalamu alaikum"), "roman-urdu");
  assert.equal(detectVoiceCallLanguage("こんにちは"), "ja");
  assert.equal(detectVoiceCallLanguage("你好世界"), "zh");
});

test("call screen shows no language pills or language text", () => {
  const ui = readFileSync("src/components/VoiceCallModal.tsx", "utf8");
  assert.equal(ui.includes("VOICE_CALL_LANGUAGES"), false);
  assert.equal(ui.includes("Speak in Urdu"), false);
});
