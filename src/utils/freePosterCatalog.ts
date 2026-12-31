import {
  POLLINATIONS_IMAGE_BASE_URL,
  POLLINATIONS_IMAGE_MODELS,
} from "./modelConfig.ts";

export const POLLINATIONS_FLUX_BASE_URL = POLLINATIONS_IMAGE_BASE_URL;

export const WATERMARK_CROP_BOTTOM_FRACTION = 0.1;

export interface WatermarkCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: 0;
  dy: 0;
  dw: number;
  dh: number;
  usableHeight: number;
}

/**
 * Computes a Pollinations request height with extra bottom margin so removing
 * the bottom attribution strip (default 10%) preserves the target resolution
 * and aspect ratio without vertical distortion.
 */
export function computeWatermarkFreeRequestHeight(
  targetHeight: number,
  bottomCropFraction = WATERMARK_CROP_BOTTOM_FRACTION,
): number {
  const safeTarget = Math.max(512, Math.min(2048, Math.round(targetHeight || 1350)));
  const safeFraction = Math.max(0.08, Math.min(0.25, bottomCropFraction));
  return Math.min(2048, Math.ceil(safeTarget / (1 - safeFraction)));
}

/**
 * Computes a centered cover-crop source rect strictly inside the top (1 - bottomCropFraction)
 * portion of the image, excluding the bottom provider watermark strip, mapped to exact
 * targetWidth x targetHeight destination pixels.
 */
export function computeWatermarkCropRect(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
  bottomCropFraction = WATERMARK_CROP_BOTTOM_FRACTION,
): WatermarkCropRect {
  const safeSrcW = Math.max(1, Math.floor(srcWidth));
  const safeSrcH = Math.max(1, Math.floor(srcHeight));
  const safeTargetW = Math.max(1, Math.round(targetWidth));
  const safeTargetH = Math.max(1, Math.round(targetHeight));
  const safeFraction = Math.max(0.08, Math.min(0.25, bottomCropFraction));

  // Strictly exclude the bottom attribution/watermark strip.
  const usableHeight = Math.max(1, Math.floor(safeSrcH * (1 - safeFraction)));

  const srcAspect = safeSrcW / usableHeight;
  const targetAspect = safeTargetW / safeTargetH;

  let sx = 0;
  let sy = 0;
  let sw = safeSrcW;
  let sh = usableHeight;

  if (srcAspect > targetAspect) {
    // Source usable region is wider than target — crop left/right equally.
    sw = Math.max(1, Math.floor(usableHeight * targetAspect));
    sx = Math.max(0, Math.floor((safeSrcW - sw) / 2));
  } else if (srcAspect < targetAspect) {
    // Source usable region is taller than target — keep top-biased framing
    // within usableHeight so bottom watermark pixels are never touched.
    sh = Math.max(1, Math.floor(safeSrcW / targetAspect));
    sh = Math.min(sh, usableHeight);
    sy = Math.max(0, Math.floor((usableHeight - sh) * 0.45));
  }

  // Final safety clamp: never read past usableHeight.
  if (sy + sh > usableHeight) {
    sh = Math.max(1, usableHeight - sy);
  }

  return {
    sx,
    sy,
    sw,
    sh,
    dx: 0,
    dy: 0,
    dw: safeTargetW,
    dh: safeTargetH,
    usableHeight,
  };
}

export function isPollinationsProvider(
  provider?: string | null,
  model?: string | null,
  dataUrl?: string | null,
): boolean {
  const p = String(provider || "").trim().toLowerCase();
  const m = String(model || "").trim().toLowerCase();
  const u = String(dataUrl || "").trim().toLowerCase();
  if (p.startsWith("pollinations")) return true;
  if (m.startsWith("pollinations") || m === "flux") return true;
  if (u.includes("image.pollinations.ai")) return true;
  return false;
}

export const FREE_IMAGE_BADGE_LABEL =
  "100% Free AI Image - No Watermark - No Paid Plan Needed";

export type PosterSizePresetId =
  | "poster_default"
  | "a4_portrait"
  | "square"
  | "story"
  | "landscape";

export interface PosterSizePreset {
  id: PosterSizePresetId;
  label: string;
  dimensionsLabel: string;
  aspectRatio: "4:5" | "3:4" | "1:1" | "9:16" | "16:9";
  width: number;
  height: number;
}

export const POSTER_SIZE_PRESETS: PosterSizePreset[] = [
  {
    id: "poster_default",
    label: "Poster 4:5",
    dimensionsLabel: "1080×1350",
    aspectRatio: "4:5",
    width: 1080,
    height: 1350,
  },
  {
    id: "a4_portrait",
    label: "A4 Portrait",
    dimensionsLabel: "1240×1754",
    aspectRatio: "3:4",
    width: 1240,
    height: 1754,
  },
  {
    id: "square",
    label: "Square 1:1",
    dimensionsLabel: "1080×1080",
    aspectRatio: "1:1",
    width: 1080,
    height: 1080,
  },
  {
    id: "story",
    label: "Story 9:16",
    dimensionsLabel: "1080×1920",
    aspectRatio: "9:16",
    width: 1080,
    height: 1920,
  },
  {
    id: "landscape",
    label: "Landscape 16:9",
    dimensionsLabel: "1600×900",
    aspectRatio: "16:9",
    width: 1600,
    height: 900,
  },
];

export function getPosterSizePreset(idOrRatio?: string | null): PosterSizePreset {
  const clean = String(idOrRatio || "").trim().toLowerCase();
  const byId = POSTER_SIZE_PRESETS.find((p) => p.id === clean);
  if (byId) return byId;
  const byRatio = POSTER_SIZE_PRESETS.find((p) => p.aspectRatio === clean);
  if (byRatio) return byRatio;
  if (clean === "a4") return POSTER_SIZE_PRESETS[1];
  if (clean === "4:3") {
    return {
      id: "landscape",
      label: "Standard 4:3",
      dimensionsLabel: "1280×960",
      aspectRatio: "16:9",
      width: 1280,
      height: 960,
    };
  }
  return POSTER_SIZE_PRESETS[0];
}

export function resolvePosterDimensions(options: {
  aspectRatio?: string;
  sizePreset?: string;
  width?: number;
  height?: number;
}): { width: number; height: number; aspectRatio: string; sizePresetId: PosterSizePresetId } {
  const preset =
    (options.sizePreset && POSTER_SIZE_PRESETS.find((p) => p.id === options.sizePreset)) ||
    getPosterSizePreset(options.aspectRatio);
  const clampDim = (val: unknown, fallback: number): number => {
    const n = typeof val === "number" && Number.isFinite(val) ? Math.round(val) : fallback;
    return Math.max(512, Math.min(2048, n));
  };
  return {
    width: clampDim(options.width, preset.width),
    height: clampDim(options.height, preset.height),
    aspectRatio: options.aspectRatio || preset.aspectRatio,
    sizePresetId: preset.id,
  };
}

export interface PollinationsFluxUrlParams {
  prompt: string;
  width?: number;
  height?: number;
  seed?: number;
  model?: string;
  nologo?: boolean;
  includeBottomMargin?: boolean;
}

export function buildPollinationsFluxUrl(params: PollinationsFluxUrlParams): string {
  const cleanPrompt = (params.prompt || "").replace(/\s+/g, " ").trim();
  const width = Math.max(512, Math.min(2048, Math.round(params.width || 1080)));
  const rawHeight = Math.max(512, Math.min(2048, Math.round(params.height || 1350)));
  const height = params.includeBottomMargin
    ? computeWatermarkFreeRequestHeight(rawHeight)
    : rawHeight;
  const rawSeed =
    typeof params.seed === "number" && Number.isFinite(params.seed)
      ? Math.abs(Math.floor(params.seed))
      : 424242;
  const defaultModel = POLLINATIONS_IMAGE_MODELS[0];
  const model = (params.model || defaultModel).trim() || defaultModel;
  const nologo = params.nologo !== false ? "true" : "false";
  const encodedPrompt = encodeURIComponent(cleanPrompt);
  return `${POLLINATIONS_FLUX_BASE_URL}/${encodedPrompt}?width=${width}&height=${height}&seed=${rawSeed}&model=${encodeURIComponent(model)}&nologo=${nologo}`;
}

export interface StylePreset {
  id: string;
  label: string;
  promptHint: string;
  recommendedSize: PosterSizePresetId;
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: "pyara_pahad",
    label: "Pyara Pahad Manzar",
    promptHint:
      "majestic snow-capped mountains, crystal-clear alpine lake reflection, lush green pine valleys, warm golden hour sunlight, ultra-detailed DSLR landscape photography",
    recommendedSize: "poster_default",
  },
  {
    id: "photorealistic",
    label: "Photorealistic",
    promptHint:
      "ultra-detailed photorealistic DSLR photograph, crisp natural lighting, authentic textures, cinematic depth of field",
    recommendedSize: "poster_default",
  },
  {
    id: "dramatic_gold",
    label: "Dramatic Gold",
    promptHint:
      "rich navy and warm golden rim lighting, luxury editorial studio mood, crisp shadows and dramatic highlights",
    recommendedSize: "poster_default",
  },
  {
    id: "clean_studio",
    label: "Clean Studio",
    promptHint:
      "minimalist bright commercial studio photography, clean negative space, balanced softbox lighting",
    recommendedSize: "square",
  },
  {
    id: "vibrant_combo",
    label: "Vibrant Combo",
    promptHint:
      "high-contrast appetizing red, amber, and fiery dark backdrop, crisp commercial food studio lighting",
    recommendedSize: "poster_default",
  },
  {
    id: "luxury_minimal",
    label: "Luxury Minimal",
    promptHint:
      "refined dark charcoal and champagne aesthetic, soft directional studio light, generous clean margins",
    recommendedSize: "a4_portrait",
  },
];

export const VERIFIED_SCENIC_FALLBACK_URLS = {
  snowPeaksLake:
    "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1080&h=1350&q=85",
  alpineSunset:
    "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1080&h=1350&q=85",
  mountainValley:
    "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=1600&h=900&q=85",
  emeraldLake:
    "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1080&h=1350&q=85",
  restaurantBurger:
    "https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=1080&h=1350&q=80",
  restaurantPizza:
    "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1080&h=1350&q=80",
  restaurantPizzaWood:    "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=1080&h=1350&q=80",  restaurantBiryani:
    "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=1080&h=1350&q=80",
  restaurantGrill:
    "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1080&h=1350&q=80",
  restaurantCafe:
    "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1080&h=1350&q=80",
  restaurantDessert:
    "https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=1080&h=1350&q=80",
  academyDesign:
    "https://images.unsplash.com/photo-1626785774573-4b799315345d?auto=format&fit=crop&w=1080&h=1350&q=80",
  academyCoding:
    "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=1080&h=1350&q=80",
  academyClassroom:
    "https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1080&h=1350&q=80",
  academyEnglish:
    "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=1080&h=1350&q=80",
  academyMarketing:
    "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1080&h=1350&q=80",
  academyVideo:
    "https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?auto=format&fit=crop&w=1080&h=1350&q=80",
} as const;

export type PosterTemplateCategory = "restaurant" | "academy" | "scenery";

export interface PosterTemplateFields {
  brand?: string;
  tagline?: string;
  headline: string;
  ribbon?: string;
  subtitle?: string;
  checklist?: string;
  tools?: string;
  duration?: string;
  cta?: string;
  contact?: string;
  address?: string;
  whatsapp?: string;
}

export interface PosterTemplateItem {
  id: string;
  category: PosterTemplateCategory;
  title: string;
  description: string;
  prompt: string;
  styleId: string;
  sizePresetId: PosterSizePresetId;
  previewUrl: string;
  exactTextMode: boolean;
  fields: PosterTemplateFields;
}

export const POSTER_TEMPLATES: PosterTemplateItem[] = [
  // --- RESTAURANT (7 templates) ---
  {
    id: "rest-pizza-press",
    category: "restaurant",
    title: "Pizza Press Menu Combo",
    description:
      "Top Pizza Press headline, 5-item 3D food centerpiece (pizza, cheese fries, burger, shawarma, cold drink) & Contact/Location/WhatsApp footer.",
    prompt:
      "Luxury 3D restaurant poster for Pizza Press: clean space at top for bold headline, center photorealistic 3D food photography featuring large gourmet pizza in the center surrounded by golden cheese fries, juicy burger, toasted shawarma wrap, and chilled cold drink with condensation (steam, melted cheese pull, glossy textures), clean dark footer space at bottom",
    styleId: "vibrant_combo",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.restaurantPizza,
    exactTextMode: true,
    fields: {
      brand: "Pizza Press",
      headline: "Pizza Press",
      ribbon: "PIZZA • CHEESE FRIES • BURGER • SHAWARMA • COLD DRINK",
      subtitle: "Freshly Baked, Hot & Cheesy",
      contact: "",
      address: "",
      whatsapp: "",
    },
  },
  {
    id: "rest-burger-combo",
    category: "restaurant",
    title: "Burger Pizza Fries Combo",
    description: "Bold fast-food combo deal poster with exact headline and CTA.",
    prompt:
      "Juicy grilled burger, crispy golden fries, and melted cheese pizza slice on dark fiery backdrop with dramatic studio food lighting",
    styleId: "vibrant_combo",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.restaurantBurger,
    exactTextMode: true,
    fields: {
      headline: "BURGER PIZZA FRIES",
      ribbon: "SPECIAL COMBO DEAL",
      cta: "ORDER NOW",
      contact: "0300-1234567",
      address: "Main Food Street, City Center",
    },
  },
  {
    id: "rest-artisan-pizza",
    category: "restaurant",
    title: "Wood-Fired Pizza Night",
    description: "Warm rustic pizza promo poster for dine-in and delivery.",
    prompt:
      "Wood-fired pepperoni and mozzarella pizza on rustic dark slate table, fresh basil leaves, glowing oven embers in background",
    styleId: "vibrant_combo",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.restaurantPizzaWood,
    exactTextMode: true,
    fields: {
      brand: "OVEN & CRUST",
      headline: "BUY 1 GET 1 FREE",
      ribbon: "WEEKEND PIZZA NIGHT",
      subtitle: "Freshly baked hot and cheesy",
      cta: "ORDER NOW",
      contact: "0300-7654321",
    },
  },
  {
    id: "rest-royal-biryani",
    category: "restaurant",
    title: "Royal Dum Biryani",
    description: "Rich traditional spice & steam biryani menu poster.",
    prompt:
      "Steaming aromatic chicken dum biryani in brass handi on dark carved wood table with saffron rice, fried onions, and warm moody lighting",
    styleId: "dramatic_gold",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.restaurantBiryani,
    exactTextMode: true,
    fields: {
      brand: "SHAHI DASTARKHWAN",
      headline: "ROYAL DUM BIRYANI",
      ribbon: "FAMILY PLATTER DEAL",
      subtitle: "Served with fresh raita and salad",
      cta: "CALL TO ORDER",
      contact: "0311-5550199",
    },
  },
  {
    id: "rest-bbq-grill",
    category: "restaurant",
    title: "Smoky BBQ & Grill",
    description: "Charcoal-grilled platter poster for dinner specials.",
    prompt:
      "Sizzling charcoal BBQ skewers and grilled ribs over glowing embers with subtle smoke curls and dramatic rim lighting",
    styleId: "dramatic_gold",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.restaurantGrill,
    exactTextMode: true,
    fields: {
      brand: "FLAME HOUSE GRILL",
      headline: "SMOKY BBQ PLATTER",
      ribbon: "DINNER SPECIAL",
      subtitle: "Freshly grilled over live charcoal",
      cta: "BOOK A TABLE",
      contact: "0321-4440188",
    },
  },
  {
    id: "rest-cafe-morning",
    category: "restaurant",
    title: "Artisan Coffee & Brunch",
    description: "Minimalist cafe morning offer for Instagram & print.",
    prompt:
      "Latte art cappuccino cup beside flaky croissant on warm linen marble table with soft sunlit morning shadows",
    styleId: "clean_studio",
    sizePresetId: "square",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.restaurantCafe,
    exactTextMode: true,
    fields: {
      brand: "ROAST & BLOOM CAFE",
      headline: "MORNING COFFEE DEAL",
      ribbon: "OPEN DAILY 8 AM",
      subtitle: "Espresso, croissant & calm vibes",
      cta: "VISIT TODAY",
    },
  },
  {
    id: "rest-dessert-sweet",
    category: "restaurant",
    title: "Chocolate Dessert Promo",
    description: "Decadent bakery & sweet treats offer poster.",
    prompt:
      "Rich dark chocolate lava cake with glossy ganache drizzle and fresh berries on moody matte stone backdrop",
    styleId: "luxury_minimal",
    sizePresetId: "story",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.restaurantDessert,
    exactTextMode: true,
    fields: {
      brand: "SUGAR CRAFT BAKERY",
      headline: "SWEET TREATS BOX",
      ribbon: "FLAT 25% OFF",
      subtitle: "Handcrafted daily with real cocoa",
      cta: "ORDER ONLINE",
      contact: "0345-9990123",
    },
  },

  // --- ACADEMY (6 templates) ---
  {
    id: "acad-graphic-design",
    category: "academy",
    title: "Graphic Designing Course",
    description: "Navy/gold/red academy admissions poster with checklist & tools.",
    prompt:
      "Deep navy creative design studio background with vibrant yellow and red paint splash accents and subtle geometric light glow",
    styleId: "dramatic_gold",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.academyDesign,
    exactTextMode: true,
    fields: {
      brand: "THE INSPIRE BUSINESS & ACADEMY",
      tagline: "Learn Today, Design Tomorrow, Be Professional",
      headline: "GRAPHIC DESIGNING",
      ribbon: "COMPLETE COURSE",
      subtitle: "Learn Creative Skills for Better Future",
      checklist:
        "Learn from Basic to Advanced / Work on Real Projects / 100% Practical Training / Certificate Provided",
      tools: "Adobe Photoshop, Illustrator (Ai), Gemini",
      duration: "02 MONTHS",
      cta: "Join Now",
      contact: "03093534289",
      address: "Near NGS School, Mehrabad, Sadiqabad",
    },
  },
  {
    id: "acad-web-dev",
    category: "academy",
    title: "Web Development Bootcamp",
    description: "Modern coding academy flyer with duration and tools.",
    prompt:
      "Sleek dark blue developer workspace mood with crisp monitor bokeh glow, minimalist tech lines, clean space for bold typography",
    styleId: "dramatic_gold",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.academyCoding,
    exactTextMode: true,
    fields: {
      brand: "FUTURE TECH ACADEMY",
      tagline: "Code Your Career From Scratch",
      headline: "WEB DEVELOPMENT",
      ribbon: "FULL STACK BOOTCAMP",
      subtitle: "Build Modern Websites & Apps",
      checklist:
        "HTML, CSS & JavaScript / React & Node.js / Live Portfolio Projects / Career Mentorship",
      tools: "VS Code, React, GitHub",
      duration: "03 MONTHS",
      cta: "Enroll Now",
      contact: "0301-8884422",
      address: "Tech Park Plaza, Main Boulevard",
    },
  },
  {
    id: "acad-digital-marketing",
    category: "academy",
    title: "Digital Marketing Pro",
    description: "Growth & social media marketing course poster.",
    prompt:
      "Deep navy and amber modern business analytics aesthetic with subtle glowing upward light streaks and clean background composition",
    styleId: "dramatic_gold",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.academyMarketing,
    exactTextMode: true,
    fields: {
      brand: "GROWTH HUB INSTITUTE",
      tagline: "Master Online Sales & Branding",
      headline: "DIGITAL MARKETING",
      ribbon: "PRACTICAL DIPLOMA",
      subtitle: "Grow Real Businesses Online",
      checklist:
        "SEO & Content Strategy / Meta & Google Ads / Social Media Branding / Client Freelancing",
      tools: "Meta Ads, Google Analytics, Canva",
      duration: "02 MONTHS",
      cta: "Join Now",
      contact: "0333-7771234",
      address: "Model Town Commercial Area",
    },
  },
  {
    id: "acad-spoken-english",
    category: "academy",
    title: "Spoken English & IELTS",
    description: "Clean admissions poster for language classes.",
    prompt:
      "Warm modern library and study desk atmosphere with soft natural window light and deep navy depth",
    styleId: "clean_studio",
    sizePresetId: "a4_portrait",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.academyEnglish,
    exactTextMode: true,
    fields: {
      brand: "GLOBAL ENGLISH ACADEMY",
      tagline: "Speak Confidently Anywhere",
      headline: "SPOKEN ENGLISH",
      ribbon: "IELTS PREPARATION",
      subtitle: "Fluency, Grammar & Confidence",
      checklist:
        "Daily Speaking Practice / Pronunciation Coaching / Mock IELTS Exams / Small Interactive Batches",
      duration: "06 WEEKS",
      cta: "Register Today",
      contact: "0302-6665544",
      address: "University Road Campus",
    },
  },
  {
    id: "acad-video-editing",
    category: "academy",
    title: "Video Editing Mastery",
    description: "Cinema-style editing & motion graphics workshop flyer.",
    prompt:
      "Cinematic dark film editing suite aesthetic with warm amber and teal studio lighting glow, clean space for poster headline",
    styleId: "dramatic_gold",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.academyVideo,
    exactTextMode: true,
    fields: {
      brand: "FRAME STUDIO ACADEMY",
      tagline: "Turn Footage Into Stories",
      headline: "VIDEO EDITING",
      ribbon: "PRO MASTERCLASS",
      subtitle: "Reels, YouTube & Commercial Ads",
      checklist:
        "Timeline & Color Grading / Sound Design Basics / Motion Titles & Transitions / Real Client Briefs",
      tools: "Premiere Pro, After Effects, CapCut",
      duration: "02 MONTHS",
      cta: "Book Your Seat",
      contact: "0315-2228899",
      address: "Media Center, Block B",
    },
  },
  {
    id: "acad-admissions-open",
    category: "academy",
    title: "Admissions Open 2026",
    description: "All-purpose school or college admissions poster.",
    prompt:
      "Inspiring modern campus atmosphere with golden morning sunlight and clean deep blue editorial tone",
    styleId: "luxury_minimal",
    sizePresetId: "a4_portrait",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.academyClassroom,
    exactTextMode: true,
    fields: {
      brand: "EXCEL PUBLIC ACADEMY",
      tagline: "Empowering Tomorrow's Leaders",
      headline: "ADMISSIONS OPEN",
      ribbon: "LIMITED SEATS",
      subtitle: "Morning & Evening Batches Available",
      checklist:
        "Qualified Experienced Faculty / Digital Learning Labs / Weekly Progress Tests / Merit Scholarships",
      cta: "Apply Now",
      contact: "0300-4449900",
      address: "Civil Lines Education Zone",
    },
  },

  // --- SCENERY / MOUNTAINS (4 templates) ---
  {
    id: "scene-pyara-pahad",
    category: "scenery",
    title: "Pyara Pahad Manzar",
    description: "Majestic snow-capped mountains, alpine lake reflection & golden light.",
    prompt:
      "pyara pahad khoobsurat manzar poster — majestic snow-capped mountains, crystal-clear alpine lake reflection, lush green pine valleys, warm golden hour sunlight",
    styleId: "pyara_pahad",
    sizePresetId: "poster_default",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.snowPeaksLake,
    exactTextMode: false,
    fields: {
      headline: "PYARA PAHAD MANZAR",
      subtitle: "Nature's Peace in Every Light",
    },
  },
  {
    id: "scene-alpine-sunrise",
    category: "scenery",
    title: "Barfile Pahad Subah",
    description: "Crisp sunrise over glowing snowy Himalayan peaks.",
    prompt:
      "barfile pahad subah ka haseen manzar — glowing golden sunrise touching dramatic snow-capped Himalayan mountain ridges with misty pine valley below",
    styleId: "pyara_pahad",
    sizePresetId: "story",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.alpineSunset,
    exactTextMode: false,
    fields: {
      headline: "SUBAH KA MANZAR",
      subtitle: "Golden Dawn in the Peaks",
    },
  },
  {
    id: "scene-emerald-jheel",
    category: "scenery",
    title: "Neeli Jheel & Hariyali",
    description: "Mirror-clear emerald mountain lake surrounded by pine forests.",
    prompt:
      "neeli jheel hariyali aur pahad ka khoobsurat manzar — mirror-clear turquoise alpine lake reflecting towering snow peaks and lush cedar forest",
    styleId: "pyara_pahad",
    sizePresetId: "landscape",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.emeraldLake,
    exactTextMode: false,
    fields: {
      headline: "NEELI JHEEL",
      subtitle: "Calm Waters & Mountain Air",
    },
  },
  {
    id: "scene-misty-valley",
    category: "scenery",
    title: "Shaam ki Wadi",
    description: "Misty green mountain valley bathed in peaceful evening light.",
    prompt:
      "shaam ka pyara manzar wadi aur dhund — sweeping green mountain valley filled with soft golden evening mist and serene dramatic clouds",
    styleId: "pyara_pahad",
    sizePresetId: "landscape",
    previewUrl: VERIFIED_SCENIC_FALLBACK_URLS.mountainValley,
    exactTextMode: false,
    fields: {
      headline: "SHAAM KI WADI",
      subtitle: "Golden Mist Over the Hills",
    },
  },
];

export function buildPosterPromptFromTemplateFields(
  basePrompt: string,
  fields: PosterTemplateFields,
  exactTextMode: boolean,
): string {
  if (!exactTextMode) {
    return basePrompt.trim();
  }
  const lines: string[] = ["Create a professional poster image with exactly this text:"];
  if (fields.brand?.trim()) lines.push(fields.brand.trim());
  if (fields.tagline?.trim()) lines.push(fields.tagline.trim());
  if (fields.headline?.trim()) lines.push(fields.headline.trim());
  if (fields.ribbon?.trim()) lines.push(fields.ribbon.trim());
  if (fields.subtitle?.trim()) lines.push(fields.subtitle.trim());
  if (fields.checklist?.trim()) {
    const items = fields.checklist
      .split(/\s*(?:\/|\n|•)\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    lines.push(...items);
  }
  if (fields.tools?.trim()) lines.push(`TOOLS YOU WILL LEARN: ${fields.tools.trim()}`);
  if (fields.duration?.trim()) lines.push(`DURATION: ${fields.duration.trim()}`);
  if (fields.cta?.trim()) lines.push(fields.cta.trim());
  if (fields.contact?.trim()) lines.push(`CONTACT: ${fields.contact.trim()}`);
  if (fields.address?.trim()) lines.push(`LOCATION: ${fields.address.trim()}`);
  if (fields.whatsapp?.trim()) lines.push(`WHATSAPP: ${fields.whatsapp.trim()}`);
  if (basePrompt.trim()) {
    lines.push(`Theme: ${basePrompt.replace(/\s+/g, " ").trim()}.`);
  }
  const seenLine = new Set<string>(); return lines.filter((l) => { const k = l.trim().toLowerCase(); if (!k || seenLine.has(k)) return false; seenLine.add(k); return true; }).join("\n");
}

const SCENIC_FALLBACK_RE =
  /\b(pahad|pahar|mountain|mountains|alpine|lake|jheel|valley|wadi|manzar|barf|hariyali|kashmir|hunza|swat|naran|kaghan|murree|sunrise|sunset|subah|shaam|nature|scenery|landscape|waterfall|abshar|forest|park|garden)\b|پہاڑ|جھیل|وادی|منظر/i;

const NEGATED_SCENERY_RE =
  /\b(?:no|without|bina|baghair)\s+(?:any\s+)?(?:pahad|pahar|mountain|mountains|hills?|valley|wadi|scenery|manzar|lake|jheel|water|pani|forest|park|trees?|darakht)\b|\bkoi\s+(?:pahad|pahar|mountain|mountains|hills?|valley|wadi|scenery|manzar|lake|jheel|water|pani|forest|park|trees?|darakht)\s+(?:nahi|nhi|nahin)\b/i;

export function matchScenicFallbackUrl(prompt: string): string | null {
  const clean = (prompt || "").trim();
  if (!clean || NEGATED_SCENERY_RE.test(clean)) return null;
  if (!SCENIC_FALLBACK_RE.test(clean)) return null;
  if (/\b(jheel|lake|neeli|emerald|water|pani|chashma)\b/i.test(clean)) {
    return VERIFIED_SCENIC_FALLBACK_URLS.emeraldLake;
  }
  if (/\b(subah|morning|sunrise|shaam|sunset|evening|dawn|dusk)\b/i.test(clean)) {
    return VERIFIED_SCENIC_FALLBACK_URLS.alpineSunset;
  }
  if (/\b(wadi|valley|dhund|mist|fog)\b/i.test(clean)) {
    return VERIFIED_SCENIC_FALLBACK_URLS.mountainValley;
  }
  return VERIFIED_SCENIC_FALLBACK_URLS.snowPeaksLake;
}

const KNOWN_STOCK_URLS = new Set<string>(Object.values(VERIFIED_SCENIC_FALLBACK_URLS));

export function isKnownStockOrCatalogUrl(urlOrDataUrl?: string | null): boolean {
  const clean = String(urlOrDataUrl || "").trim();
  if (!clean) return false;
  if (KNOWN_STOCK_URLS.has(clean)) return true;
  if (/^https?:\/\/images\.unsplash\.com\//i.test(clean)) return true;
  return false;
}

export function validateGeneratedImagePayload(params: {
  dataUrl: string;
  mimeType?: string | null;
  provider?: string | null;
  allowTemplate?: boolean;
}): { ok: true } | { ok: false; reason: string } {
  const url = String(params.dataUrl || "").trim();
  if (!url) return { ok: false, reason: "EMPTY_IMAGE_DATA" };

  if (isKnownStockOrCatalogUrl(url)) {
    return { ok: false, reason: "REJECTED_STOCK_CATALOG_IMAGE" };
  }

  const mime = String(params.mimeType || "").trim().toLowerCase();
  if (url.startsWith("data:")) {
    const commaIdx = url.indexOf(",");
    if (commaIdx === -1) return { ok: false, reason: "MALFORMED_DATA_URL" };
    const header = url.slice(5, commaIdx).toLowerCase();
    const body = url.slice(commaIdx + 1);
    const isSvg = header.startsWith("image/svg+xml") || mime === "image/svg+xml";
    if (isSvg) {
      return params.allowTemplate
        ? { ok: true }
        : { ok: false, reason: "UNEXPECTED_TEMPLATE_SVG" };
    }
    const isRaster = /^image\/(png|jpe?g|webp|gif|avif)/.test(header) || /^image\/(png|jpe?g|webp|gif|avif)/.test(mime);
    if (!isRaster) {
      return { ok: false, reason: "INVALID_IMAGE_MIME_TYPE" };
    }
    const approxBytes = header.includes(";base64")
      ? Math.floor((body.length * 3) / 4)
      : body.length;
    if (approxBytes < 100) {
      return { ok: false, reason: "IMAGE_PAYLOAD_TOO_SMALL" };
    }
    return { ok: true };
  }

  if (/^https?:\/\//i.test(url)) {
    if (mime && !mime.startsWith("image/")) {
      return { ok: false, reason: "INVALID_IMAGE_MIME_TYPE" };
    }
    return { ok: true };
  }

  return { ok: false, reason: "UNSUPPORTED_IMAGE_URL" };
}

/**
 * Determines whether a user's edited prompt represents a custom command that
 * diverges from a previously selected template, so template defaults (brand,
 * phone, address, checklist, style) must be cleared and never leak through.
 */
export function shouldClearTemplateOnCustomInput(
  nextPrompt: string,
  lastTemplatePrompt: string,
  templateHeadline?: string | null,
): boolean {
  const nextClean = (nextPrompt || "").replace(/\s+/g, " ").trim();
  const prevClean = (lastTemplatePrompt || "").replace(/\s+/g, " ").trim();
  if (!nextClean) return true;
  if (!prevClean) return false;
  if (nextClean === prevClean) return false;

  const hasExactHeader = /with\s+exactly\s+this\s+text\s*:/i.test(nextClean);
  const headlineClean = (templateHeadline || "").replace(/\s+/g, " ").trim();
  const keepsHeadline = headlineClean
    ? nextClean.toLowerCase().includes(headlineClean.toLowerCase())
    : false;

  // If the user removed the exact-text header AND replaced/removed the template headline,
  // treat it as a fresh custom command and clear template state immediately.
  if (!hasExactHeader && !keepsHeadline) {
    return true;
  }

  // If the user cleared the template's exact-text header or substantially replaced the text
  // (less than 50% shared word overlap with the template prompt), clear the template state.
  if (!hasExactHeader) {
    const prevWords = new Set(
      prevClean
        .toLowerCase()
        .split(/[^a-z0-9\u0600-\u06ff]+/)
        .filter((w) => w.length >= 3),
    );
    const nextWords = nextClean
      .toLowerCase()
      .split(/[^a-z0-9\u0600-\u06ff]+/)
      .filter((w) => w.length >= 3);
    if (nextWords.length === 0 || prevWords.size === 0) return true;
    const overlap = nextWords.filter((w) => prevWords.has(w)).length;
    if (overlap / Math.max(1, nextWords.length) < 0.5) return true;
  }

  return false;
}

export const IMAGES_STATE_VERSION = 2;
export const IMAGES_STATE_STORAGE_KEY = "omni_images_state_v2";

export interface ImagesSessionDefaults {
  version: number;
  selectedStyleId: string;
  activeTemplateId: string | null;
}

interface StorageLike {
  length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const LEGACY_IMAGES_KEYS = [
  "omni_images_state_v1",
  "omni_images_state",
  "omni_images_style",
  "omni_images_template",
  "omni_selected_style",
  "omni_selected_template",
  "omni_poster_style",
  "omni_poster_template",
  "selectedStyleId",
  "activeTemplateId",
  "posterStyle",
];

/**
 * Clears any legacy or previously persisted style/template selection (such as
 * `pyara_pahad`) from localStorage so Images ALWAYS starts with NO style preset
 * and NO template selected. A style or template applies only when clicked in
 * the current session.
 */
export function migrateAndClearLegacyImageState(
  storage?: StorageLike | null,
): ImagesSessionDefaults {
  const defaults: ImagesSessionDefaults = {
    version: IMAGES_STATE_VERSION,
    selectedStyleId: "",
    activeTemplateId: null,
  };

  let target: StorageLike | null = storage ?? null;
  if (!target && typeof window !== "undefined") {
    try {
      target = window.localStorage;
    } catch {
      target = null;
    }
  }
  if (!target) return defaults;

  try {
    for (const key of LEGACY_IMAGES_KEYS) {
      target.removeItem(key);
    }
    // Sweep any other omni_* key storing a legacy style/template/pyara_pahad selection
    const keysToRemove: string[] = [];
    for (let i = 0; i < target.length; i++) {
      const k = target.key(i);
      if (!k || k === IMAGES_STATE_STORAGE_KEY) continue;
      if (/^omni_.*(images_state|poster_style|poster_template|selected_style|selected_template)/i.test(k)) {
        keysToRemove.push(k);
        continue;
      }
      if (/^omni_.*(image|poster|style|template)/i.test(k)) {
        const val = target.getItem(k) || "";
        if (val.includes("pyara_pahad") || /"selectedStyleId"\s*:\s*"[^"]+/.test(val)) {
          keysToRemove.push(k);
        }
      }
    }
    for (const k of keysToRemove) {
      target.removeItem(k);
    }
    target.setItem(IMAGES_STATE_STORAGE_KEY, JSON.stringify(defaults));
  } catch {
    // Ignore storage quota or sandbox errors — defaults remain clean in memory.
  }

  return defaults;
}


