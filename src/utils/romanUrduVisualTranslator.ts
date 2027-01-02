/**
 * Deterministic Roman Urdu -> English visual direction translator for posters & images.
 *
 * Contract:
 * - Quoted overlay strings ("...", “...”, '...') are extracted verbatim and NEVER translated.
 * - Visual directions (colors, subjects, counts, background color, text position, exclusions)
 *   are mapped deterministically to clear English so image models (Flux, Gemini, etc.)
 *   follow the user's command literally even without an extra LLM round-trip.
 * - Excluded categories (e.g. "koi pahad nahi" -> "no mountains") are emitted as explicit
 *   negative instructions and never contradicted by positive scenery words.
 */

export type PosterTextPosition = "top" | "center" | "bottom";

export interface TranslatedVisualCommand {
  originalCommand: string;
  quotedTexts: string[];
  hasRomanUrdu: boolean;
  englishSubject: string;
  englishVisualPrompt: string;
  backgroundColor: string | null;
  isLightBackground: boolean;
  textPosition: PosterTextPosition | null;
  exclusions: string[];
  excludedCategories: string[];
}

const ROMAN_URDU_CUE_RE =
  /\b(banao|bana\s*do|banado|bna\s*do|bnado|sirf|lal|laal|safed|sufaid|kala|kaala|neela|nila|hara|hari|peela|pila|gulabi|narangi|bhura|upar|oopar|neeche|niche|beech|par|pe|mein|bina|baghair|koi|nahi|nhi|aadmi|insan|pahad|pahar|khana|pani|paani|darakht|phool|jheel|manzar|pyara|khoobsurat|khubsurat|saaf|sada|ye|yeh|ek|aik|ik|do|teen|gadi|gaari|tasveer|tasweer|likho|likha|saikal)\b/i;

const NOUN_COLOR_DICTIONARY: Record<string, string> = {
  // Colors
  lal: "red",
  laal: "red",
  surkh: "red",
  safed: "white",
  sufaid: "white",
  chitta: "white",
  kala: "black",
  kaala: "black",
  siyah: "black",
  neela: "blue",
  nila: "blue",
  neeli: "blue",
  asmani: "sky blue",
  hara: "green",
  hari: "green",
  sabz: "green",
  peela: "yellow",
  pila: "yellow",
  peeli: "yellow",
  zard: "yellow",
  gulabi: "pink",
  narangi: "orange",
  santra: "orange",
  bhura: "brown",
  bhoore: "brown",
  jamni: "purple",
  baingani: "purple",
  sunehri: "golden",
  sona: "golden",
  chandi: "silver",
  slati: "gray",
  // Quantities & exclusivity
  sirf: "only",
  ek: "one single",
  aik: "one single",
  ik: "one single",
  do: "two",
  teen: "three",
  char: "four",
  paanch: "five",
  bada: "large",
  badi: "large",
  bara: "large",
  chota: "small",
  choti: "small",
  sada: "plain",
  saaf: "clean",
  khalis: "pure",
  khali: "empty",
  // Common objects & subjects
  cycle: "bicycle",
  saikal: "bicycle",
  bicycle: "bicycle",
  bike: "motorcycle",
  motorcycle: "motorcycle",
  gadi: "car",
  gaari: "car",
  car: "car",
  truck: "truck",
  bus: "bus",
  phool: "flower",
  gulab: "rose",
  kitab: "book",
  kitabein: "books",
  qalam: "pen",
  pencil: "pencil",
  ghadi: "watch",
  ghari: "watch",
  joota: "shoe",
  joote: "shoes",
  kapre: "clothes",
  libas: "outfit",
  kameez: "shirt",
  kurta: "kurta shirt",
  chai: "cup of tea",
  coffee: "cup of coffee",
  qahwa: "coffee",
  khana: "food",
  roti: "bread",
  cake: "cake",
  mithai: "sweets",
  seb: "apple",
  aam: "mango",
  kela: "banana",
  phal: "fruit",
  sabzi: "vegetables",
  billi: "cat",
  kutta: "dog",
  ghora: "horse",
  parinda: "bird",
  titli: "butterfly",
  machli: "fish",
  chand: "moon",
  suraj: "sun",
  sooraj: "sun",
  sitara: "star",
  tare: "stars",
  dil: "heart",
  ghar: "house",
  makan: "house",
  dukan: "shop",
  thaila: "bag",
  botal: "bottle",
  mobile: "smartphone",
  phone: "smartphone",
  laptop: "laptop",
  camera: "camera",
  tala: "lock",
  chabi: "key",
  gend: "ball",
  khilona: "toy",
  kursi: "chair",
  mez: "table",
  darwaza: "door",
  darakht: "tree",
  drakht: "tree",
  ped: "tree",
  pahad: "mountains",
  pahar: "mountains",
  pahadon: "mountains",
  jheel: "lake",
  nadi: "river",
  darya: "river",
  pani: "water",
  paani: "water",
  barf: "snow",
  badal: "clouds",
  aadmi: "man", admi: "man",
  mard: "man",
  aurat: "woman", aurtein: "women",
  larka: "boy", ladka: "boy", larkay: "boys", ladkay: "boys",
  larki: "girl", ladki: "girl", larkiyan: "girls", ladkiyan: "girls",
  bacha: "child",
  bachay: "children",
  log: "people",
  insan: "people",
  logo: "logo",
  manzar: "view",
  pasmanzar: "background",
  background: "background",
  // Urdu script essentials
  لال: "red",
  سرخ: "red",
  سفید: "white",
  کالا: "black",
  سیاہ: "black",
  نیلا: "blue",
  ہرا: "green",
  سبز: "green",
  پیلا: "yellow",
  گلابی: "pink",
  سائیکل: "bicycle",
  پھول: "flower",
  کتاب: "book",
  گاڑی: "car",
  پہاڑ: "mountains",
  جھیل: "lake",
  پانی: "water",
  درخت: "tree",
  آدمی: "people",
  کھانا: "food",
  لوگو: "logo",
};

const EXCLUSION_TERM_MAP: Array<{ pattern: RegExp; english: string; category: string }> = [
  {
    pattern: /\b(logo|logos|brand\s*mark|emblem|badge|watermark|لوگو)\b/i,
    english: "no logo",
    category: "logo",
  },
  {
    pattern: /\b(aadmi|admi|insan|insaan|log|people|person|persons|human|humans|man|men|woman|women|boy|girl|child|children|آدمی|انسان|لوگ)\b/i,
    english: "no people",
    category: "people",
  },
  {
    pattern: /\b(pahad|pahar|pahadon|mountain|mountains|hill|hills|peak|peaks|wadi|valley|manzar|scenery|landscape|پہاڑ|وادی|منظر)\b/i,
    english: "no mountains",
    category: "mountains",
  },
  {
    pattern: /\b(khana|khaana|food|meal|meals|dish|dishes|burger|pizza|fries|biryani|کھانا)\b/i,
    english: "no food",
    category: "food",
  },
  {
    pattern: /\b(pani|paani|water|lake|jheel|river|darya|nadi|stream|waterfall|abshar|chashma|پانی|جھیل|دریا)\b/i,
    english: "no water",
    category: "water",
  },
  {
    pattern: /\b(darakht|drakht|ped|tree|trees|forest|jungle|park|garden|bagh|hariyali|درخت|جنگل|پارک)\b/i,
    english: "no trees",
    category: "trees",
  },
  {
    pattern: /\b(barf|snow|ice|glacier|برف)\b/i,
    english: "no snow",
    category: "snow",
  },
  {
    pattern: /\b(text|words?|letters?|typography|likhai|likhawat|alfaz|captions?|ٹیکسٹ|تحریر)\b/i,
    english: "no text",
    category: "text",
  },
];

const LIGHT_BG_RE =
  /\b(safed|sufaid|chitta|white|plain\s+white|pure\s+white|off[\s-]?white|cream|ivory|beige|pastel|light\s+(?:bg|background|gray|grey|blue|yellow|pink|green)|سفید)\b/i;
const DARK_BG_RE =
  /\b(kala|kaala|siyah|black|dark|navy|charcoal|midnight|سیاہ|کالا)\b/i;

const BG_COLOR_MATCHERS: Array<{ re: RegExp; color: string; isLight: boolean }> = [
  { re: /\b(safed|sufaid|chitta|white|سفید)\s+(?:background|bg|pasmanzar|backdrop)/i, color: "white", isLight: true },
  { re: /(?:background|bg|pasmanzar|backdrop)\s+(?:should\s+be\s+|is\s+)?(safed|sufaid|chitta|white|سفید)/i, color: "white", isLight: true },
  { re: /\b(cream|ivory|off[\s-]?white|beige)\s+(?:background|bg|backdrop)/i, color: "cream", isLight: true },
  { re: /\b(kala|kaala|siyah|black|سیاہ|کالا)\s+(?:background|bg|pasmanzar|backdrop)/i, color: "black", isLight: false },
  { re: /\b(navy(?:\s+blue)?|dark\s+blue)\s+(?:background|bg|backdrop)/i, color: "navy blue", isLight: false },
  { re: /\b(lal|laal|surkh|red|لال)\s+(?:background|bg|pasmanzar|backdrop)/i, color: "red", isLight: false },
  { re: /\b(neela|nila|blue|نیلا)\s+(?:background|bg|pasmanzar|backdrop)/i, color: "blue", isLight: false },
  { re: /\b(hara|hari|sabz|green|ہرا|سبز)\s+(?:background|bg|pasmanzar|backdrop)/i, color: "green", isLight: false },
  { re: /\b(peela|pila|yellow|پیلا)\s+(?:background|bg|pasmanzar|backdrop)/i, color: "yellow", isLight: true },
  { re: /\b(gulabi|pink|گلابی)\s+(?:background|bg|pasmanzar|backdrop)/i, color: "pink", isLight: true },
  { re: /\b(dark)\s+(?:background|bg|backdrop)/i, color: "dark", isLight: false },
  { re: /\b(light)\s+(?:background|bg|backdrop)/i, color: "light", isLight: true },
];

export function detectPosterTextPosition(raw: string): PosterTextPosition | null {
  const clean = (raw || "").trim();
  if (!clean) return null;
  if (/\b(upar|oopar|at\s+the\s+top|on\s+top|top\s+(?:side|area|center|centre|headline|text))\b|اوپر/i.test(clean)) {
    return "top";
  }
  if (/\b(neeche|niche|at\s+the\s+bottom|on\s+bottom|bottom\s+(?:side|area|center|centre|text))\b|نیچے/i.test(clean)) {
    return "bottom";
  }
  if (/\b(beech(?:\s+mein)?|in\s+the\s+(?:center|centre|middle)|centered\s+text)\b|درمیان/i.test(clean)) {
    return "center";
  }
  return null;
}

export function detectRequestedBackground(raw: string): {
  backgroundColor: string | null;
  isLightBackground: boolean;
} {
  const clean = (raw || "").trim();
  if (!clean) return { backgroundColor: null, isLightBackground: false };

  for (const m of BG_COLOR_MATCHERS) {
    if (m.re.test(clean)) {
      return { backgroundColor: m.color, isLightBackground: m.isLight };
    }
  }
  if (LIGHT_BG_RE.test(clean) && !DARK_BG_RE.test(clean) && /\b(bg|background|pasmanzar|backdrop|par)\b/i.test(clean)) {
    return { backgroundColor: "white", isLightBackground: true };
  }
  return { backgroundColor: null, isLightBackground: false };
}

function mapExclusionPhrase(term: string): { english: string; category: string } {
  const t = term.trim().toLowerCase();
  for (const entry of EXCLUSION_TERM_MAP) {
    if (entry.pattern.test(t)) {
      return { english: entry.english, category: entry.category };
    }
  }
  // Translate single noun via dictionary if present
  const mapped = NOUN_COLOR_DICTIONARY[t] || t;
  const cleanMapped = mapped.replace(/[^a-z0-9\s-]/gi, "").trim();
  return {
    english: cleanMapped ? `no ${cleanMapped}` : "",
    category: cleanMapped,
  };
}

function translateTokenList(fragment: string): string {
  const rawTokens = fragment
    .replace(/[.,;:!?()/]+/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const out: string[] = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const token = rawTokens[i];
    const lower = token.toLowerCase();
    // Drop filler / instruction tokens
    if (
      /^(poster|bana|banao|banado|bnado|bna|do|ye|yeh|likho|likha|text|sirf|par|pe|ka|ki|ke|ko|aur|and|with|a|an|the|please|plz|create|make|generate|image|picture|photo|design|mujhe|mujha|mein|me|ho|hai|hain|upar|oopar|neeche|niche|beech|top|bottom|background|bg|pasmanzar|backdrop)$/i.test(
        lower,
      )
    ) {
      // Keep "only" only at start of subject if it's meaningful ("one single" already expresses it)
      continue;
    }
    const mapped = NOUN_COLOR_DICTIONARY[lower];
    if (mapped) {
      out.push(mapped);
    } else if (/^[a-z0-9-]+$/i.test(token)) {
      out.push(lower);
    } else {
      out.push(token);
    }
  }
  return out
    .join(" ")
    .replace(/\b(one single)\s+(one single)\b/gi, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildGenderLockClause(prompt: string): string { const raw = String(prompt || "").toLowerCase(); const maleWords = "larka|ladka|larkay|ladkay|larkon|boy|boys|mard|aadmi|admi|man|men|male|beta|bhai"; const femaleWords = "larki|ladki|larkiyan|ladkiyan|girl|girls|aurat|aurtein|aurton|woman|women|female|beti|behen|baji"; const strip = (text: string, words: string) => text.replace(new RegExp("(^|[^a-z])(" + words + ")[ ]+(nahi|nhi|na|mat)([^a-z]|$)", "g"), " ").replace(new RegExp("(^|[^a-z])(no|not|without|bina|baghair|koi)[ ]+(any[ ]+)?(" + words + ")([^a-z]|$)", "g"), " "); const cleaned = strip(strip(raw, maleWords), femaleWords); const has = (words: string) => new RegExp("(^|[^a-z])(" + words + ")([^a-z]|$)").test(cleaned); const negMale = new RegExp("(^|[^a-z])(" + maleWords + ")[ ]+(nahi|nhi|na|mat)([^a-z]|$)").test(raw); const negFemale = new RegExp("(^|[^a-z])(" + femaleWords + ")[ ]+(nahi|nhi|na|mat)([^a-z]|$)").test(raw); const male = !negMale && (has(maleWords) || ["لڑکا", "لڑکے", "مرد", "آدمی", "بیٹا", "بھائی"].some((w) => cleaned.includes(w))); const female = !negFemale && (has(femaleWords) || ["لڑکی", "لڑکیاں", "عورت", "بیٹی", "بہن"].some((w) => cleaned.includes(w))); if (male && female) return ", EXACT PEOPLE: show both the requested male and female subjects exactly as asked, do not swap, omit or add any person"; if (male) return ", EXACT SUBJECT GENDER: male only exactly as requested (boy/man with short hair and masculine face, adult man with beard), absolutely no girl, no woman, no female person, no long hair, no dress anywhere"; if (female) return ", EXACT SUBJECT GENDER: female only exactly as requested (girl/woman with long hair and feminine face), absolutely no boy, no man, no male person, no beard anywhere"; return ""; } export function applyGenderCorrection(text: string, prompt: string): string { const raw = String(prompt || "").toLowerCase(); const negFemale = /(^|[^a-z])(aurat|aurtein|larki|ladki|woman|women|girl|girls|female)[ ]+(nahi|nhi|na|mat)([^a-z]|$)/.test(raw); const negMale = /(^|[^a-z])(admi|aadmi|mard|larka|ladka|man|men|boy|boys|male)[ ]+(nahi|nhi|na|mat)([^a-z]|$)/.test(raw); let out = String(text || ""); if (negFemale) out = "one adult man with short hair and beard, masculine face, wearing men's shirt, " + out.replace(/aurtein|aurat/gi, "admi").replace(/larkiyan|ladkiyan|larki|ladki/gi, "larka").replace(/women|woman/gi, "man").replace(/girls|girl/gi, "boy").replace(/female/gi, "male").replace(/si rahi|kar rahi|khel rahi/gi, "kar raha"); if (negMale) out = "one adult woman with long hair, feminine face, wearing women's dress, " + out.replace(/admi|aadmi|mard/gi, "aurat").replace(/larkay|ladkay|larka|ladka/gi, "larki").replace(/men|man/gi, "woman").replace(/boys|boy/gi, "girl").replace(/male/gi, "female").replace(/si raha|kar raha|khel raha/gi, "kar rahi"); return out; } export function translateRomanUrduVisualCommand(rawPrompt: string): TranslatedVisualCommand {
  const originalCommand = (rawPrompt || "").trim();
  if (!originalCommand) {
    return {
      originalCommand: "",
      quotedTexts: [],
      hasRomanUrdu: false,
      englishSubject: "",
      englishVisualPrompt: "",
      backgroundColor: null,
      isLightBackground: false,
      textPosition: null,
      exclusions: [],
      excludedCategories: [],
    };
  }

  // 1. Extract quoted overlay texts verbatim BEFORE any translation or stripping.
  const quotedTexts: string[] = [];
  let stripped = originalCommand.replace(/["“]([^"”\n]+)["”]/g, (_, content: string) => {
    const trimmed = content.trim();
    if (trimmed) quotedTexts.push(trimmed);
    return " ";
  });

  const hasRomanUrdu = ROMAN_URDU_CUE_RE.test(stripped);
  const textPosition = detectPosterTextPosition(stripped);
  const { backgroundColor, isLightBackground } = detectRequestedBackground(stripped);

  const exclusions: string[] = [];
  const excludedCategorySet = new Set<string>();
  const addExclusion = (eng: string, category: string) => {
    const cleanEng = eng.trim().toLowerCase();
    if (!cleanEng) return;
    if (!exclusions.includes(cleanEng)) exclusions.push(cleanEng);
    if (category) excludedCategorySet.add(category);
  };

  // 2. Parse & strip ALL exclusion clauses (Roman Urdu, English, Urdu).
  //    a) "koi <word(s)> nahi/nhi"
  stripped = stripped.replace(
    /\bkoi\s+([a-z\u0600-\u06ff]+(?:\s+[a-z\u0600-\u06ff]+)?)\s+(?:nahi|nhi|na|nahin)\b/gi,
    (_, term: string) => {
      const mapped = mapExclusionPhrase(term);
      addExclusion(mapped.english, mapped.category);
      return " ";
    },
  );
  //    b) "bina <word> / baghair <word>"
  stripped = stripped.replace(
    /\b(?:bina|baghair|bagair|without)\s+(?:any\s+|kisi\s+)?([a-z\u0600-\u06ff]+)\b/gi,
    (_, term: string) => {
      const mapped = mapExclusionPhrase(term);
      addExclusion(mapped.english, mapped.category);
      return " ";
    },
  );
  //    c) "no <word>"
  stripped = stripped.replace(
    /\bno\s+(?:any\s+)?(logo|logos|people|person|human|humans|man|men|woman|women|mountain|mountains|hills?|valley|scenery|lake|river|water|food|meal|tree|trees|forest|park|snow|text|words?|letters?|watermark|other\s+objects)\b/gi,
    (_, term: string) => {
      const mapped = mapExclusionPhrase(term);
      addExclusion(mapped.english, mapped.category);
      return " ";
    },
  );
  //    d) "<word> nahi/nhi" (e.g. "logo nahi", "pahad nahi")
  stripped = stripped.replace(
    /\b(logo|aadmi|insan|log|pahad|pahar|khana|pani|paani|darakht|barf|text|likhai)\s+(?:nahi|nhi|nahin)\b/gi,
    (_, term: string) => {
      const mapped = mapExclusionPhrase(term);
      addExclusion(mapped.english, mapped.category);
      return " ";
    },
  );
  //    e) Urdu script exclusions like "کوئی ... نہیں" / "بغیر ..."
  stripped = stripped.replace(/بغیر\s*([^\s,،]+)/g, (_, term: string) => {
    const mapped = mapExclusionPhrase(term);
    addExclusion(mapped.english, mapped.category);
    return " ";
  });

  // 3. Remove text-instruction clauses and intro directives so only visual subject remains.
  stripped = stripped
    .replace(
      /\b(?:poster|image|banner|flyer)\s+(?:banao|bana\s*do|banado|bna\s*do|bnado)\s*:?/gi,
      " ",
    )
    .replace(
      /\b(?:create|make|generate|design)\s+a\s+(?:minimalist|modern|clean|professional|simple|fast\s*food)?\s*(?:poster|image|banner|flyer)(?:\s+(?:image\s+)?with\s+(?:headline|title|exact(?:ly)?\s+(?:this\s+)?text|text))?\s*:?/gi,
      " ",
    )
    .replace(/\b(?:upar|oopar|neeche|niche|beech\s+mein)?\s*(?:sirf|only)?\s*(?:ye|yeh|this)?\s*(?:exact\s+)?(?:text|headline|title|likho|likha)\s*:?/gi, " ")
    .replace(/\b(?:safed|sufaid|chitta|white|kala|kaala|siyah|black|navy(?:\s+blue)?|lal|laal|red|neela|nila|blue|hara|green|peela|yellow|gulabi|pink|cream|ivory|dark|light|plain)\s+(?:background|bg|pasmanzar|backdrop)\s*(?:par|pe|mein)?/gi, " ")
    .replace(/\b(?:background|bg|pasmanzar|backdrop)\s*(?:par|pe|mein)?/gi, " ");

  const hasOnlyDirective = /\b(sirf|only|ek|aik|ik)\b/i.test(originalCommand);
  const englishSubject = translateTokenList(stripped);

  // 4. Assemble a crisp, unambiguous English image-model prompt.
  const clauses: string[] = [];
  if (englishSubject) {
    clauses.push(`${englishSubject} centered as the dominant hero subject`);
  }
  if (backgroundColor) {
    clauses.push(
      isLightBackground
        ? `on a plain ${backgroundColor} background`
        : `on a clean ${backgroundColor} background`,
    );
  }
  if (textPosition === "top") {
    clauses.push("leave clean empty space at the top for text");
  } else if (textPosition === "bottom") {
    clauses.push("leave clean empty space at the bottom for text");
  }
  for (const ex of exclusions) {
    clauses.push(ex);
  }
  if (hasOnlyDirective && englishSubject) {
    clauses.push("no other objects");
  }
  clauses.push("clean uncluttered composition");
  if (!exclusions.includes("no watermark")) {
    clauses.push("no watermark");
  }

  return {
    originalCommand,
    quotedTexts,
    hasRomanUrdu,
    englishSubject,
    englishVisualPrompt: clauses.filter(Boolean).join(", "),
    backgroundColor,
    isLightBackground,
    textPosition,
    exclusions,
    excludedCategories: Array.from(excludedCategorySet),
  };
}
