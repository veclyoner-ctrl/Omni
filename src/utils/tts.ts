import type { VoiceLang, VoiceType } from "../types";

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

const ROMAN_URDU_MARKERS =
  /\b(hai|hain|hoon|hun|tha|thi|the|mera|meri|mere|tera|teri|tere|tum|tumhe|tumhein|tumhara|aap|ap|aapka|aapko|kya|kyun|kyu|kaise|kaisa|kaisi|batao|btao|bata|karo|kro|krna|karna|karta|karti|karte|nhi|nahi|nahin|mujhe|mujh|mujhay|mein|main|aur|lekin|magar|bohat|bahut|bht|acha|accha|theek|thik|bhai|yaar|dost|shukriya|salam|pani|paani|kitna|kitni|kitne|kaun|kahaan|kahan|kab|kuch|zyada|ziyada|hota|hoti|hote|gaya|gayi|gaye|raha|rahi|rahe|sakta|sakti|sakte|chahiye|zaroor|madad|samajh|baat|din|raat|subah|shaam|kal|aaj|roz|waqt|ghar|shehar|bazar|bazaar|dukan|yaad|dilana)\b/i;

const ROMAN_URDU_PHONETIC_MAP: Array<[RegExp, string]> = [
  [/\baapka\b/gi, "aap kaa"],
  [/\baapki\b/gi, "aap kee"],
  [/\baapko\b/gi, "aap ko"],
  [/\baapke\b/gi, "aap kay"],
  [/\baap\b/gi, "aap"],
  [/\bhain\b/gi, "hen"],
  [/\bhoon\b/gi, "hoon"],
  [/\bhun\b/gi, "hoon"],
  [/\bhai\b/gi, "hay"],
  [/\bnahin\b/gi, "nahee"],
  [/\bnahi\b/gi, "nahee"],
  [/\bnhi\b/gi, "nahee"],
  [/\bmein\b/gi, "mayn"],
  [/\bmain\b/gi, "mayn"],
  [/\bkya\b/gi, "kyaa"],
  [/\bkyun\b/gi, "kyoon"],
  [/\bkyu\b/gi, "kyoon"],
  [/\bkaise\b/gi, "kay say"],
  [/\bkaisa\b/gi, "kay saa"],
  [/\bkaisi\b/gi, "kay see"],
  [/\bbohat\b/gi, "bahut"],
  [/\bbht\b/gi, "bahut"],
  [/\baccha\b/gi, "achhaa"],
  [/\bacha\b/gi, "achhaa"],
  [/\btheek\b/gi, "theek"],
  [/\bthik\b/gi, "theek"],
  [/\bshukriya\b/gi, "shukriyaa"],
  [/\bmeharbani\b/gi, "meharbaanee"],
  [/\bzaroor\b/gi, "zaroor"],
  [/\bchahiye\b/gi, "chaahi yay"],
  [/\bmujhe\b/gi, "mujhay"],
  [/\bmujh\b/gi, "mujh"],
  [/\btumhein\b/gi, "tumhayn"],
  [/\btumhe\b/gi, "tumhay"],
  [/\btumhara\b/gi, "tumhaaraa"],
  [/\bmera\b/gi, "meraa"],
  [/\bmeri\b/gi, "meree"],
  [/\bmere\b/gi, "meray"],
  [/\bkahan\b/gi, "kahaan"],
  [/\bbatao\b/gi, "bataao"],
  [/\bbtao\b/gi, "bataao"],
  [/\bkaro\b/gi, "karo"],
  [/\bkro\b/gi, "karo"],
  [/\bkrna\b/gi, "karnaa"],
  [/\bkarna\b/gi, "karnaa"],
  [/\bsakte\b/gi, "saktay"],
  [/\bsakti\b/gi, "saktee"],
  [/\bsakta\b/gi, "saktaa"],
  [/\bgaye\b/gi, "gayay"],
  [/\bgayi\b/gi, "gayee"],
  [/\bgaya\b/gi, "gayaa"],
  [/\brahe\b/gi, "rahay"],
  [/\brahi\b/gi, "rahee"],
  [/\braha\b/gi, "rahaa"],
  [/\bzyada\b/gi, "ziyaadaa"],
  [/\bziyada\b/gi, "ziyaadaa"],
  [/\bpaani\b/gi, "paanee"],
  [/\bpani\b/gi, "paanee"],
  [/\bbhai\b/gi, "bhaaee"],
  [/\byaar\b/gi, "yaar"],
  [/\bdost\b/gi, "dost"],
  [/\bkaun\b/gi, "kawn"],
  [/\bkon\b/gi, "kawn"],
  [/\bkitna\b/gi, "kitnaa"],
  [/\bkitni\b/gi, "kitnee"],
  [/\bkitne\b/gi, "kitnay"],
  [/\bsalam\b/gi, "salaam"],
  [/\bsubah\b/gi, "subah"],
  [/\bshaam\b/gi, "shaam"],
  [/\braat\b/gi, "raat"],
  [/\byaad\b/gi, "yaad"],
  [/\bdilana\b/gi, "dilaanaa"],
  [/\blagao\b/gi, "lagaao"],
  [/\bbanao\b/gi, "banaao"],
  [/\bmaloomat\b/gi, "maaloomaat"],
  [/\bwaqt\b/gi, "wakt"],
  [/\bkhushi\b/gi, "khushee"],
  [/\bpar\b/gi, "par"],
  [/\bki\b/gi, "kee"],
  [/\bka\b/gi, "kaa"],
  [/\bke\b/gi, "kay"],
  [/\bse\b/gi, "say"],
  [/\bko\b/gi, "ko"],
  [/\btoh\b/gi, "to"],
  [/\bhi\b/gi, "hee"],
  [/\bbhi\b/gi, "bhee"],
  [/\bpe\b/gi, "pay"],
  [/\bye\b/gi, "yeh"],
  [/\bwo\b/gi, "woh"],
  [/\bja\b/gi, "jaa"],
  [/\baao\b/gi, "aao"],
  [/\bsamajh\b/gi, "samajh"],
  [/\bmadad\b/gi, "maddad"],
];

export function stripMarkdownAndEmoji(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " code block ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_~#>|]+/g, " ")
    // Remove emojis & pictographs so TTS doesn't read emoji names
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isRomanUrduText(text: string): boolean {
  if (!text || /[\u0600-\u06FF\u0900-\u097F]/.test(text)) return false;
  const matches = text.match(new RegExp(ROMAN_URDU_MARKERS.source, "gi")) || [];
  if (matches.length >= 2) return true;
  if (matches.length === 1 && text.trim().split(/\s+/).length <= 5) return true;
  return false;
}

export function normalizeRomanUrduForTts(text: string): string {
  let out = stripMarkdownAndEmoji(text);
  for (const [pattern, replacement] of ROMAN_URDU_PHONETIC_MAP) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, " ").trim();
}

export function detectTtsLanguage(
  text: string,
  preferredLang: VoiceLang = "auto"
): { lang: string; isRomanUrdu: boolean } {
  if (preferredLang === "en-PK") {
    return { lang: "ur-PK", isRomanUrdu: true };
  }
  if (preferredLang !== "auto") {
    return { lang: preferredLang, isRomanUrdu: false };
  }

  // Script-based detection for instant accuracy
  if (/[\u0900-\u097F]/.test(text)) return { lang: "hi-IN", isRomanUrdu: false };
  if (/[\u0980-\u09FF]/.test(text)) return { lang: "bn-BD", isRomanUrdu: false };
  if (/[\u0A00-\u0A7F]/.test(text)) return { lang: "pa-IN", isRomanUrdu: false };
  if (/[\u3040-\u30FF]/.test(text)) return { lang: "ja-JP", isRomanUrdu: false };
  if (/[\uAC00-\uD7AF]/.test(text)) return { lang: "ko-KR", isRomanUrdu: false };
  if (/[\u4E00-\u9FFF]/.test(text)) return { lang: "zh-CN", isRomanUrdu: false };
  if (/[\u0400-\u04FF]/.test(text)) return { lang: "ru-RU", isRomanUrdu: false };
  if (/[\u0600-\u06FF]/.test(text)) {
    // Distinguish Urdu/Sindhi/Pashto vs Persian vs Arabic
    if (/[ٹڈڑںےۓہھ]/.test(text)) return { lang: "ur-PK", isRomanUrdu: false };
    if (/[پچژگ]/.test(text) && !/[ٹڈڑںے]/.test(text)) return { lang: "fa-IR", isRomanUrdu: false };
    return { lang: "ar-SA", isRomanUrdu: false };
  }
  if (/[ğşıİĞŞ]/.test(text)) return { lang: "tr-TR", isRomanUrdu: false };
  if (isRomanUrduText(text)) return { lang: "ur-PK", isRomanUrdu: true };
  if (/[áéíóúñ¿¡]/i.test(text)) return { lang: "es-ES", isRomanUrdu: false };
  if (/[àâçéèêëîïôùûüÿœ]/i.test(text)) return { lang: "fr-FR", isRomanUrdu: false };
  if (/[äöüß]/i.test(text)) return { lang: "de-DE", isRomanUrdu: false };
  return { lang: "en-US", isRomanUrdu: false };
}

export function getVoicePreset(
  voiceType: VoiceType,
  baseRate = 1.0
): { pitch: number; rate: number } {
  const safeBase = Math.min(1.6, Math.max(0.6, Number(baseRate) || 1.0));
  switch (voiceType) {
    case "child":
      return { pitch: 1.38, rate: Math.min(1.45, Number((safeBase * 0.92).toFixed(2))) };
    case "woman":
      return { pitch: 1.12, rate: Number(safeBase.toFixed(2)) };
    case "man":
      return { pitch: 0.82, rate: Number((safeBase * 0.96).toFixed(2)) };
    case "default":
    default:
      return { pitch: 1.0, rate: Number(safeBase.toFixed(2)) };
  }
}

const FEMALE_HINT =
  /\b(female|woman|girl|samantha|victoria|zira|karen|moira|tessa|fiona|veena|lekha|priya|aditi|heera|uzma|saima|aria|jenny|ava|emma|sofia|amelie|anna|katya|milena|kyoko|yuna|susan|hazel|libby|sonia|natasha)\b/i;

const MALE_HINT =
  /\b(male|man|boy|daniel|david|alex|fred|rishi|asad|salman|mark|george|ryan|guy|andrew|brian|christopher|eric|liam|thomas|oliver|pablo|jorge|yuri|otoya|reed|aaron)\b/i;

export function selectBestVoice<T extends SpeechVoiceLike>(
  voices: T[],
  targetLang: string,
  voiceType: VoiceType,
  isRomanUrdu = false
): T | null {
  if (!voices.length) return null;
  const norm = (s: string) => s.toLowerCase().replace(/_/g, "-");
  const target = norm(targetLang);
  const prefix = target.split("-")[0];

  // Candidate language priority list (especially for Roman Urdu when ur-PK isn't installed)
  const langOrder = isRomanUrdu
    ? ["ur-pk", "ur", "hi-in", "hi", "en-in", "en-pk", "en-gb", "en-us", "en"]
    : [target, prefix, ...(prefix === "ur" ? ["hi-in", "hi"] : []), "en-us", "en"];

  const scoreVoice = (v: T): number => {
    const vl = norm(v.lang);
    let langScore = 0;
    for (let i = 0; i < langOrder.length; i++) {
      const want = langOrder[i];
      if (vl === want || vl.startsWith(want + "-") || (want.length === 2 && vl.startsWith(want))) {
        langScore = (langOrder.length - i) * 100;
        break;
      }
    }
    if (langScore === 0) return -1;

    let genderScore = 0;
    if (voiceType === "woman" || voiceType === "child") {
      if (FEMALE_HINT.test(v.name)) genderScore = 25;
      else if (MALE_HINT.test(v.name)) genderScore = -15;
    } else if (voiceType === "man") {
      if (MALE_HINT.test(v.name)) genderScore = 25;
      else if (FEMALE_HINT.test(v.name)) genderScore = -15;
    }
    const localBonus = v.localService ? 5 : 0;
    const defaultBonus = v.default ? 2 : 0;
    return langScore + genderScore + localBonus + defaultBonus;
  };

  let best: T | null = null;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreVoice(v);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best ?? voices[0];
}

export function prepareTextForSpeech(
  rawText: string,
  preferredLang: VoiceLang = "auto"
): { text: string; lang: string; isRomanUrdu: boolean } {
  const cleaned = stripMarkdownAndEmoji(rawText).slice(0, 1200);
  const { lang, isRomanUrdu } = detectTtsLanguage(cleaned, preferredLang);
  return {
    text: cleaned,
    lang,
    isRomanUrdu,
  };
}

export function speakOmniText(
  rawText: string,
  options: {
    voiceLang: VoiceLang;
    voiceType: VoiceType;
    voiceRate?: number;
    onEnd?: () => void;
    onError?: () => void;
  }
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    options.onError?.();
    return false;
  }
  const { text, lang, isRomanUrdu } = prepareTextForSpeech(rawText, options.voiceLang);
  if (!text) {
    options.onEnd?.();
    return false;
  }

  window.speechSynthesis.cancel();
  const voices = window.speechSynthesis.getVoices();
  const picked = selectBestVoice(voices, lang, options.voiceType, isRomanUrdu);

  const hasUrduVoice = Boolean(
    picked && picked.lang.toLowerCase().replace(/_/g, "-").startsWith("ur")
  );
  // If Roman Urdu and no native Urdu voice is installed, normalize spelling for clearer TTS reading
  const spokenText = isRomanUrdu && !hasUrduVoice ? normalizeRomanUrduForTts(text) : text;

  const utter = new SpeechSynthesisUtterance(spokenText);
  if (picked) {
    utter.voice = picked;
    utter.lang = picked.lang;
  } else {
    utter.lang = lang;
  }

  const preset = getVoicePreset(options.voiceType, options.voiceRate ?? 1.0);
  utter.pitch = preset.pitch;
  utter.rate = preset.rate;
  utter.onend = () => options.onEnd?.();
  utter.onerror = () => options.onError?.();
  window.speechSynthesis.speak(utter);
  return true;
}

export function stopOmniSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
