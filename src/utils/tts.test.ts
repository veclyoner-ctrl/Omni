import assert from "node:assert/strict";
import { DEFAULT_SETTINGS } from "../types.ts";
import {
  DEFAULT_ENGLISH_VOICE_RATE,
  DEFAULT_URDU_VOICE_RATE,
  detectTtsLanguage,
  formatTextForNaturalSpeech,
  getVoicePreset,
  isRomanUrduText,
  phoneticRomanWordToUrdu,
  prepareTextForSpeech,
  resolveUrduPlaybackPlan,
  selectBestVoice,
  speakOmniText,
  stopOmniSpeech,
  transliterateRomanUrduToUrdu,
} from "./tts.ts";

async function runTtsTests() {
  // 1. Default settings & natural warm Urdu pace (0.9x default, English 1.0x)
  assert.equal(DEFAULT_SETTINGS.voiceLang, "auto");
  assert.equal(DEFAULT_SETTINGS.voiceRate, 0.9);
  assert.equal(DEFAULT_URDU_VOICE_RATE, 0.9);
  assert.equal(DEFAULT_ENGLISH_VOICE_RATE, 1.0);

  const urduPreset = getVoicePreset("default", DEFAULT_SETTINGS.voiceRate, {
    isUrduOrRomanUrdu: true,
  });
  assert.equal(urduPreset.rate, 0.9);
  assert.ok(urduPreset.pitch >= 1.02 && urduPreset.pitch <= 1.08);

  const womanPreset = getVoicePreset("woman", 0.9, { isUrduOrRomanUrdu: true });
  assert.ok(womanPreset.pitch >= 1.02 && womanPreset.pitch <= 1.08);
  const manPreset = getVoicePreset("man", 0.9, { isUrduOrRomanUrdu: true });
  assert.equal(manPreset.pitch, 0.9);
  const childPreset = getVoicePreset("child", 0.9, { isUrduOrRomanUrdu: true });
  assert.equal(childPreset.pitch, 1.25);

  const englishDefaultPreset = getVoicePreset("default", DEFAULT_SETTINGS.voiceRate, {
    isUrduOrRomanUrdu: false,
    voiceRateCustomized: false,
  });
  assert.equal(englishDefaultPreset.rate, 1.0);
  assert.ok(englishDefaultPreset.pitch >= 1.02 && englishDefaultPreset.pitch <= 1.08);

  const englishCustomPreset = getVoicePreset("default", 1.25, {
    isUrduOrRomanUrdu: false,
    voiceRateCustomized: true,
  });
  assert.equal(englishCustomPreset.rate, 1.25);

  // 2. Exact user test prompt transliteration & Urdu voice parameters (Req 5)
  const samplePrompt =
    "Mene YouTube channel pr video upload krni h mje batao me Kiya kru Konsa time Sahi hy";
  assert.equal(isRomanUrduText(samplePrompt), true);
  assert.deepEqual(detectTtsLanguage(samplePrompt, "auto"), {
    lang: "ur-PK",
    isRomanUrdu: true,
  });

  const preparedPrompt = prepareTextForSpeech(samplePrompt, "auto");
  assert.equal(preparedPrompt.lang, "ur-PK");
  assert.equal(preparedPrompt.isRomanUrdu, true);
  assert.equal(
    preparedPrompt.text,
    "میں نے یوٹیوب چینل پر ویڈیو اپ لوڈ کرنی ہے، مجھے بتاؤ میں کیا کروں، کون سا وقت صحیح ہے"
  );
  assert.ok(
    preparedPrompt.romanText.includes("Mene YouTube channel pr video upload krni h") &&
      !/[\u0600-\u06FF]/.test(preparedPrompt.romanText),
    "romanText must keep clean Latin Roman Urdu for non-Urdu fallback voices"
  );
  assert.ok(preparedPrompt.originalChunks.length >= 1);
  // Original visible string was never mutated
  assert.equal(
    samplePrompt,
    "Mene YouTube channel pr video upload krni h mje batao me Kiya kru Konsa time Sahi hy"
  );

  // 3. Dictionary coverage & digraph phonetic rules (Req 2)
  const dictCheck = transliterateRomanUrduToUrdu(
    "Assalam o alaikum aap kaise hain aur kahan ja rahe hain shukriya"
  );
  assert.ok(dictCheck.includes("السلام علیکم") && dictCheck.includes("شکریہ") && dictCheck.includes("کیسے"));

  assert.equal(phoneticRomanWordToUrdu("khabar"), "خبر");
  assert.equal(phoneticRomanWordToUrdu("gham"), "غم");
  assert.equal(phoneticRomanWordToUrdu("chaman"), "چمن");
  assert.equal(phoneticRomanWordToUrdu("shor"), "شور");
  assert.equal(phoneticRomanWordToUrdu("zhaala"), "ژالا");
  assert.equal(phoneticRomanWordToUrdu("bharosa"), "بھروسا");
  assert.equal(phoneticRomanWordToUrdu("dhoka"), "دھوکا");
  assert.equal(phoneticRomanWordToUrdu("thaili"), "تھیلی");
  assert.equal(phoneticRomanWordToUrdu("phool"), "پھول");
  assert.equal(phoneticRomanWordToUrdu("jeena"), "جینا");
  assert.equal(phoneticRomanWordToUrdu("daulat"), "دولت");
  assert.equal(phoneticRomanWordToUrdu("API"), "API");

  // 4. Mixed Roman Urdu + English case
  const mixedPrompt = "Meri API settings aur YouTube Analytics ka data check krni h";
  const preparedMixed = prepareTextForSpeech(mixedPrompt, "auto");
  assert.equal(preparedMixed.lang, "ur-PK");
  assert.equal(preparedMixed.isRomanUrdu, true);
  assert.ok(
    preparedMixed.text.includes("API") &&
      preparedMixed.text.includes("یوٹیوب") &&
      preparedMixed.text.includes("اینالیٹکس") &&
      preparedMixed.text.includes("چیک کرنی ہے"),
    `Unexpected mixed transliteration: ${preparedMixed.text}`
  );

  // 5. Pure English case (must NOT transliterate to Urdu & keeps normal 1.0 rate)
  const englishPrompt =
    "Upload your YouTube video between 6-9 PM for 80% reach, e.g. better title & thumbnail.";
  assert.equal(isRomanUrduText(englishPrompt), false);
  const preparedEng = prepareTextForSpeech(englishPrompt, "auto");
  assert.equal(preparedEng.lang, "en-US");
  assert.equal(preparedEng.isRomanUrdu, false);
  assert.ok(!/[\u0600-\u06FF]/.test(preparedEng.text), "Pure English must stay in English");
  assert.ok(
    preparedEng.text.includes("6 to 9") &&
      preparedEng.text.includes("80 percent") &&
      preparedEng.text.includes("for example") &&
      !preparedEng.text.includes("وقت"),
    `Unexpected English formatting: ${preparedEng.text}`
  );

  // 6. Voice selection priority order for Roman Urdu / Urdu (Req 1)
  const fullVoices = [
    { name: "Microsoft David Desktop", lang: "en-US" },
    { name: "Google US English", lang: "en-US" },
    { name: "Microsoft Swara Online (Natural)", lang: "hi-IN" },
    { name: "System Urdu India", lang: "ur-IN" },
    { name: "Apple Urdu Pakistan", lang: "ur-PK" },
    { name: "Microsoft Asad Online (Natural)", lang: "ur-PK" },
    { name: "Google Urdu", lang: "ur-PK" },
  ];
  // Priority 1: Google Urdu / Microsoft Natural ur-PK
  const p1 = selectBestVoice(fullVoices, "ur-PK", "default", true);
  assert.equal(p1?.name, "Google Urdu");

  const p1Ms = selectBestVoice(
    fullVoices.filter((v) => v.name !== "Google Urdu"),
    "ur-PK",
    "default",
    true
  );
  assert.equal(p1Ms?.name, "Microsoft Asad Online (Natural)");

  // Priority 2: any ur-PK
  const p2 = selectBestVoice(
    [
      { name: "Google US English", lang: "en-US" },
      { name: "System Urdu India", lang: "ur-IN" },
      { name: "Apple Urdu Pakistan", lang: "ur-PK" },
    ],
    "ur-PK",
    "default",
    true
  );
  assert.equal(p2?.name, "Apple Urdu Pakistan");

  // Priority 3: any ur voice
  const p3 = selectBestVoice(
    [
      { name: "Google US English", lang: "en-US" },
      { name: "System Urdu Generic", lang: "ur" },
    ],
    "ur-PK",
    "default",
    true
  );
  assert.equal(p3?.name, "System Urdu Generic");

  // Fallback Tier 1: No Urdu voice + Hindi voice present -> picks hi-IN voice & Roman Urdu text
  const hindiFallbackPlan = resolveUrduPlaybackPlan(
    [
      { name: "Google US English", lang: "en-US" },
      { name: "Microsoft Swara Online (Natural)", lang: "hi-IN" },
    ],
    "default",
    0
  );
  assert.equal(hindiFallbackPlan.tier, 1);
  assert.equal(hindiFallbackPlan.voice?.name, "Microsoft Swara Online (Natural)");
  assert.equal(hindiFallbackPlan.lang, "hi-IN");
  assert.equal(hindiFallbackPlan.useRomanText, true);

  // Fallback Tier 2: Only English voices present -> en-PK > en-IN > en-GB > en-US, Roman Urdu text, NEVER ur-PK-without-voice
  const enFallbackPlan = resolveUrduPlaybackPlan(
    [
      { name: "Google US English", lang: "en-US" },
      { name: "Microsoft Aria Online (Natural)", lang: "en-US" },
      { name: "Microsoft Neerja Online (Natural)", lang: "en-IN" },
    ],
    "default",
    0
  );
  assert.equal(enFallbackPlan.tier, 2);
  assert.equal(enFallbackPlan.voice?.name, "Microsoft Neerja Online (Natural)");
  assert.equal(enFallbackPlan.lang, "en-IN");
  assert.equal(enFallbackPlan.useRomanText, true);

  const selectedFallback = selectBestVoice(
    [
      { name: "Google US English", lang: "en-US" },
      { name: "Microsoft Swara Online (Natural)", lang: "hi-IN" },
    ],
    "ur-PK",
    "default",
    true
  );
  assert.equal(selectedFallback?.name, "Microsoft Swara Online (Natural)");

  // English picks best Natural/Google English voice
  const enVoice = selectBestVoice(fullVoices, "en-US", "default", false);
  assert.equal(enVoice?.name, "Google US English");

  // 7. Full utterance verification via mocked window.speechSynthesis
  type MockUtter = {
    text: string;
    lang: string;
    rate: number;
    pitch: number;
    volume: number;
    voice: { name: string; lang: string } | null;
    onstart: (() => void) | null;
    onend: (() => void) | null;
    onerror: ((ev?: { error?: string }) => void) | null;
  };
  const spoken: MockUtter[] = [];
  let canceled = 0;
  let resumed = 0;
  let activeMockVoices: Array<{ name: string; lang: string }> = [];

  (globalThis as unknown as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance =
    class {
      text: string;
      lang = "";
      rate = 1;
      pitch = 1;
      volume = 1;
      voice: unknown = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(t: string) {
        this.text = t;
      }
    };

  (globalThis as unknown as { window?: unknown }).window = {
    speechSynthesis: {
      speaking: false,
      pending: false,
      getVoices: () => activeMockVoices,
      cancel: () => {
        canceled++;
      },
      resume: () => {
        resumed++;
      },
      speak: (u: MockUtter) => {
        spoken.push(u);
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      onvoiceschanged: null,
    },
  };

  // (i) Urdu voice present -> Urdu script + ur-PK + 0.9x
  activeMockVoices = [
    { name: "Google US English", lang: "en-US" },
    { name: "Microsoft Uzma Online (Natural)", lang: "ur-PK" },
  ];
  spoken.length = 0;
  speakOmniText(samplePrompt, {
    voiceLang: "auto",
    voiceType: "default",
    voiceRate: DEFAULT_SETTINGS.voiceRate,
  });
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].lang, "ur-PK");
  assert.equal(spoken[0].voice?.name, "Microsoft Uzma Online (Natural)");
  assert.equal(spoken[0].rate, 0.9);
  assert.equal(spoken[0].volume, 1);
  assert.equal(
    spoken[0].text,
    "میں نے یوٹیوب چینل پر ویڈیو اپ لوڈ کرنی ہے، مجھے بتاؤ میں کیا کروں، کون سا وقت صحیح ہے"
  );
  spoken[0].onstart?.();
  spoken[0].onend?.();

  // (ii) No Urdu voice + Hindi voice -> Roman Urdu Latin text + hi-IN voice
  activeMockVoices = [
    { name: "Google US English", lang: "en-US" },
    { name: "Microsoft Swara Online (Natural)", lang: "hi-IN" },
  ];
  spoken.length = 0;
  speakOmniText(samplePrompt, {
    voiceLang: "auto",
    voiceType: "default",
    voiceRate: DEFAULT_SETTINGS.voiceRate,
  });
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].lang, "hi-IN");
  assert.equal(spoken[0].voice?.name, "Microsoft Swara Online (Natural)");
  assert.ok(
    spoken[0].text.includes("Mene YouTube channel") && !/[\u0600-\u06FF]/.test(spoken[0].text),
    `Hindi fallback must speak clean Roman Urdu text: ${spoken[0].text}`
  );
  spoken[0].onstart?.();
  spoken[0].onend?.();

  // (iii) Only English voices -> Roman Urdu Latin text + English voice, lang matches voice, NEVER ur-PK-without-voice
  activeMockVoices = [{ name: "Google US English", lang: "en-US" }];
  spoken.length = 0;
  speakOmniText(samplePrompt, {
    voiceLang: "auto",
    voiceType: "default",
    voiceRate: DEFAULT_SETTINGS.voiceRate,
  });
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].lang, "en-US");
  assert.equal(spoken[0].voice?.name, "Google US English");
  assert.equal(spoken[0].rate, 0.9);
  assert.ok(
    spoken[0].text.includes("Mene YouTube channel") && !/[\u0600-\u06FF]/.test(spoken[0].text),
    `English fallback must never send Urdu script: ${spoken[0].text}`
  );
  spoken[0].onstart?.();
  spoken[0].onend?.();

  // (iv) Error recovery: cold-start empty voices -> ur-PK fails language-unavailable -> retries ONCE with fallback & fires onEnd
  activeMockVoices = [];
  spoken.length = 0;
  let retryEnded = false;
  let retryErrored = false;
  speakOmniText("Assalam-o-Alaikum! Main Omni hoon.", {
    voiceLang: "auto",
    voiceType: "default",
    voiceRate: 0.9,
    onEnd: () => {
      retryEnded = true;
    },
    onError: () => {
      retryErrored = true;
    },
  });
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].lang, "ur-PK");
  // Voices arrive, primary ur-PK fails with language-unavailable
  activeMockVoices = [{ name: "Google US English", lang: "en-US" }];
  spoken[0].onerror?.({ error: "language-unavailable" });
  await new Promise((r) => setTimeout(r, 95));
  assert.equal(spoken.length, 2, "Must retry ONCE with fallback voice");
  assert.equal(spoken[1].lang, "en-US");
  assert.equal(spoken[1].voice?.name, "Google US English");
  assert.ok(!/[\u0600-\u06FF]/.test(spoken[1].text), "Fallback retry must use Roman text");
  spoken[1].onstart?.();
  spoken[1].onend?.();
  assert.equal(retryEnded, true);
  assert.equal(retryErrored, false);

  // (v) English text keeps English voice at 1.0x
  activeMockVoices = [{ name: "Google US English", lang: "en-US" }];
  spoken.length = 0;
  speakOmniText("Hello friend! This English reply plays smoothly at normal pace.", {
    voiceLang: "auto",
    voiceType: "default",
    voiceRate: DEFAULT_SETTINGS.voiceRate,
    voiceRateCustomized: false,
  });
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].lang, "en-US");
  assert.equal(spoken[0].voice?.name, "Google US English");
  assert.equal(spoken[0].rate, 1.0);
  spoken[0].onstart?.();
  spoken[0].onend?.();

  // Case C: Markdown, URLs, abbreviations, chunking & barge-in stop (canceled/interrupted error never triggers onError)
  const markdownLong =
    "**Step 1:** Visit https://example.com 🎉 and wait **5 mins** for Rs. 500 info, e.g. Dr. Ali's video. " +
    "Pehla qadam yeh hai ke apni video ko sahi waqt pr upload krein. " +
    "Doosra qadam yeh hai ke apni video ka title aur thumbnail boht acha rakhein.";
  const formattedMd = formatTextForNaturalSpeech(markdownLong, { isRomanUrdu: true });
  assert.ok(!formattedMd.includes("https://") && !formattedMd.includes("**") && !formattedMd.includes("🎉"));
  assert.ok(formattedMd.includes("منٹ") && formattedMd.includes("روپے") && formattedMd.includes("ڈاکٹر"));

  spoken.length = 0;
  let ended = false;
  let stopErrored = false;
  speakOmniText(markdownLong, {
    voiceLang: "auto",
    voiceType: "default",
    voiceRate: 0.9,
    onEnd: () => {
      ended = true;
    },
    onError: () => {
      stopErrored = true;
    },
  });
  await new Promise((r) => setTimeout(r, 95));
  assert.equal(spoken.length, 1);
  stopOmniSpeech();
  spoken[0].onerror?.({ error: "canceled" });
  spoken[0].onend?.();
  assert.equal(ended, false, "stopOmniSpeech must prevent stale chunk continuation");
  assert.equal(stopErrored, false, "stopOmniSpeech cancel must never trigger onError");
  assert.ok(canceled >= 2 && resumed >= 4);

  // Case D: Mood & reaction emojis (😂 🤣 🙂 ❤️ 🤗) must be stripped silently before TTS while preserving visible text
  const caringRoman =
    "Main aap ke saath hoon yar ❤️ pareshan kyun hain, mujh se baat karo — batao kya hua? 🤗";
  const caringTts = prepareTextForSpeech(caringRoman, "auto");
  assert.equal(caringTts.lang, "ur-PK");
  assert.equal(caringTts.isRomanUrdu, true);
  assert.ok(
    !/[❤️🤗😂🤣🙂\u2764\uFE0F]/u.test(caringTts.text),
    `TTS text must strip caring emojis: ${caringTts.text}`
  );
  assert.ok(
    caringRoman.includes("❤️") && caringRoman.includes("🤗"),
    "Visible chat text must remain untouched"
  );

  const jokeEnglish = "Haha, my code worked on the first try! 😂 Wait, I forgot to save 🤣🙂";
  const jokeTts = prepareTextForSpeech(jokeEnglish, "auto");
  assert.equal(jokeTts.lang, "en-US");
  assert.ok(
    !/[😂🤣🙂❤️🤗\u2764\uFE0F]/u.test(jokeTts.text),
    `TTS text must strip reaction emojis in English: ${jokeTts.text}`
  );

  // Case E: Fenced diagram block speaks cleanly without raw arrows
  const withDiagram =
    "Biology Chapter 5 ko asaan alfaaz mein samjhein:\n```diagram\nTitle: Flow\nA -> B -> C\n```\nKya aap ko yeh samajh aaya?";
  const diagramTts = prepareTextForSpeech(withDiagram, "auto");
  assert.equal(diagramTts.lang, "ur-PK");
  assert.ok(
    diagramTts.text.includes("ڈایاگرام اسکرین پر دیا گیا ہے") && !diagramTts.text.includes("->"),
    `Diagram block must not speak raw arrows: ${diagramTts.text}`
  );

  console.log("ALL TTS TRANSLITERATION & VOICE TESTS PASSED!");
}

void runTtsTests();
