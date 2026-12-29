export interface EnrichImagePromptOptions {
  aspectRatio?: string;
  isEdit?: boolean;
  isPoster?: boolean;
  brief?: boolean;
  forFallbackProvider?: boolean;
}

const EXPLICIT_NON_PHOTO_STYLE_RE =
  /\b(cartoon|anime|manga|ghibli|comic|sketch|pencil\s+sketch|oil\s+painting|watercolor|clipart|vector|pixel\s+art|sticker|caricature|3d\s+render|cgi)\b/i;
const URDU_NON_PHOTO_RE = /(کارٹون|اسکیچ|ڈرائنگ|پینٹنگ)/;

const POSTER_CUE_RE =
  /\b(poster|banner|flyer|brochure|thumbnail|header|billboard|cover|ad\s+poster)\b/i;
const URDU_POSTER_CUE_RE = /(پوسٹر|بینر|فلائر|تھمب نیل)/;

const MOUNTAIN_CUE_RE =
  /\b(pahad|pahar|pahadon|mountain|mountains|hill|hills|peak|peaks|alps|alpine|valley|wadi|barf|barfila|snow|kashmir|murree|swat|hunza|naran|kaghan)\b/i;
const URDU_MOUNTAIN_CUE_RE = /(پہاڑ|وادی|کوہ|برف)/;

const WATER_CUE_RE =
  /\b(chashma|chashme|spring|spring\s*water|pani|paani|nehar|nahar|nahr|canal|river|darya|lake|jheel|stream|waterfall|abshar|neeli|neela|clear\s+water)\b/i;
const URDU_WATER_CUE_RE = /(چشمہ|نہر|دریا|جھیل|پانی|نیلی|آبشار)/;

const PARK_CUE_RE =
  /\b(park|garden|bagh|baagh|trees?|darakht|drakht|darakhton|drakhton|ped|podhe|forest|meadow|lawn|grass|green|hara|hari|hariyali|foliage|picnic|flowers?|phool|bench|benches|pathway|pathways|khoobsurat|khubsurat|pyara|pyari|manzar|haseen|subah|shaam|suraj|dhund|badal)\b/i;
const URDU_PARK_CUE_RE = /(پارک|باغ|درخت|سبز|پھول|خوبصورت|پیارا|منظر|ہریالی|صبح|شام)/;

const ROMAN_URDU_SCENIC_RE =
  /\b(pahad|pahar|pahadon|manzar|jheel|barf|barfila|hariyali|subah|shaam|khoobsurat|khubsurat|pyara|pyari|haseen|wadi|chashma|nehar|abshar|dhund|suraj|darakht|bagh)\b/i;

const EXPLICIT_PARK_ONLY_RE =
  /\b(park|garden|bagh|baagh|lawn|picnic|bench|benches|pathway|pathways)\b|پارک|باغ|بینچ/i;

const WILD_FLORA_RE =
  /\b(trees?|forest|darakht|drakht|darakhton|drakhton|ped|podhe|jungle|pine|pines|cedar|cedars|alpine)\b|درخت|جنگل/i;

export const PHOTOREALISTIC_BAN_CLAUSE =
  "Award-winning professional image, best-in-class composition, lighting, color and detail. TEXT OVERLAY EXACT: render only the exact words the user asked for, letter-for-letter, in the exact language/script asked (English=English, Roman Urdu=Roman Latin letters, Urdu=Urdu script); never invent, translate, add or misspell text; absolutely no Chinese/CJK characters, no gibberish, no fake letters. Clean image with absolutely no watermark, no logo, no branding, no signature, no badge or overlay text (unless the user explicitly asks for visible text/logo). Follow the user's prompt exactly, including its colors and style; do not force dark or golden colors into the image. Strictly no cartoon, no illustration, no vector art, no anime, no CGI render, no 3D digital render, no painting, no clipart, no flat design, no blurry, no distorted text, no watermark, no logo.";

export function hasExplicitNonPhotoStyle(prompt: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  return EXPLICIT_NON_PHOTO_STYLE_RE.test(clean) || URDU_NON_PHOTO_RE.test(clean);
}

export function isPosterRequest(prompt: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  return POSTER_CUE_RE.test(clean) || URDU_POSTER_CUE_RE.test(clean);
}

export function isWildNatureScene(prompt: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  if (EXPLICIT_PARK_ONLY_RE.test(clean)) return false;
  const hasMountain = MOUNTAIN_CUE_RE.test(clean) || URDU_MOUNTAIN_CUE_RE.test(clean);
  const hasWater = WATER_CUE_RE.test(clean) || URDU_WATER_CUE_RE.test(clean);
  const hasFlora = WILD_FLORA_RE.test(clean);
  const count = Number(hasMountain) + Number(hasWater) + Number(hasFlora);
  return count >= 2;
}

export function isNatureParkPosterScene(prompt: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  const hasMountain = MOUNTAIN_CUE_RE.test(clean) || URDU_MOUNTAIN_CUE_RE.test(clean);
  const hasWater = WATER_CUE_RE.test(clean) || URDU_WATER_CUE_RE.test(clean);
  const hasPark = PARK_CUE_RE.test(clean) || URDU_PARK_CUE_RE.test(clean);

  const cueCount = Number(hasMountain) + Number(hasWater) + Number(hasPark);
  if (cueCount >= 2) return true;
  if (hasPark && (hasMountain || hasWater)) return true;
  if (isPosterRequest(clean) && cueCount >= 1 && (hasPark || hasMountain || hasWater)) {
    return true;
  }
  return false;
}

export function buildEnrichedImagePrompt(
  rawPrompt: string,
  options: EnrichImagePromptOptions = {},
): string {
  const clean = (rawPrompt || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const posterBackgroundOnly = clean.includes("POSTER_BACKGROUND_ONLY_NO_TEXT");
  const banClause = posterBackgroundOnly ? "BACKGROUND ONLY: absolutely no text, no letters, no words, no numbers, no typography, no signage, no watermark; leave the lower half clean and uncluttered for exact typography overlaid afterwards." : PHOTOREALISTIC_BAN_CLAUSE;

  const nonPhotoRequested = hasExplicitNonPhotoStyle(clean);
  const poster = options.isPoster ?? isPosterRequest(clean);
  const natureParkScene = !nonPhotoRequested && isNatureParkPosterScene(clean);
  const wildNature = !nonPhotoRequested && isWildNatureScene(clean);
  const ratio = (options.aspectRatio || "1:1").trim();

  if (options.isEdit) {
    if (nonPhotoRequested) {
      return (
        `Edit the attached photo accurately according to the user request while preserving identity and natural scene alignment. ` +
        `User request: ${clean}`
      );
    }
    if (options.forFallbackProvider) {
      return `${clean}, no watermark, no logo, no branding, no signature, no badge or overlay text unless the user explicitly asks for it, follow the user's prompt colors exactly, real DSLR photograph, photorealistic, ultra-detailed 8k, natural daylight, sharp focus on subject, authentic realistic textures, cinematic depth of field, balanced exposure and rich natural color grading, no cartoon, no illustration, no vector art, no anime, no CGI render, no 3D digital render, no painting, no clipart, no flat design, no blurry, no distorted text, no watermark, no logo`;
    }
    return (
      `Edit the attached photo accurately and photorealistically according to the user's request. ` +
      `Preserve the person's exact face, facial features, identity, expression, hair, skin tone, and pose unless explicitly asked to change them. ` +
      `Deliver award-winning 35mm DSLR photo quality with ultra-detailed realistic textures, natural lighting, sharp focus, balanced depth of field, and rich color grading. ` +
      `${banClause} User request: ${clean}`
    );
  }

  if (nonPhotoRequested) {
    return options.forFallbackProvider
      ? `${clean}, ultra-detailed, crisp professional composition, clean legible text space, rich color grading, no watermark, no logo, no branding, no signature`
      : `Create a high-craft professional graphic designer artwork matching the user's exact request with balanced ${ratio} composition, rich color grading, crisp detail, no watermark, no logo, no branding, no signature. User request: ${clean}`;
  }

  let natureSpecFull = "";
  let natureSpecConcise = "";

  if (wildNature) {
    natureSpecFull =
      "Scene composition: majestic snow-capped mountain peaks (pahad) towering in the background under crisp natural daylight sky, crystal-clear pristine freshwater mountain spring waterfall and river stream (chashma) cascading over smooth natural river stones and river pebbles with glistening ripples and reflections in the foreground, surrounded by towering lush green alpine pine, cedar, and deciduous forest trees (darakht) with authentic bark and pine needle textures, untouched natural wilderness, breathtaking depth and atmospheric perspective. ";
    natureSpecConcise =
      ", majestic snow-capped mountain peaks background, crystal-clear mountain spring waterfall and river stream over natural stones foreground with glistening ripples, lush alpine pine and cedar forest trees framing the scene, untouched natural wilderness";
  } else if (natureParkScene) {
    natureSpecFull =
      "Scene composition: majestic real snow-dusted mountains (pahad) towering in the background under crisp daylight sky, crystal-clear natural spring water (chashma pani — pure flowing stream and serene lake) in the center foreground with realistic water reflections, pebbles, and ripples, and a beautiful lush green park (khoobsurat park) framing both left and right sides with manicured lawns, leafy trees, blooming flowers, stone pathways, and park benches. ";
    natureSpecConcise =
      ", majestic snow-dusted mountains background, crystal-clear natural spring water stream foreground with realistic reflections and ripples, lush green park framing both left and right sides with manicured lawns trees flowers pathways and benches";
  }

  const posterSpecFull = poster
    ? `Composed by a senior graphic designer as a real-world photographic poster (${ratio} framing) with clean balanced negative space and an uncluttered area for clean legible title typography layout. `
    : "";

  const posterSpecConcise = poster
    ? ", professional graphic designer real photograph poster composition with clean legible text space"
    : "";

  if (options.forFallbackProvider) {
    return `${clean}, no watermark, no logo, no branding, no signature, no badge or overlay text unless the user explicitly asks for it, follow the user's prompt colors exactly, real DSLR photograph, photorealistic, ultra-detailed 8k, natural cinematic lighting, sharp focus, authentic realistic textures, depth of field, rich color grading${natureSpecConcise}${posterSpecConcise}, no cartoon, no illustration, no vector art, no anime, no CGI render, no painting, no clipart, no flat design, no blurry, no distorted text, no watermark, no logo`;
  }

  const lead = options.brief
    ? `Create an extraordinary real photograph immediately using sensible scenic and editorial defaults`
    : `Create a real-world full-frame DSLR photograph matching the user's exact request`;

  return (
    `${lead}. Photorealistic, ultra-detailed DSLR photo quality, natural cinematic lighting, natural daylight, sharp focus on subject, authentic realistic textures, shallow-to-balanced depth of field, and rich editorial color grading. ` +
    `${posterSpecFull}${natureSpecFull}${banClause} User request: ${clean}`
  );
}

export interface EnhanceLocalPromptOptions {
  backgroundOnly?: boolean;
  styleHint?: string;
}

/**
 * Local zero-network prompt enhancer for short English or Roman Urdu prompts.
 * Keeps the output concise and editable so users can tweak it before generating.
 */
export function enhanceLocalPrompt(
  rawPrompt: string,
  options: EnhanceLocalPromptOptions = {},
): string {
  const clean = (rawPrompt || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";

  const lower = clean.toLowerCase();
  const hasMountain = /\b(pahad|pahar|pahadon|mountain|mountains|peak|peaks|alpine|alps|himalaya|wadi|valley|kashmir|hunza|swat|naran|kaghan|murree)\b|پہاڑ|وادی/i.test(clean);
  const hasWater = /\b(jheel|lake|neeli|nehar|chashma|spring|river|darya|stream|waterfall|abshar|pani|paani)\b|جھیل|نہر|دریا|چشمہ|آبشار/i.test(clean);
  const hasSnow = /\b(barf|barfila|snow|snowy|glacier|ice|winter|sard)\b|برف/i.test(clean);
  const hasGreenery = /\b(hariyali|hara|hari|green|lush|forest|pine|trees?|darakht|park|garden|bagh|meadow|flowers?|phool)\b|ہریالی|سبز|درخت|باغ|پارک/i.test(clean);
  const hasMorning = /\b(subah|morning|sunrise|dawn|fajar|roshni)\b|صبح/i.test(clean);
  const hasEvening = /\b(shaam|evening|sunset|dusk|golden\s*hour|suraj)\b|شام|سورج/i.test(clean);
  const hasMist = /\b(dhund|mist|fog|clouds?|badal)\b|دھند|بادل/i.test(clean);
  const isRomanUrduScenic = ROMAN_URDU_SCENIC_RE.test(clean);
  const isPoster = isPosterRequest(clean);

  const details: string[] = [];
  if (hasMountain) {
    details.push(
      hasSnow || /\b(pyara|pyari|khoobsurat|khubsurat|manzar)\b/i.test(lower)
        ? "majestic snow-capped mountains towering beneath dramatic sunlit peaks"
        : "majestic rugged mountain ranges stretching across the horizon",
    );
  }
  if (hasWater || (hasMountain && isRomanUrduScenic && !/\b(park|garden|desert|registan)\b/i.test(lower))) {
    details.push("crystal-clear alpine lake reflection mirroring the sky and peaks");
  }
  if (hasGreenery || (hasMountain && isRomanUrduScenic)) {
    details.push("lush emerald green pine valleys and foreground meadows");
  }
  if (hasMorning) {
    details.push("crisp golden morning sunrise light with fresh atmospheric clarity");
  } else if (hasEvening) {
    details.push("warm golden hour sunset light casting dramatic highlights across the ridges");
  } else if (hasMountain || hasWater || isRomanUrduScenic) {
    details.push("warm golden light breaking softly across the landscape");
  }
  if (hasMist) {
    details.push("soft drifting mountain mist weaving through the lower valley");
  }

  if (options.styleHint?.trim()) {
    details.push(options.styleHint.trim().replace(/[.]+$/, ""));
  }

  const qualityParts = [
    "ultra-detailed photorealistic DSLR photograph",
    "natural cinematic lighting",
    "sharp focus and authentic textures",
    "balanced composition and rich color grading",
  ];
  if (isPoster && !options.backgroundOnly) {
    qualityParts.push("clean balanced poster composition with generous visual breathing room");
  }
  if (options.backgroundOnly) {
    qualityParts.push(
      "background-only artwork, no text, no letters, no numbers, no logos, no watermark",
    );
  } else {
    qualityParts.push("no watermark, no logo, no distortion");
  }

  const expandedSubject = details.length > 0 ? details.join(", ") : "";
  const combined = expandedSubject
    ? `${clean} — ${expandedSubject}, ${qualityParts.join(", ")}`
    : `${clean}, ${qualityParts.join(", ")}`;

  return combined.replace(/\s+/g, " ").trim();
}

