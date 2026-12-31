import assert from "node:assert/strict";
import { DEFAULT_SETTINGS } from "../types.ts";
import {
  buildCloudTtsPrompt,
  GEMINI_TTS_MODELS,
  cleanTextForCloudTts,
  isWavBytes,
  mapCloudTtsVoice,
  parsePcmSampleRate,
  wrapPcmAsWav,
} from "../../functions/api/tts.ts";
import {
  DEFAULT_CLOUD_VOICE_RATE,
  DEFAULT_ENGLISH_VOICE_RATE,
  DEFAULT_URDU_VOICE_RATE,
  detectTtsLanguage,
  formatTextForNaturalSpeech,
  getCloudPlaybackRate,
  getCloudVoiceName,
  getVoicePreset,
  isRomanUrduText,
  phoneticRomanWordToUrdu,
  prepareCloudSpeechChunks,
  prepareTextForSpeech,
  resolveUrduPlaybackPlan,
  selectBestVoice,
  speakOmniText,
  stopOmniSpeech,
  transliterateRomanUrduToUrdu,
  type SpeechPlaybackInfo,
} from "./tts.ts";

async function runTtsTests() {
  assert.deepEqual(GEMINI_TTS_MODELS, ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]);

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

  // Case F: Cloud TTS voice mapping, cleaning, prompt & WAV header wrapping (functions/api/tts.ts)
  assert.deepEqual(mapCloudTtsVoice("default"), { voiceName: "Kore", isChild: false });
  assert.deepEqual(mapCloudTtsVoice("woman"), { voiceName: "Kore", isChild: false });
  assert.deepEqual(mapCloudTtsVoice("man"), { voiceName: "Charon", isChild: false });
  assert.deepEqual(mapCloudTtsVoice("child"), { voiceName: "Leda", isChild: true });
  assert.equal(getCloudVoiceName("default"), "Kore");
  assert.equal(getCloudVoiceName("woman"), "Kore");
  assert.equal(getCloudVoiceName("man"), "Charon");
  assert.equal(getCloudVoiceName("child"), "Leda");

  assert.equal(DEFAULT_CLOUD_VOICE_RATE, 1.0);
  assert.equal(getCloudPlaybackRate(0.9, false), 1.0);
  assert.equal(getCloudPlaybackRate(0.65, true), 0.8);
  assert.equal(getCloudPlaybackRate(1.35, true), 1.15);
  assert.equal(getCloudPlaybackRate(1.05, true), 1.05);

  const cloudClean = cleanTextForCloudTts(
    "**Assalam-o-Alaikum!** 😂 Visit https://example.com and check:\n```js\nconsole.log(1)\n```",
    "ur-PK"
  );
  assert.ok(
    cloudClean.includes("Assalam-o-Alaikum") &&
      !/[\u0600-\u06FF😂]/u.test(cloudClean) &&
      !cloudClean.includes("https://"),
    `Cloud cleaning must keep original Roman Urdu & strip markdown/emoji: ${cloudClean}`
  );
  const childPrompt = buildCloudTtsPrompt("Main Omni hoon", { language: "ur-PK", isChild: true });
  assert.ok(
    childPrompt.includes("higher-pitched") &&
      childPrompt.includes("Roman Urdu") &&
      childPrompt.includes("Main Omni hoon")
  );

  assert.equal(parsePcmSampleRate("audio/L16;codec=pcm;rate=24000"), 24000);
  assert.equal(parsePcmSampleRate("audio/pcm;rate=16000"), 16000);
  assert.equal(parsePcmSampleRate(undefined), 24000);

  const rawPcm = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const wav = wrapPcmAsWav(rawPcm, 24000, 1, 16);
  assert.equal(wav.byteLength, 44 + rawPcm.byteLength);
  assert.equal(isWavBytes(wav), true);
  assert.equal(isWavBytes(rawPcm), false);
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(dv.getUint32(4, true), 36 + rawPcm.byteLength); // RIFF chunk size
  assert.equal(dv.getUint16(20, true), 1); // PCM format
  assert.equal(dv.getUint16(22, true), 1); // Mono
  assert.equal(dv.getUint32(24, true), 24000); // 24kHz
  assert.equal(dv.getUint32(28, true), 48000); // ByteRate = 24000 * 1 * 2
  assert.equal(dv.getUint16(34, true), 16); // 16-bit
  assert.equal(dv.getUint32(40, true), rawPcm.byteLength); // Data subchunk size
  // Already-WAV bytes are not double-wrapped
  assert.equal(wrapPcmAsWav(wav, 24000).byteLength, wav.byteLength);

  // Case G: Cloud chunking preserves Roman Urdu without Urdu-script transliteration
  const longRoman =
    "Assalam-o-Alaikum! Main Omni hoon, aap ki dost. " +
    "Sentence two about biology aur cell structure jo boht asaan hai. ".repeat(14);
  const cloudPrep = prepareCloudSpeechChunks(longRoman, "auto", 700);
  assert.equal(cloudPrep.lang, "ur-PK");
  assert.equal(cloudPrep.isRomanUrdu, true);
  assert.ok(cloudPrep.chunks.length >= 2, `Expected >=2 chunks, got ${cloudPrep.chunks.length}`);
  assert.ok(cloudPrep.chunks.every((c) => c.length <= 700));
  assert.ok(!/[\u0600-\u06FF]/.test(cloudPrep.text), "Cloud text must stay original Roman Urdu");

  // Case H: Primary Cloud TTS with NO browser speechSynthesis voices + chunk prefetch + playbackRate + onStart + onEnd
  const origFetch = globalThis.fetch;
  const origAudio = (globalThis as unknown as { Audio?: unknown }).Audio;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  try {
    activeMockVoices = []; // Device exposes zero speechSynthesis voices!
    const cloudRequests: Array<{ text: string; language: string; voiceType: string }> = [];
    const createdAudioInstances: Array<{
      src: string;
      playbackRate: number;
      paused: boolean;
      onended: (() => void) | null;
      onerror: (() => void) | null;
      onplay: (() => void) | null;
    }> = [];
    const revokedUrls: string[] = [];
    let urlSeq = 0;

    URL.createObjectURL = () => `blob:mock-audio-${++urlSeq}`;
    URL.revokeObjectURL = (u: string) => {
      revokedUrls.push(u);
    };

    (globalThis as unknown as { Audio?: unknown }).Audio = class MockHtmlAudio {
      src = "";
      playbackRate = 1;
      defaultPlaybackRate = 1;
      volume = 1;
      paused = false;
      currentTime = 0;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onplay: (() => void) | null = null;
      removeAttribute() {}
      pause() {
        this.paused = true;
      }
      play() {
        this.paused = false;
        if (!this.src.startsWith("data:")) {
          createdAudioInstances.push(this);
        }
        this.onplay?.();
        return Promise.resolve();
      }
      constructor() {
        // created synchronously on tap
      }
    };

    globalThis.fetch = (async (_url: unknown, init?: { body?: string; signal?: AbortSignal }) => {
      if (init?.signal?.aborted) throw Object.assign(new Error("Aborted"), { name: "AbortError" });
      const parsed = JSON.parse(String(init?.body || "{}")) as {
        text: string;
        language: string;
        voiceType: string;
      };
      cloudRequests.push(parsed);
      return {
        ok: true,
        status: 200,
        headers: {
          get: (k: string) =>
            k.toLowerCase() === "content-type"
              ? "audio/wav"
              : k.toLowerCase() === "x-omni-tts-voice"
              ? "Kore"
              : null,
        },
        blob: async () => new Blob([wav], { type: "audio/wav" }),
      } as unknown as Response;
    }) as typeof fetch;

    let cloudStartedInfo: SpeechPlaybackInfo | null = null;
    let cloudEnded = false;
    let cloudErrored = false;

    // Warm Roman Urdu sample (>420 chars -> 2 chunks to verify chunk prefetching)
    const twoChunkRoman = `${"Assalam-o-Alaikum! Main Omni hoon, aap ki dost. ".repeat(10)} Aaj main aap ki kya madad kar sakti hoon?`;
    speakOmniText(twoChunkRoman, {
      voiceLang: "auto",
      voiceType: "default",
      voiceRate: 0.9,
      voiceRateCustomized: false,
      onStart: (info) => {
        cloudStartedInfo = info;
      },
      onEnd: () => {
        cloudEnded = true;
      },
      onError: () => {
        cloudErrored = true;
      },
    });

    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(cloudStartedInfo, { source: "cloud", voiceName: "Kore" });
    assert.equal(cloudErrored, false);
    assert.equal(cloudRequests.length, 2, "Chunk 2 should be prefetched while Chunk 1 is playing");
    assert.equal(cloudRequests[0].voiceType, "default");
    assert.equal(cloudRequests[0].language, "ur-PK");
    assert.ok(!/[\u0600-\u06FF]/.test(cloudRequests[0].text), "Cloud TTS sends original Roman Urdu");
    assert.equal(createdAudioInstances.length, 1);
    assert.equal(createdAudioInstances[0].playbackRate, 1.0, "Default cloud playbackRate is 1.0");

    // Finish chunk 1 -> chunk 2 plays immediately -> finish chunk 2 -> onEnd fires
    createdAudioInstances[0].onended?.();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(createdAudioInstances.length, 2);
    createdAudioInstances[1].onended?.();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(cloudEnded, true);
    assert.equal(revokedUrls.length, 2);

    // Case H2: instant (volume/call) queues browser speech synchronously, no cloud wait/fetch
  activeMockVoices = [{ name: "Google US English", lang: "en-US" }];
  spoken.length = 0;
  cloudRequests.length = 0;
  speakOmniText("Hello, this must start at once.", { voiceLang: "auto", voiceType: "default", voiceRate: 0.9, instant: true });
  assert.equal(spoken.length, 0, "Instant must keep the same cloud voice, not browser voice");
  assert.equal(cloudRequests.length, 1, "Instant starts the same cloud voice right away with a small first chunk");

  stopOmniSpeech();

  // Case I: stopOmniSpeech during Cloud TTS playback aborts fetches, pauses audio, fires onCancel, never triggers fallback
    let abortedSeen = false;
    globalThis.fetch = ((_url: unknown, init?: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          abortedSeen = true;
          reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
        });
      })) as typeof fetch;

    let cancelFired = false;
    let errOnStop = false;
    speakOmniText("Assalam-o-Alaikum! Test stop handling.", {
      voiceLang: "auto",
      voiceType: "man",
      onCancel: () => {
        cancelFired = true;
      },
      onError: () => {
        errOnStop = true;
      },
    });
    await new Promise((r) => setTimeout(r, 15));
    stopOmniSpeech();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(cancelFired, true);
    assert.equal(abortedSeen, true);
    assert.equal(errOnStop, false);

    // Case J: Cloud TTS fails -> automatically falls back to browser TTS seamlessly without user action
    activeMockVoices = [{ name: "Google US English", lang: "en-US" }];
    spoken.length = 0;
    globalThis.fetch = (async () =>
      ({
        ok: false,
        status: 502,
        headers: { get: () => "application/json" },
        json: async () => ({ error: "Cloud unavailable" }),
      }) as unknown as Response) as typeof fetch;

    let fbStart: SpeechPlaybackInfo | null = null;
    let fbEnded = false;
    speakOmniText("Assalam-o-Alaikum! Main Omni hoon.", {
      voiceLang: "auto",
      voiceType: "default",
      voiceRate: 0.9,
      onStart: (info) => {
        fbStart = info;
      },
      onEnd: () => {
        fbEnded = true;
      },
    });
    await new Promise((r) => setTimeout(r, 95));
    assert.equal(spoken.length, 1, "Cloud failure must automatically fall back to browser TTS");
    assert.equal(spoken[0].lang, "en-US");
    spoken[0].onstart?.();
    assert.equal((fbStart as SpeechPlaybackInfo | null)?.source, "browser");
    spoken[0].onend?.();
    assert.equal(fbEnded, true);
  } finally {
    globalThis.fetch = origFetch;
    (globalThis as unknown as { Audio?: unknown }).Audio = origAudio;
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
  }

  console.log("ALL TTS TRANSLITERATION & VOICE TESTS PASSED!");
}

void runTtsTests();
