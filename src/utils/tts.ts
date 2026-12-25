import type { VoiceLang, VoiceType } from "../types";

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

const ROMAN_URDU_MARKERS =
  /\b(mene|mje|mjhe|mujhy|krni|krna|krne|kru|krun|kroon|krte|krti|konsa|konsi|sahi|hy|hai|hain|hoon|hun|tha|thi|the|mera|meri|mere|tera|teri|tere|tum|tumhe|tumhein|tumhara|aap|ap|aapka|aapko|kya|kiya|kyun|kyu|kaise|kaisa|kaisi|batao|btao|bata|karo|kro|karna|karta|karti|karte|nhi|nahi|nahin|mujhe|mujh|mujhay|mein|aur|lekin|magar|bohat|bahut|bht|acha|accha|theek|thik|bhai|yaar|dost|shukriya|salam|pani|paani|kitna|kitni|kitne|kaun|kahaan|kahan|kuch|zyada|ziyada|hota|hoti|hote|gaya|gayi|gaye|raha|rahi|rahe|sakta|sakti|sakte|chahiye|zaroor|madad|samajh|baat|din|raat|subah|shaam|kal|aaj|roz|waqt|wakt|baje|behtareen|tariqa|tareeqa|ghar|shehar|bazar|bazaar|dukan|yaad|dilana|apna|apni|apne|hoga|hogi|honge)\b/i;

const ROMAN_URDU_SOFT_MARKERS =
  /\b(main|me|pr|par|sy|se|h|ko|ka|ki|ke|pe|ye|yeh|wo|woh|ab|kab|phir|sab|hm|hum)\b/i;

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
  [/\bhy\b/gi, "hay"],
  [/\bnahin\b/gi, "nahee"],
  [/\bnahi\b/gi, "nahee"],
  [/\bnhi\b/gi, "nahee"],
  [/\bmein\b/gi, "mayn"],
  [/\bmain\b/gi, "mayn"],
  [/\bmene\b/gi, "maynay"],
  [/\bkya\b/gi, "kyaa"],
  [/\bkiya\b/gi, "kyaa"],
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
  [/\bsahi\b/gi, "sahee"],
  [/\bshukriya\b/gi, "shukriyaa"],
  [/\bmeharbani\b/gi, "meharbaanee"],
  [/\bzaroor\b/gi, "zaroor"],
  [/\bchahiye\b/gi, "chaahi yay"],
  [/\bmujhe\b/gi, "mujhay"],
  [/\bmje\b/gi, "mujhay"],
  [/\bmjhe\b/gi, "mujhay"],
  [/\bmujhy\b/gi, "mujhay"],
  [/\bmujh\b/gi, "mujh"],
  [/\btumhein\b/gi, "tumhayn"],
  [/\btumhe\b/gi, "tumhay"],
  [/\btumhara\b/gi, "tumhaaraa"],
  [/\bmera\b/gi, "meraa"],
  [/\bmeri\b/gi, "meree"],
  [/\bmere\b/gi, "meray"],
  [/\bapna\b/gi, "apnaa"],
  [/\bapni\b/gi, "apnee"],
  [/\bapne\b/gi, "apnay"],
  [/\bkahan\b/gi, "kahaan"],
  [/\bbatao\b/gi, "bataao"],
  [/\bbtao\b/gi, "bataao"],
  [/\bkaro\b/gi, "karo"],
  [/\bkro\b/gi, "karo"],
  [/\bkrna\b/gi, "karnaa"],
  [/\bkrni\b/gi, "karnee"],
  [/\bkrne\b/gi, "karnay"],
  [/\bkarna\b/gi, "karnaa"],
  [/\bkru\b/gi, "karoon"],
  [/\bkrun\b/gi, "karoon"],
  [/\bkroon\b/gi, "karoon"],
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
  [/\bkonsa\b/gi, "kawn saa"],
  [/\bkonsi\b/gi, "kawn see"],
  [/\bkitna\b/gi, "kitnaa"],
  [/\bkitni\b/gi, "kitnee"],
  [/\bkitne\b/gi, "kitnay"],
  [/\bsalam\b/gi, "salaam"],
  [/\bsubah\b/gi, "subah"],
  [/\bshaam\b/gi, "shaam"],
  [/\braat\b/gi, "raat"],
  [/\bbaje\b/gi, "bajay"],
  [/\bbehtareen\b/gi, "behtareen"],
  [/\btariqa\b/gi, "tareeqaa"],
  [/\btareeqa\b/gi, "tareeqaa"],
  [/\byaad\b/gi, "yaad"],
  [/\bdilana\b/gi, "dilaanaa"],
  [/\blagao\b/gi, "lagaao"],
  [/\bbanao\b/gi, "banaao"],
  [/\bmaloomat\b/gi, "maaloomaat"],
  [/\bwaqt\b/gi, "wakt"],
  [/\bwakt\b/gi, "wakt"],
  [/\bkhushi\b/gi, "khushee"],
  [/\bpar\b/gi, "par"],
  [/\bpr\b/gi, "par"],
  [/\bki\b/gi, "kee"],
  [/\bka\b/gi, "kaa"],
  [/\bke\b/gi, "kay"],
  [/\bse\b/gi, "say"],
  [/\bsy\b/gi, "say"],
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

export function stripMarkdownAndEmoji(text: string, isRomanUrdu = false): string {
  const codeMsg = isRomanUrdu
    ? " Code snippet screen par diya gaya hai. "
    : " Code snippet is shown on screen. ";
  return text
    .replace(/```[\s\S]*?```/g, codeMsg)
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*(\d+)\.\s+/gm, "$1, ")
    .replace(/[*_~#>|]+/g, " ")
    // Remove emojis & pictographs so TTS doesn't read emoji names
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n+/g, ". ")
    .replace(/\.\s*\./g, ".")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatTextForNaturalSpeech(
  rawText: string,
  options: { isRomanUrdu?: boolean } = {}
): string {
  const isRu = Boolean(options.isRomanUrdu);
  let out = stripMarkdownAndEmoji(rawText, isRu);
  // Natural spoken ranges like 6-9, 6–9, 12:00-2:00
  out = out.replace(
    /(\d+(?::\d{2})?)\s*[–—-]\s*(\d+(?::\d{2})?)/g,
    isRu ? "$1 se $2" : "$1 to $2"
  );
  // Natural percentage reading
  out = out.replace(/(\d+(?:\.\d+)?)\s*%/g, "$1 percent");
  // Clean up parentheses and ampersands
  out = out.replace(/&/g, isRu ? " aur " : " and ");
  out = out.replace(/[()[\]{}]/g, ", ");
  out = out.replace(/\s*,\s*,+/g, ", ");
  out = out.replace(/\s+/g, " ").trim();
  return out;
}

export function splitSpeechChunks(text: string, maxLen = 220): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const rawSentences = clean
    .split(/(?<=[.!?۔؟])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const pushCurrent = () => {
    if (current.trim()) {
      chunks.push(current.trim());
      current = "";
    }
  };

  for (const sentence of rawSentences) {
    if (sentence.length <= maxLen) {
      if ((current + " " + sentence).trim().length <= maxLen) {
        current = current ? `${current} ${sentence}` : sentence;
      } else {
        pushCurrent();
        current = sentence;
      }
      continue;
    }

    // Long sentence: break along commas/semicolons/colons
    pushCurrent();
    const parts = sentence
      .split(/(?<=[,;:])\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (part.length > maxLen) {
        const words = part.split(/\s+/);
        let slice = "";
        for (const w of words) {
          if ((slice + " " + w).trim().length > maxLen && slice) {
            chunks.push(slice.trim());
            slice = w;
          } else {
            slice = slice ? `${slice} ${w}` : w;
          }
        }
        if (slice.trim()) chunks.push(slice.trim());
      } else if ((current + " " + part).trim().length <= maxLen) {
        current = current ? `${current} ${part}` : part;
      } else {
        pushCurrent();
        current = part;
      }
    }
    pushCurrent();
  }
  pushCurrent();
  return chunks;
}

export function isRomanUrduText(text: string): boolean {
  if (!text || /[\u0600-\u06FF\u0900-\u097F]/.test(text)) return false;
  const strong = text.match(new RegExp(ROMAN_URDU_MARKERS.source, "gi")) || [];
  if (strong.length >= 2) return true;
  const soft = text.match(new RegExp(ROMAN_URDU_SOFT_MARKERS.source, "gi")) || [];
  if (strong.length === 1 && (soft.length >= 1 || text.trim().split(/\s+/).length <= 7)) {
    return true;
  }
  return false;
}

export function normalizeRomanUrduForTts(text: string): string {
  let out = formatTextForNaturalSpeech(text, { isRomanUrdu: true });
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
      return { pitch: 1.32, rate: Math.min(1.45, Number((safeBase * 0.94).toFixed(2))) };
    case "woman":
      return { pitch: 1.08, rate: Number((safeBase * 0.99).toFixed(2)) };
    case "man":
      return { pitch: 0.88, rate: Number((safeBase * 0.97).toFixed(2)) };
    case "default":
    default:
      return { pitch: 1.03, rate: Number((safeBase * 0.98).toFixed(2)) };
  }
}

const FEMALE_HINT =
  /\b(female|woman|girl|samantha|victoria|zira|karen|moira|tessa|fiona|veena|lekha|priya|aditi|heera|uzma|saima|aria|jenny|ava|emma|sofia|amelie|anna|katya|milena|kyoko|yuna|susan|hazel|libby|sonia|natasha|swara|noor|salma)\b/i;

const MALE_HINT =
  /\b(male|man|boy|daniel|david|alex|rishi|asad|salman|mark|george|ryan|guy|andrew|brian|christopher|eric|liam|thomas|oliver|pablo|jorge|yuri|otoya|reed|aaron|madhur|kalim)\b/i;

const NATURAL_VOICE_HINT =
  /\b(neural|natural|online|google|wavenet|studio|journey|enhanced|premium|siri)\b/i;

const FRIENDLY_NAMES_HINT =
  /\b(aria|jenny|ava|sonia|libby|samantha|uzma|asad|swara|madhur|daniel|natasha|ryan)\b/i;

const ROBOTIC_VOICE_HINT =
  /\b(espeak|festival|fred|albert|bad news|good news|trinoids|zarvox|whisper|cellos|bubbles|boing|pipe organ)\b/i;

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
    : [target, prefix, ...(prefix === "ur" ? ["hi-in", "hi"] : []), "en-us", "en-gb", "en"];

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

    let qualityScore = 0;
    if (NATURAL_VOICE_HINT.test(v.name)) qualityScore += 65;
    if (FRIENDLY_NAMES_HINT.test(v.name)) qualityScore += 18;
    if (ROBOTIC_VOICE_HINT.test(v.name)) qualityScore -= 90;

    let genderScore = 0;
    if (voiceType === "woman" || voiceType === "child") {
      if (FEMALE_HINT.test(v.name)) genderScore = 25;
      else if (MALE_HINT.test(v.name)) genderScore = -15;
    } else if (voiceType === "man") {
      if (MALE_HINT.test(v.name)) genderScore = 25;
      else if (FEMALE_HINT.test(v.name)) genderScore = -15;
    } else if (FEMALE_HINT.test(v.name) || MALE_HINT.test(v.name)) {
      genderScore = 6;
    }

    const defaultBonus = v.default ? 2 : 0;
    return langScore + qualityScore + genderScore + defaultBonus;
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
): { text: string; chunks: string[]; lang: string; isRomanUrdu: boolean } {
  const { lang, isRomanUrdu } = detectTtsLanguage(rawText, preferredLang);
  const formatted = formatTextForNaturalSpeech(rawText, { isRomanUrdu }).slice(0, 3200);
  const chunks = splitSpeechChunks(formatted, 220);
  return {
    text: formatted,
    chunks,
    lang,
    isRomanUrdu,
  };
}

let activePlaybackId = 0;

function waitForVoices(timeoutMs = 250): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return Promise.resolve([]);
  }
  const initial = window.speechSynthesis.getVoices();
  if (initial.length > 0) return Promise.resolve(initial);
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.onvoiceschanged = prevHandler;
      resolve(window.speechSynthesis.getVoices());
    };
    const prevHandler = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = finish;
    setTimeout(finish, timeoutMs);
  });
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

  const playbackId = ++activePlaybackId;
  window.speechSynthesis.cancel();

  const runPlayback = (voices: SpeechSynthesisVoice[]) => {
    if (playbackId !== activePlaybackId) return;
    const picked = selectBestVoice(voices, lang, options.voiceType, isRomanUrdu);
    const hasUrduVoice = Boolean(
      picked && picked.lang.toLowerCase().replace(/_/g, "-").startsWith("ur")
    );
    const spokenFull = isRomanUrdu && !hasUrduVoice ? normalizeRomanUrduForTts(text) : text;
    const chunks = splitSpeechChunks(spokenFull, 220);
    if (!chunks.length) {
      if (playbackId === activePlaybackId) options.onEnd?.();
      return;
    }

    const preset = getVoicePreset(options.voiceType, options.voiceRate ?? 1.0);
    let idx = 0;

    const speakNextChunk = () => {
      if (playbackId !== activePlaybackId) return;
      if (idx >= chunks.length) {
        options.onEnd?.();
        return;
      }
      const chunk = chunks[idx++];
      const utter = new SpeechSynthesisUtterance(chunk);
      if (picked) {
        utter.voice = picked;
        utter.lang = picked.lang;
      } else {
        utter.lang = lang;
      }
      utter.pitch = preset.pitch;
      utter.rate = preset.rate;
      utter.onend = () => {
        if (playbackId !== activePlaybackId) return;
        speakNextChunk();
      };
      utter.onerror = () => {
        if (playbackId !== activePlaybackId) return;
        options.onError?.();
      };
      window.speechSynthesis.speak(utter);
    };

    speakNextChunk();
  };

  const immediateVoices = window.speechSynthesis.getVoices();
  if (immediateVoices.length > 0) {
    runPlayback(immediateVoices);
  } else {
    void waitForVoices(250).then(runPlayback);
  }
  return true;
}

export function stopOmniSpeech(): void {
  activePlaybackId++;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

