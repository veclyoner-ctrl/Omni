export type VoiceCallLanguage = "en" | "ja" | "zh";

export const VOICE_CALL_LANGUAGES: Array<{
  code: VoiceCallLanguage;
  label: string;
  recognitionLang: "en-US" | "ja-JP" | "zh-CN";
  languageName: string;
  preferenceLabel: string;
}> = [
  { code: "en", label: "English", recognitionLang: "en-US", languageName: "English", preferenceLabel: "English" },
  { code: "ja", label: "\u65e5\u672c\u8a9e", recognitionLang: "ja-JP", languageName: "Japanese", preferenceLabel: "Japanese (\u65e5\u672c\u8a9e)" },
  { code: "zh", label: "\u4e2d\u6587", recognitionLang: "zh-CN", languageName: "Chinese (Simplified)", preferenceLabel: "Chinese (\u4e2d\u6587)" },
];

export function voiceCallLanguageOption(code: VoiceCallLanguage) {
  return VOICE_CALL_LANGUAGES.find((option) => option.code === code) || VOICE_CALL_LANGUAGES[0];
}

function asVoiceCallLanguage(value?: string | null): VoiceCallLanguage | null {
  const normalized = (value || "").trim().toLowerCase();
  if (!normalized || normalized === "auto") return null;
  if (normalized === "en" || normalized.startsWith("en-") || normalized.startsWith("english")) return "en";
  if (normalized === "ja" || normalized.startsWith("ja-") || normalized.startsWith("japanese") || normalized.includes("\u65e5\u672c\u8a9e")) return "ja";
  if (normalized === "zh" || normalized.startsWith("zh-") || normalized.startsWith("chinese") || normalized.includes("\u4e2d\u6587")) return "zh";
  return null;
}

/**
 * The language the user explicitly picked for the call wins, then their
 * saved voice/reply-language settings. Speech recognition is single-
 * language per session in browsers, so this must never silently fall
 * back to English for a Japanese/Chinese speaker.
 */
export function resolveInitialVoiceCallLanguage(
  stored?: string | null,
  voiceLang?: string | null,
  languagePreference?: string | null,
): VoiceCallLanguage {
  return (
    asVoiceCallLanguage(stored) ||
    asVoiceCallLanguage(voiceLang) ||
    asVoiceCallLanguage(languagePreference) ||
    "en"
  );
}

/** Script-based check so a reply is always spoken in the user's language. */
export function detectVoiceCallLanguage(text: string): VoiceCallLanguage | null {
  if (/[\u3040-\u30ff\u31f0-\u31ff]/.test(text)) return "ja";
  if (/[\u3400-\u4dbf\u4e00-\u9fff]/.test(text)) return "zh";
  if (/[A-Za-z]/.test(text)) return "en";
  return null;
}
