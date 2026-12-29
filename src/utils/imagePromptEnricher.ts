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
  /\b(pahad|pahar|pahadon|mountain|mountains|hill|hills|peak|peaks|alps|valley|wadi|kashmir|murree|swat|hunza|naran|kaghan)\b/i;
const URDU_MOUNTAIN_CUE_RE = /(پہاڑ|وادی|کوہ)/;

const WATER_CUE_RE =
  /\b(chashma|chashme|spring|spring\s*water|pani|paani|nehar|nahar|nahr|canal|river|darya|lake|jheel|stream|waterfall|abshar|neeli|neela|clear\s+water)\b/i;
const URDU_WATER_CUE_RE = /(چشمہ|نہر|دریا|جھیل|پانی|نیلی|آبشار)/;

const PARK_CUE_RE =
  /\b(park|garden|bagh|baagh|trees?|darakht|drakht|darakhton|drakhton|ped|podhe|forest|meadow|lawn|grass|green|hara|hari|foliage|picnic|flowers?|phool|bench|benches|pathway|pathways|khoobsurat|khubsurat)\b/i;
const URDU_PARK_CUE_RE = /(پارک|باغ|درخت|سبز|پھول|خوبصورت)/;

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
