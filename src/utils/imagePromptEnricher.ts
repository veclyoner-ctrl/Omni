export interface EnrichImagePromptOptions {
  aspectRatio?: string;
  isEdit?: boolean;
  isPoster?: boolean;
  brief?: boolean;
  forFallbackProvider?: boolean;
}

const EXPLICIT_NON_PHOTO_STYLE_RE =
  /\b(cartoon|anime|manga|ghibli|comic|sketch|pencil\s+sketch|oil\s+painting|watercolor|clipart|vector|pixel\s+art|sticker|caricature|flat(?:\s+design|\s+style|\s+logo|\s+icon)?|2d\b|minimal(?:ist)?\s+(?:flat|vector|illustration)|digital\s+art|illustration)\b/i;
const FLAT_OR_MINIMAL_SUPPRESS_3D_RE =
  /\b(flat(?:\s+design|\s+style|\s+logo|\s+icon)?|minimal|minimalist|vector|cartoon|2d)\b/i;
const URDU_NON_PHOTO_RE = /(کارٹون|اسکیچ|ڈرائنگ|پینٹنگ)/;

export const DEFAULT_3D_QUALITY_CLAUSE =
  "ultra-detailed 3D professional render, photorealistic, realistic materials and textures, studio lighting, soft shadows, depth of field, sharp focus, premium advertising quality";

export const FOOD_3D_QUALITY_CLAUSE =
  "mouth-watering photorealistic 3D food photography, steam, melted cheese pull, glossy textures";

const FOOD_OR_RESTAURANT_RE =
  /\b(food|restaurant|menu|burger|pizza|fries|cheese\s*fries|shawarma|biryani|grill|bbq|kebab|steak|chicken|dessert|cake|bakery|cafe|coffee|combo|platter|cold\s*drink|soda|cola|beverage|fast\s*food)\b|کھانا|برگر|پیزا/i;

const POSTER_CUE_RE =
  /\b(poster|banner|flyer|brochure|thumbnail|header|billboard|cover|ad\s+poster)\b/i;
const URDU_POSTER_CUE_RE = /(پوسٹر|بینر|فلائر|تھمب نیل)/;

const MOUNTAIN_CUE_RE =
  /\b(pahad|pahar|pahadon|mountain|mountains|hill|hills|peak|peaks|alps|alpine|valley|wadi|barf|barfila|snow|kashmir|murree|swat|hunza|naran|kaghan)\b/i;
const URDU_MOUNTAIN_CUE_RE = /(پہاڑ|وادی|کوہ|برف)/;

const WATER_CUE_RE =
  /\b(chashma|chashme|spring|spring\s*water|pani|paani|nehar|nahar|nahr|canal|river|darya|lake|jheel|stream|waterfall|abshar|neeli|neela|clear\s+water)\b/i;
const URDU_WATER_CUE_RE = /(چشمہ|نہر|دریا|جھیل|پانی|نیلی|آبشار)/;

// Real flora/park nouns ONLY — do NOT match generic adjectives like pyara/khoobsurat/manzar/subah/shaam!
const PARK_CUE_RE =
  /\b(park|garden|bagh|baagh|trees?|darakht|drakht|darakhton|drakhton|ped|podhe|forest|meadow|lawn|grass|green|hara|hari|hariyali|foliage|picnic|flowers?|phool|bench|benches|pathway|pathways)\b/i;
const URDU_PARK_CUE_RE = /(پارک|باغ|درخت|سبز|پھول|ہریالی)/;

const EXPLICIT_PARK_ONLY_RE =
  /\b(park|garden|bagh|baagh|lawn|picnic|bench|benches|pathway|pathways)\b|پارک|باغ|بینچ/i;

const WILD_FLORA_RE =
  /\b(trees?|forest|darakht|drakht|darakhton|drakhton|ped|podhe|jungle|pine|pines|cedar|cedars|alpine)\b|درخت|جنگل/i;

const NO_TEXT_DIRECTIVE_RE =
  /\b(no\s+text|without\s+text|no\s+words?|no\s+letters?|no\s+typography|no\s+captions?|no\s+headings?|no\s+titles?|textless|text[\s\-]*free|blank\s+poster|bina\s+text|bina\s+likh(?:ai|awat)|bina\s+alfaz|bina\s+words?|baghair\s+text|baghair\s+likh(?:ai|awat)|text\s+nahi|likhai\s+nahi|koi\s+text\s+nahi)\b|بغیر\s*(?:متن|ٹیکسٹ|تحریر)|ٹیکسٹ\s*نہیں|کوئی\s*تحریر\s*نہیں/i;

const NO_LOGO_DIRECTIVE_RE =
  /\b(no\s+logos?|without\s+logos?|bina\s+logos?|baghair\s+logos?|logo\s+nahi|koi\s+logo\s+nahi)\b|بغیر\s*لوگو|لوگو\s*نہیں/i;

const LOGO_REQUEST_RE = /\b(logo|emblem|brand\s+mark|monogram)\b|لوگو/i;

const EXPLICIT_LIGHTING_OR_MOOD_RE =
  /\b(night|raat|dark|andhera|neon|sunset|shaam|evening|dusk|sunrise|dawn|subah|morning|candle|glow|moody|noir|studio|indoor|pastel|bright|white\s+background|black\s+background|golden\s+hour)\b|رات|شام|صبح|اندھیرا/i;

const EXCLUDED_WATER_RE =
  /\b(?:no|without|bina|baghair)\s+(?:any\s+)?(?:water|pani|paani|lake|jheel|river|darya|stream|waterfall|nehar|chashma)\b|\bkoi\s+(?:water|pani|paani|lake|jheel|river|darya|stream|waterfall|nehar|chashma)\s+(?:nahi|nhi|nahin)\b/i;
const EXCLUDED_SNOW_RE =
  /\b(?:no|without|bina|baghair)\s+(?:any\s+)?(?:snow|barf|ice|glacier)\b|\bkoi\s+(?:snow|barf|ice|glacier)\s+(?:nahi|nhi|nahin)\b/i;
const EXCLUDED_TREES_RE =
  /\b(?:no|without|bina|baghair)\s+(?:any\s+)?(?:trees?|darakht|forest|park|garden|green|hariyali|greenery|flowers?)\b|\bkoi\s+(?:trees?|darakht|forest|park|garden|green|hariyali|greenery|flowers?)\s+(?:nahi|nhi|nahin)\b/i;
const EXCLUDED_MOUNTAIN_RE =
  /\b(?:no|without|bina|baghair)\s+(?:any\s+)?(?:mountain|mountains|pahad|pahar|hills?|valley|wadi|scenery|manzar)\b|\bkoi\s+(?:mountain|mountains|pahad|pahar|hills?|valley|wadi|scenery|manzar)\s+(?:nahi|nhi|nahin)\b/i;

const STRICT_EXCLUSION_CUE_RE =
  /\b(no\s+\w+|without\s+\w+|bina\s+\w+|baghair\s+\w+|sirf\s+\w+|only\s+\w+|exclude\s+\w+|don['’]?t\s+(?:add|include|show|use))\b|بغیر|نہیں|صرف/i;

export const PHOTOREALISTIC_BAN_CLAUSE =
  "Award-winning professional image, best-in-class composition, lighting, color and detail. TEXT OVERLAY EXACT: render only the exact words the user asked for, letter-for-letter, in the exact language/script asked (English=English, Roman Urdu=Roman Latin letters, Urdu=Urdu script); never invent, translate, add or misspell text; absolutely no Chinese/CJK characters, no gibberish, no fake letters. Clean image with absolutely no watermark, no logo, no branding, no signature, no badge or overlay text (unless the user explicitly asks for visible text/logo). Follow the user's prompt exactly, including its colors and style; do not force dark or golden colors into the image. Strictly no cartoon, no illustration, no vector art, no anime, no CGI render, no painting, no clipart, no flat design, no blurry, no distorted text, no watermark, no logo.";

export function hasNoTextDirective(prompt: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  return NO_TEXT_DIRECTIVE_RE.test(clean);
}

export function hasNoLogoDirective(prompt: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  return NO_LOGO_DIRECTIVE_RE.test(clean);
}

export function hasExplicitExclusionDirective(prompt: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  return STRICT_EXCLUSION_CUE_RE.test(clean);
}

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
  if (EXCLUDED_WATER_RE.test(clean) || EXCLUDED_TREES_RE.test(clean) || EXCLUDED_MOUNTAIN_RE.test(clean)) {
    return false;
  }
  const hasMountain = MOUNTAIN_CUE_RE.test(clean) || URDU_MOUNTAIN_CUE_RE.test(clean);
  const hasWater = WATER_CUE_RE.test(clean) || URDU_WATER_CUE_RE.test(clean);
  const hasFlora = WILD_FLORA_RE.test(clean);
  const count = Number(hasMountain) + Number(hasWater) + Number(hasFlora);
  return count >= 2;
}

export function isNatureParkPosterScene(prompt: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  if (
    EXCLUDED_WATER_RE.test(clean) ||
    EXCLUDED_TREES_RE.test(clean) ||
    EXCLUDED_MOUNTAIN_RE.test(clean)
  ) {
    return false;
  }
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
  const posterBackgroundOnly = clean.includes("POSTER_BACKGROUND_ONLY_NO_TEXT"); const subjectLock = /\b(poster|banner|thumbnail|logo|emblem)\b/i.test(clean) ? ", MAIN SUBJECT LOCK: every named object must be huge, sharp, unmistakable and fill the center foreground; for a logo combine all named objects into one clear emblem; for banner/thumbnail show the named subject close-up filling most of the frame, not a distant generic scene." : "";
  const noTextRequested = posterBackgroundOnly || hasNoTextDirective(clean);
  const noLogoRequested = hasNoLogoDirective(clean);
  const wantsLogo = !noLogoRequested && LOGO_REQUEST_RE.test(clean);
  const explicitMood = EXPLICIT_LIGHTING_OR_MOOD_RE.test(clean);
  const hasExclusions = hasExplicitExclusionDirective(clean);

  const noMountainsRequested = EXCLUDED_MOUNTAIN_RE.test(clean);
  const hasWhiteOrLightBg =
    /\b(white\s+background|plain\s+white|safed\s+background|light\s+background|cream\s+background)\b/i.test(
      clean,
    );

  const literalDirective = noMountainsRequested
    ? "Follow the user's exact command literally and completely: preserve exact subject, objects, colors, layout, and every inclusion and exclusion. Do not add unrequested backgrounds, brands, restaurants, academies, people, objects, or invented text."
    : "Follow the user's exact command literally and completely: preserve exact subject, objects, people, names, numbers, dates, prices, colors, style, mood, layout, language/script, and every inclusion and exclusion (such as 'no text', 'bina logo', or 'sirf ...'). Do not add unrequested scenery, brands, restaurants, academies, people, objects, or invented text.";

  const exclusionClauses: string[] = [];
  if (noTextRequested) {
    exclusionClauses.push(
      posterBackgroundOnly
        ? hasWhiteOrLightBg
          ? "BACKGROUND ONLY: absolutely no text, no letters, no words, no numbers, no typography, no signage, no watermark; keep the requested plain white background clean."
          : "BACKGROUND ONLY: absolutely no text, no letters, no words, no numbers, no typography, no signage, no watermark; leave clean uncluttered space for exact typography overlaid afterwards."
        : "STRICT NO-TEXT RULE: render zero text, zero letters, zero words, zero numbers, zero captions, zero typography anywhere in the image.",
    );
  }
  if (noLogoRequested) {
    exclusionClauses.push(
      "STRICT NO-LOGO RULE: render zero logos, zero brand marks, zero emblems, zero badges, zero watermarks.",
    );
  }

  const banClause = posterBackgroundOnly
    ? exclusionClauses.join(" ")
    : noTextRequested || noLogoRequested
    ? `${literalDirective} ${exclusionClauses.join(" ")} Award-winning professional image quality, clean composition, no watermark.`
    : PHOTOREALISTIC_BAN_CLAUSE;

  const nonPhotoRequested = hasExplicitNonPhotoStyle(clean);
  const suppress3dStyle = nonPhotoRequested || FLAT_OR_MINIMAL_SUPPRESS_3D_RE.test(clean) || !/3d|three dimensional/i.test(clean);
  const isFoodScene = !nonPhotoRequested && FOOD_OR_RESTAURANT_RE.test(clean);
  const isPizzaPressLayout =
    /\bpizza\s+press\b/i.test(clean) ||
    (/\bpizza\b/i.test(clean) &&
      /\bburger\b/i.test(clean) &&
      /\bfries\b/i.test(clean) &&
      /\bshawarma\b/i.test(clean) &&
      /\b(?:cold\s*drink|drink|soda|cola|beverage)\b/i.test(clean));
  const poster = options.isPoster ?? isPosterRequest(clean);
  const natureParkScene =
    !nonPhotoRequested && !hasExclusions && !noMountainsRequested && isNatureParkPosterScene(clean);
  const wildNature =
    !nonPhotoRequested && !hasExclusions && !noMountainsRequested && isWildNatureScene(clean);
  const ratio = (options.aspectRatio || "1:1").trim();

  if (options.isEdit) {
    if (nonPhotoRequested) {
      return (
        `Edit the attached photo accurately according to the user request while preserving identity and natural scene alignment. ` +
        `${literalDirective} User request: ${clean}${subjectLock}`
      );
    }
    if (options.forFallbackProvider) {
      return `${clean}${subjectLock}, ${literalDirective}, no watermark${noLogoRequested ? ", no logo" : wantsLogo ? "" : ", no logo"}${noTextRequested ? ", strictly no text, no letters, no words" : ""}, real DSLR photograph, photorealistic, ultra-detailed 8k${explicitMood ? "" : ", natural daylight"}, sharp focus on subject, authentic realistic textures, cinematic depth of field, balanced exposure and rich natural color grading, no cartoon, no illustration, no vector art, no anime, no CGI render, no painting, no clipart, no flat design, no blurry, no distorted text, no watermark`;
    }
    return (
      `Edit the attached photo accurately and photorealistically according to the user's request. ` +
      `Preserve the person's exact face, facial features, identity, expression, hair, skin tone, and pose unless explicitly asked to change them. ` +
      `Deliver award-winning 35mm DSLR photo quality with ultra-detailed realistic textures, ${explicitMood ? "lighting matching the user request" : "natural lighting"}, sharp focus, balanced depth of field, and rich color grading. ` +
      `${banClause} User request: ${clean}${subjectLock}`
    );
  }

  if (wantsLogo && !poster) {
    const textPart = noTextRequested
      ? ", icon mark only, strictly no text, no letters, no words"
      : ", include only the exact brand text requested with crisp modern lettering below the emblem";
    if (suppress3dStyle) {
      if (options.forFallbackProvider) {
        return `${clean}${subjectLock}, minimal clean centered vector brand logo emblem on solid clean background, sharp geometric lines, balanced negative space${textPart}, no photo scenery, no landscape, no watermark, no signature`;
      }
      return (
        `Create a crisp minimalist centered brand logo emblem / monogram mark with clean geometric balance on a clean solid background (${ratio} square framing). ` +
        `Focus strictly on the logo mark and any exact brand name requested; do not add scenic landscapes or unrelated backgrounds. ` +
        `${banClause} User request: ${clean}${subjectLock}`
      );
    }
    if (options.forFallbackProvider) {
      return `${clean}${subjectLock}, premium 3D glossy emblem with depth, bevel, and soft shadow, centered on clean studio background, ${DEFAULT_3D_QUALITY_CLAUSE}${textPart}, no photo scenery, no landscape, no watermark, no signature`;
    }
    return (
      `Create a premium 3D glossy emblem with depth, bevel, and soft shadow, centered on a clean background matching the user's request (${ratio} framing). ` +
      `${DEFAULT_3D_QUALITY_CLAUSE}. ` +
      `Focus strictly on the 3D emblem/logo subject requested; do not add scenic landscapes or unrelated backgrounds. ` +
      `${banClause} User request: ${clean}${subjectLock}`
    );
  }

  if (nonPhotoRequested) {
    const logoTail = noLogoRequested
      ? ", strictly no logo, no branding"
      : wantsLogo
      ? ""
      : ", no logo, no branding";
    const textTail = noTextRequested
      ? ", strictly no text, no letters, no words"
      : ", clean legible text space";
    return options.forFallbackProvider
      ? `${clean}, follow user command literally, ultra-detailed, crisp professional composition${textTail}, rich color grading, no watermark${logoTail}, no signature`
      : `Create a high-craft professional graphic designer artwork matching the user's exact request with balanced ${ratio} composition, rich color grading, crisp detail, no watermark${logoTail}, no signature. ${literalDirective} User request: ${clean}${subjectLock}`;
  }

  let natureSpecFull = "";
  let natureSpecConcise = "";

  if (wildNature) {
    const includeWater = WATER_CUE_RE.test(clean) || URDU_WATER_CUE_RE.test(clean);
    const includeMountain = MOUNTAIN_CUE_RE.test(clean) || URDU_MOUNTAIN_CUE_RE.test(clean);
    const includeFlora = WILD_FLORA_RE.test(clean);
    const fullParts: string[] = [];
    const conciseParts: string[] = [];
    if (includeMountain) {
      fullParts.push("majestic snow-capped mountain peaks (pahad) towering in the background under crisp natural daylight sky");
      conciseParts.push("majestic snow-capped mountain peaks background");
    }
    if (includeWater) {
      fullParts.push("crystal-clear pristine freshwater mountain spring waterfall and river stream (chashma) cascading over smooth natural river stones and river pebbles with glistening ripples and reflections in the foreground");
      conciseParts.push("crystal-clear mountain spring waterfall and river stream over natural stones foreground with glistening ripples");
    }
    if (includeFlora) {
      fullParts.push("surrounded by towering lush green alpine pine, cedar, and deciduous forest trees (darakht) with authentic bark and pine needle textures, untouched natural wilderness, breathtaking depth and atmospheric perspective");
      conciseParts.push("lush alpine pine and cedar forest trees framing the scene, untouched natural wilderness");
    }
    if (fullParts.length > 0) {
      natureSpecFull = `Scene composition: ${fullParts.join(", ")}. `;
      natureSpecConcise = `, ${conciseParts.join(", ")}`;
    }
  } else if (natureParkScene) {
    natureSpecFull =
      "Scene composition: majestic real snow-dusted mountains (pahad) towering in the background under crisp daylight sky, crystal-clear natural spring water (chashma pani — pure flowing stream and serene lake) in the center foreground with realistic water reflections, pebbles, and ripples, and a beautiful lush green park (khoobsurat park) framing both left and right sides with manicured lawns, leafy trees, blooming flowers, stone pathways, and park benches. ";
    natureSpecConcise =
      ", majestic snow-dusted mountains background, crystal-clear natural spring water stream foreground with realistic reflections and ripples, lush green park framing both left and right sides with manicured lawns trees flowers pathways and benches";
  }

  const foodSpecFull = isFoodScene && !suppress3dStyle ? `${FOOD_3D_QUALITY_CLAUSE}. ` : "";
  const foodSpecConcise = isFoodScene && !suppress3dStyle ? `, ${FOOD_3D_QUALITY_CLAUSE}` : "";
  const pizzaPressSpecFull = isPizzaPressLayout
    ? "Hero restaurant layout: clean top header area reserved for big brand headline; center studio showcase featuring all five items clearly arranged together — large gourmet melted-cheese pizza in the center surrounded by crispy golden cheese fries, juicy gourmet burger, toasted shawarma wrap, and chilled cold drink bottle/glass with condensation droplets (show all 5 items clearly, no extra unrelated dishes); clean bottom footer zone. "
    : "";
  const pizzaPressSpecConcise = isPizzaPressLayout
    ? ", top header space for brand title, center food showcase with large pizza in center, cheese fries, burger, shawarma, and chilled cold drink, bottom footer space"
    : "";

  const posterSpecFull =
    poster && !noTextRequested
      ? `Composed by a senior graphic designer as a real-world photographic poster (${ratio} framing) with clean balanced negative space and an uncluttered area for clean legible title typography layout. `
      : poster && noTextRequested
      ? `Composed as a clean ${ratio} poster visual with zero text overlay anywhere. `
      : "";

  const posterSpecConcise =
    poster && !noTextRequested
      ? ", professional graphic designer real photograph poster composition with clean legible text space"
      : poster && noTextRequested
      ? ", clean poster visual composition with strictly no text"
      : "";

  if (options.forFallbackProvider) {
    const logoPart = noLogoRequested
      ? ", no logo, no branding"
      : wantsLogo
      ? ""
      : ", no logo, no branding";
    const textPart = noTextRequested
      ? ", strictly no text, no letters, no words, no numbers"
      : ", no badge or overlay text unless asked";
    const qualityBase = "real DSLR photograph, photorealistic, ultra-detailed 8k, crisp sharp focus";
    const quality3dTail = suppress3dStyle ? "" : `, ${DEFAULT_3D_QUALITY_CLAUSE}`;
    return `${clean}${subjectLock}, no watermark${logoPart}, no signature, ${qualityBase}${foodSpecConcise}${pizzaPressSpecConcise}${natureSpecConcise}${posterSpecConcise}, no cartoon, no illustration, no vector art, no anime, no CGI render, no painting, no clipart, no flat design, no blurry, no distorted text${quality3dTail}, follow prompt colors and exclusions exactly${textPart}`;
  }

  const lead = suppress3dStyle
    ? "Create a crisp professional clean image matching the user's exact request"
    : "Create a real-world full-frame DSLR photograph and ultra-detailed 3D professional render matching the user's exact request";
  const lightingClause = hasWhiteOrLightBg
    ? "studio lighting strictly matching the requested clean white/light background"
    : explicitMood
    ? "lighting and mood strictly matching the user's request"
    : "natural cinematic lighting, studio highlights";

  const qualityBlock = suppress3dStyle
    ? `Crisp clean photorealistic DSLR photo quality, soft shadows, depth of field, sharp focus, realistic materials and textures, studio lighting, premium advertising quality, ${lightingClause}, sharp focus, authentic textures, rich color grading.`
    : `Photorealistic, ultra-detailed DSLR photo quality, ${DEFAULT_3D_QUALITY_CLAUSE}, ${lightingClause}, rich color grading.`;

  return (
    `${lead}. ${qualityBlock} ` +
    `${foodSpecFull}${pizzaPressSpecFull}${posterSpecFull}${natureSpecFull}${banClause} User request: ${clean}${subjectLock}`
  );
}

export interface EnhanceLocalPromptOptions {
  backgroundOnly?: boolean;
  styleHint?: string;
}

/**
 * Local zero-network prompt enhancer for short English or Roman Urdu prompts.
 * Strict exact-command contract:
 * - Preserves the user's original command, quoted text, language/script, and exclusions verbatim.
 * - ONLY adds non-contradictory technical quality/composition detail.
 * - NEVER injects restaurant, academy, people, objects, or unrequested scenery.
 * - If adding styleHint would conflict with the user's exclusions or explicit style, ignores styleHint.
 */
export function enhanceLocalPrompt(
  rawPrompt: string,
  options: EnhanceLocalPromptOptions = {},
): string {
  const clean = (rawPrompt || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";

  const lower = clean.toLowerCase();
  const nonPhotoRequested = hasExplicitNonPhotoStyle(clean);
  const suppress3dStyle = nonPhotoRequested || FLAT_OR_MINIMAL_SUPPRESS_3D_RE.test(clean) || !/3d|three dimensional/i.test(clean);
  const isFoodScene = !nonPhotoRequested && FOOD_OR_RESTAURANT_RE.test(clean);
  const noTextRequested = Boolean(options.backgroundOnly) || hasNoTextDirective(clean);
  const noLogoRequested = hasNoLogoDirective(clean);
  const wantsLogo = !noLogoRequested && LOGO_REQUEST_RE.test(clean);
  const hasQuotedText = /["“”'‘’][^"“”'‘’]{2,}["“”'‘’]/.test(clean);
  const isPoster = isPosterRequest(clean);
  const hasExclusions = hasExplicitExclusionDirective(clean);

  const hasMountain =
    !EXCLUDED_MOUNTAIN_RE.test(clean) &&
    /\b(pahad|pahar|pahadon|mountain|mountains|peak|peaks|alpine|alps|himalaya|wadi|valley|kashmir|hunza|swat|naran|kaghan|murree)\b|پہاڑ|وادی/i.test(
      clean,
    );
  const hasExplicitWater =
    !EXCLUDED_WATER_RE.test(clean) &&
    /\b(jheel|lake|neeli|nehar|chashma|spring|river|darya|stream|waterfall|abshar|pani|paani)\b|جھیل|نہر|دریا|چشمہ|آبشار/i.test(
      clean,
    );
  const hasSnow =
    !EXCLUDED_SNOW_RE.test(clean) &&
    /\b(barf|barfila|snow|snowy|glacier|ice|winter|sard)\b|برف/i.test(clean);
  const hasGreenery =
    !EXCLUDED_TREES_RE.test(clean) &&
    /\b(hariyali|hara|hari|green|lush|forest|pine|trees?|darakht|park|garden|bagh|meadow|flowers?|phool)\b|ہریالی|سبز|درخت|باغ|پارک/i.test(
      clean,
    );
  const hasMorning = /\b(subah|morning|sunrise|dawn|fajar|roshni)\b|صبح/i.test(clean);
  const hasEvening = /\b(shaam|evening|sunset|dusk|golden\s*hour|suraj)\b|شام|سورج/i.test(clean);
  const hasMist = /\b(dhund|mist|fog|clouds?|badal)\b|دھند|بادل/i.test(clean);
  const hasScenicAdjective = /\b(pyara|pyari|khoobsurat|khubsurat|manzar|haseen)\b/i.test(lower);

  const details: string[] = [];
  if (hasMountain) {
    details.push(
      hasSnow || (hasScenicAdjective && !EXCLUDED_SNOW_RE.test(clean))
        ? "majestic snow-capped mountains towering beneath dramatic sunlit peaks"
        : "majestic rugged mountain ranges stretching across the horizon",
    );
  }
  // Only add alpine lake when user asked for water OR explicitly asked for classic scenic mountain view WITHOUT excluding water.
  if (
    hasExplicitWater ||
    (hasMountain &&
      hasScenicAdjective &&
      !EXCLUDED_WATER_RE.test(clean) &&
      !/\b(park|garden|desert|registan|sirf|only)\b/i.test(lower))
  ) {
    details.push("crystal-clear alpine lake reflection mirroring the sky and peaks");
  }
  if (
    hasGreenery ||
    (hasMountain &&
      hasScenicAdjective &&
      !EXCLUDED_TREES_RE.test(clean) &&
      !/\b(desert|registan|sirf|only)\b/i.test(lower))
  ) {
    details.push("lush emerald green pine valleys and foreground meadows");
  }
  if (hasMorning) {
    details.push("crisp golden morning sunrise light with fresh atmospheric clarity");
  } else if (hasEvening) {
    details.push("warm golden hour sunset light casting dramatic highlights across the ridges");
  } else if (hasMountain && hasScenicAdjective && !EXPLICIT_LIGHTING_OR_MOOD_RE.test(clean)) {
    details.push("warm golden light breaking softly across the landscape");
  }
  if (hasMist) {
    details.push("soft drifting mountain mist weaving through the lower valley");
  }

  // Only apply an explicit user-selected styleHint if it doesn't conflict with the command.
  const styleHint = options.styleHint?.trim().replace(/[.]+$/, "") || "";
  if (styleHint && !hasExclusions && !nonPhotoRequested) {
    const styleMentionsScenery = /\b(mountain|lake|pine|valley|snow|alpine|landscape)\b/i.test(styleHint);
    const userMentionsScenery = hasMountain || hasExplicitWater || hasGreenery;
    if (!styleMentionsScenery || userMentionsScenery) {
      details.push(styleHint);
    }
  }

  // Non-contradictory technical quality terms only.
  const qualityParts: string[] = suppress3dStyle
    ? ["photorealistic DSLR photo quality", "high-resolution crisp detail", "clean balanced composition", "rich color fidelity"]
    : [
        DEFAULT_3D_QUALITY_CLAUSE,
        ...(isFoodScene ? [FOOD_3D_QUALITY_CLAUSE] : []),
        ...(wantsLogo && !isPoster
          ? ["premium 3D glossy emblem with depth, bevel, and soft shadow, centered"]
          : []),
        EXPLICIT_LIGHTING_OR_MOOD_RE.test(clean)
          ? "lighting strictly matching the prompt"
          : "natural cinematic lighting",
      ];

  if (isPoster && !noTextRequested) {
    qualityParts.push("clean balanced poster composition with generous visual breathing room");
  }
  if (hasQuotedText && !noTextRequested) {
    qualityParts.push("preserve all quoted text and language/script verbatim without adding extra text");
  }
  if (options.backgroundOnly) {
    qualityParts.push(
      "background-only artwork, no text, no letters, no numbers, no logos, no watermark",
    );
  } else {
    if (noTextRequested) {
      qualityParts.push("strictly no text, no letters, no words, no numbers");
    }
    if (noLogoRequested) {
      qualityParts.push("strictly no logo, no branding, no emblem");
    }
    qualityParts.push(
      wantsLogo || noLogoRequested ? "no watermark, no distortion" : "no watermark, no distortion",
    );
  }

  const expandedSubject = details.length > 0 ? details.join(", ") : "";
  const combined = expandedSubject
    ? `${clean} — ${expandedSubject}, ${qualityParts.join(", ")}`
    : `${clean}, ${qualityParts.join(", ")}`;

  return combined.replace(/\s+/g, " ").trim();
}
