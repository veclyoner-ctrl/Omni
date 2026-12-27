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
  /\b(park|garden|bagh|baagh|trees?|forest|meadow|lawn|grass|green|hara|hari|foliage|picnic|flowers?|phool|bench|benches|pathway|pathways|khoobsurat|khubsurat)\b/i;
const URDU_PARK_CUE_RE = /(پارک|باغ|درخت|سبز|پھول|خوبصورت)/;

export const PHOTOREALISTIC_BAN_CLAUSE =
  "Strictly no cartoon, no illustration, no vector art, no anime, no CGI render, no painting, no clipart, no flat design.";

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

  const nonPhotoRequested = hasExplicitNonPhotoStyle(clean);
  const poster = options.isPoster ?? isPosterRequest(clean);
  const natureParkScene = !nonPhotoRequested && isNatureParkPosterScene(clean);
  const ratio = (options.aspectRatio || "1:1").trim();

  if (options.isEdit) {
    if (nonPhotoRequested) {
      return (
        `Edit the attached photo accurately according to the user request while preserving identity and natural scene alignment. ` +
        `User request: ${clean}`
      );
    }
    if (options.forFallbackProvider) {
      return `${clean}, photorealistic, ultra-detailed, DSLR photo quality, natural cinematic lighting, realistic textures, rich color grading, no cartoon, no illustration, no vector art, no anime, no CGI render, no painting, no clipart, no flat design`;
    }
    return (
      `Edit the attached photo accurately and photorealistically according to the user's request. ` +
      `Preserve the person's exact face, facial features, identity, expression, hair, skin tone, and pose unless explicitly asked to change them. ` +
      `Deliver DSLR photo quality with ultra-detailed realistic textures, natural cinematic lighting, balanced depth of field, and rich color grading. ` +
      `${PHOTOREALISTIC_BAN_CLAUSE} User request: ${clean}`
    );
  }

  if (nonPhotoRequested) {
    return options.forFallbackProvider
      ? `${clean}, ultra-detailed, crisp professional composition, clean legible text space, rich color grading`
      : `Create a high-craft professional graphic designer artwork matching the user's exact request with balanced ${ratio} composition, rich color grading, and crisp detail. User request: ${clean}`;
  }

  const natureSpecFull = natureParkScene
    ? `Scene composition: majestic real snow-dusted mountains (pahad) towering in the background under crisp daylight sky, crystal-clear natural spring water (chashma pani — pure flowing stream and serene lake) in the center foreground with realistic water reflections, pebbles, and ripples, and a beautiful lush green park (khoobsurat park) framing both left and right sides with manicured lawns, leafy trees, blooming flowers, stone pathways, and park benches. `
    : "";

  const natureSpecConcise = natureParkScene
    ? ", majestic snow-dusted mountains background, crystal-clear natural spring water stream foreground with realistic reflections and ripples, lush green park framing both left and right sides with manicured lawns trees flowers pathways and benches"
    : "";

  const posterSpecFull = poster
    ? `Composed by a senior graphic designer as a real-world photographic poster (${ratio} framing) with clean balanced negative space and an uncluttered area for clean legible title typography layout. `
    : "";

  const posterSpecConcise = poster
    ? ", professional graphic designer real photograph poster composition with clean legible text space"
    : "";

  if (options.forFallbackProvider) {
    return `${clean}, real DSLR photograph, photorealistic, ultra-detailed 8k, natural cinematic lighting, realistic textures, depth of field, rich color grading${natureSpecConcise}${posterSpecConcise}, no cartoon, no illustration, no vector art, no anime, no CGI render, no painting, no clipart, no flat design`;
  }

  const lead = options.brief
    ? `Create an extraordinary real photograph immediately using sensible scenic and editorial defaults`
    : `Create a real-world full-frame DSLR photograph matching the user's exact request`;

  return (
    `${lead}. Photorealistic, ultra-detailed DSLR photo quality, natural cinematic lighting, authentic natural textures, shallow-to-balanced depth of field, and rich editorial color grading. ` +
    `${posterSpecFull}${natureSpecFull}${PHOTOREALISTIC_BAN_CLAUSE} User request: ${clean}`
  );
}
