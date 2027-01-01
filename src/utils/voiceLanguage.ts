export type VoiceCallLanguage = "ur" | "roman-urdu" | "hi" | "ar" | "pa" | "saraiki" | "en" | "ja" | "zh";

// Internal only: languages are never shown as buttons on the call screen.
// Omni detects the user's language itself and replies in that language.
export const VOICE_CALL_LANGUAGES: Array<{
  code: VoiceCallLanguage;
  label: string;
  recognitionLang: "ur-PK" | "hi-IN" | "ar-SA" | "pa-PK" | "en-US" | "ja-JP" | "zh-CN";
  languageName: string;
  preferenceLabel: string;
}> = [
  { code: "ur", label: "Urdu", recognitionLang: "ur-PK", languageName: "Urdu", preferenceLabel: "Urdu (اردو)" },
  { code: "roman-urdu", label: "Roman Urdu", recognitionLang: "ur-PK", languageName: "Roman Urdu", preferenceLabel: "Roman Urdu" },
  { code: "hi", label: "Hindi", recognitionLang: "hi-IN", languageName: "Hindi", preferenceLabel: "Hindi (हिन्दी)" },
  { code: "ar", label: "Arabic", recognitionLang: "ar-SA", languageName: "Arabic", preferenceLabel: "Arabic (العربية)" },
  { code: "pa", label: "Punjabi", recognitionLang: "pa-PK", languageName: "Punjabi", preferenceLabel: "Punjabi" },
  { code: "saraiki", label: "Saraiki", recognitionLang: "ur-PK", languageName: "Saraiki", preferenceLabel: "Saraiki" },
  { code: "en", label: "English", recognitionLang: "en-US", languageName: "English", preferenceLabel: "English" },
  { code: "ja", label: "Japanese", recognitionLang: "ja-JP", languageName: "Japanese", preferenceLabel: "Japanese" },
  { code: "zh", label: "Chinese", recognitionLang: "zh-CN", languageName: "Chinese (Simplified)", preferenceLabel: "Chinese" },
];

export function voiceCallLanguageOption(code: VoiceCallLanguage) {
  return VOICE_CALL_LANGUAGES.find((o) => o.code === code) || VOICE_CALL_LANGUAGES[0];
}

function asVoiceCallLanguage(value?: string | null): VoiceCallLanguage | null {
  const n = (value || "").trim().toLowerCase();
  if (!n || n === "auto") return null;
  if (n.includes("roman urdu")) return "roman-urdu";
  if (n === "ur" || n.startsWith("ur-") || n.startsWith("urdu") || n.includes("اردو")) return "ur";
  if (n === "hi" || n.startsWith("hi-") || n.startsWith("hindi") || n.includes("हिन्दी")) return "hi";
  if (n === "ar" || n.startsWith("ar-") || n.startsWith("arabic") || n.includes("العربية")) return "ar";
  if (n.includes("saraiki") || n.includes("سرائیکی")) return "saraiki";
  if (n === "pa" || n.startsWith("pa-") || n.startsWith("punjabi") || n.startsWith("panjabi")) return "pa";
  if (n === "en" || n.startsWith("en-") || n.startsWith("english")) return "en";
  if (n === "ja" || n.startsWith("ja-") || n.startsWith("japanese")) return "ja";
  if (n === "zh" || n.startsWith("zh-") || n.startsWith("chinese")) return "zh";
  return null;
}

export function resolveInitialVoiceCallLanguage(
  stored?: string | null,
  voiceLang?: string | null,
  languagePreference?: string | null,
): VoiceCallLanguage {
  return asVoiceCallLanguage(stored) || asVoiceCallLanguage(voiceLang) || asVoiceCallLanguage(languagePreference) || "ur";
}

const REQUESTED: Array<[RegExp, VoiceCallLanguage]> = [
  [/roman urdu (mein|main|ma|me|men)/, "roman-urdu"],
  [/(urdu|اردو) (mein|main|ma|me|men)/, "ur"],
  [/(hindi|हिन्दी|हिंदी) (mein|main|ma|me|men)/, "hi"],
  [/(arabic|arabi|العربية) (mein|main|ma|me|men)/, "ar"],
  [/saraiki (mein|main|ma|me|men)/, "saraiki"],
  [/(punjabi|panjabi) (mein|main|ma|me|men)/, "pa"],
  [/english (mein|main|ma|me|men)/, "en"],
  [/(chinese|chini) (mein|main|ma|me|men)/, "zh"],
  [/japanese (mein|main|ma|me|men)/, "ja"],
  [/(speak|talk|reply|answer) in roman urdu/, "roman-urdu"],
  [/(speak|talk|reply|answer) in urdu/, "ur"],
  [/(speak|talk|reply|answer) in hindi/, "hi"],
  [/(speak|talk|reply|answer) in arabic/, "ar"],
  [/(speak|talk|reply|answer) in english/, "en"],
  [/(speak|talk|reply|answer) in chinese/, "zh"],
  [/(speak|talk|reply|answer) in japanese/, "ja"],
];

export function detectRequestedVoiceLanguage(text: string): VoiceCallLanguage | null {
  const t = (text || "").toLowerCase();
  for (const [re, code] of REQUESTED) if (re.test(t)) return code;
  return null;
}

export function detectVoiceCallLanguage(text: string): VoiceCallLanguage | null {
  const requested = detectRequestedVoiceLanguage(text);
  if (requested) return requested;
  if (/[\u3040-\u30ff]/.test(text)) return "ja";
  if (/[\u0900-\u097f]/.test(text)) return "hi";
  if (/[\u0a00-\u0a7f]/.test(text)) return "pa";
  if (/[\u0600-\u06ff]/.test(text)) return "ur";
  if (/[\u3400-\u9fff]/.test(text)) return "zh";
  const t = text.toLowerCase();
  if (/(assalam|salam|salaam|alaikum|alaikam|shukriya|kya|hai|mein|mujh|aap|kaise|batao|karo|nahi|chahiye|haal|theek|acha|bolo|sunao|ji|haan|nahin|bataiye|madad)/.test(t)) return "roman-urdu";
  if (/[A-Za-z]/.test(text)) return "en";
  return null;
}
