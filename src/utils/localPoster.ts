export interface LocalPosterDimensions {
  width: number;
  height: number;
}

export interface LocalPosterImageResult {
  ok: true;
  dataUrl: string;
  mimeType: "image/svg+xml";
  model: "omni-local-poster";
  fallbackUsed: true;
  provider: "local-poster";
  width: number;
  height: number;
}

export function getLocalPosterDimensions(aspectRatio = "1:1"): LocalPosterDimensions {
  switch ((aspectRatio || "1:1").trim()) {
    case "3:4":
      return { width: 768, height: 1024 };
    case "9:16":
      return { width: 720, height: 1280 };
    case "2:3":
      return { width: 768, height: 1152 };
    case "4:5":
      return { width: 832, height: 1024 };
    case "16:9":
      return { width: 1280, height: 720 };
    case "21:9":
      return { width: 1344, height: 576 };
    case "3:2":
      return { width: 1152, height: 768 };
    case "4:3":
      return { width: 1024, height: 768 };
    case "5:4":
      return { width: 1024, height: 832 };
    case "1:1":
    default:
      return { width: 1024, height: 1024 };
  }
}

export function escapeSvgXml(input: string): string {
  return String(input || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function encodeUtf8Base64(text: string): string {
  if (typeof btoa === "function" && typeof TextEncoder !== "undefined") {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }
  if (typeof Buffer !== "undefined") {
    return Buffer.from(text, "utf8").toString("base64");
  }
  throw new Error("Base64 encoding unavailable");
}

function cleanPosterTitle(prompt: string): string {
  const cleaned = String(prompt || "")
    .replace(/^\s*(?:please\s+)?(?:create|generate|make|draw|design)\s+(?:a|an|me\s+a|the)?\s*/i, "")
    .replace(/\b\d+\s*[:x×/]\s*\d+\b/gi, "")
    .replace(/^\s*(?:poster|banner|wallpaper|image|photo|picture)\s*[:\-–—]?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const base = cleaned || String(prompt || "Omni Poster").trim() || "Omni Poster";
  return base.length > 52 ? `${base.slice(0, 49).trim()}...` : base;
}

interface SceneTraits {
  mountains: boolean;
  park: boolean;
  canal: boolean;
  sunset: boolean;
  night: boolean;
  city: boolean;
  cafe: boolean;
}

function analyzePosterScene(prompt: string): SceneTraits {
  const text = (prompt || "").toLowerCase();
  const mountains =
    /\b(pahad|pahar|pahadon|mountain|mountains|hill|hills|peak|peaks|alps|valley|wadi|kashmir|murree|swat|hunza|naran|kaghan)\b/i.test(text) ||
    /(پہاڑ|وادی|کوہ)/.test(prompt);
  const park =
    /\b(park|garden|bagh|baagh|trees?|forest|jungle|meadow|lawn|grass|green|hara|hari|foliage|picnic|flower|flowers|phool)\b/i.test(text) ||
    /(پارک|باغ|درخت|سبز|پھول)/.test(prompt);
  const canal =
    /\b(nehar|nahar|nahr|canal|river|darya|lake|jheel|stream|water|pani|paani|sea|ocean|waterfall|abshar|neeli|neela|blue\s+water)\b/i.test(text) ||
    /(نہر|دریا|جھیل|پانی|نیلی|آبشار)/.test(prompt);
  const sunset =
    /\b(sunset|sunrise|dawn|dusk|sham|shaam|golden\s+hour|orange\s+sky|maghrib)\b/i.test(text) ||
    /(غروب|شام|سحر)/.test(prompt);
  const night =
    /\b(night|raat|midnight|moon|chand|moonlight|stars?|tare|taare|aurora|galaxy|space|neon)\b/i.test(text) ||
    /(رات|چاند|تارے)/.test(prompt);
  const city =
    /\b(city|shehar|skyline|buildings?|tower|urban|street|bazaar|cyberpunk|neon)\b/i.test(text) ||
    /(شہر|عمارت)/.test(prompt);
  const cafe =
    /\b(coffee|cafe|espresso|latte|chai|tea|bakery|restaurant|shop|store|sale|offer)\b/i.test(text) ||
    /(کافی|چائے|دکان)/.test(prompt);

  return {
    mountains,
    park,
    canal,
    sunset,
    night,
    city,
    cafe,
  };
}

function sanitizeSourceImageHref(dataUrl?: string | null): string | null {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl.trim())) {
    return null;
  }
  return dataUrl.trim();
}

export function buildLocalPosterSvg(
  prompt: string,
  aspectRatio = "1:1",
  options?: { sourceImageDataUrl?: string | null }
): string {
  const { width, height } = getLocalPosterDimensions(aspectRatio);
  const traits = analyzePosterScene(prompt);
  const isNatureDefault =
    !traits.mountains && !traits.park && !traits.canal && !traits.city && !traits.cafe;

  const showMountains = traits.mountains || isNatureDefault;
  const showPark = traits.park || isNatureDefault;
  const showCanal = traits.canal || isNatureDefault;

  const skyTop = traits.night
    ? "#0b132b"
    : traits.sunset
    ? "#3b1d5e"
    : traits.cafe
    ? "#3b2314"
    : "#1d6fe8";
  const skyMid = traits.night
    ? "#1c2541"
    : traits.sunset
    ? "#d95d39"
    : traits.cafe
    ? "#7c4a2d"
    : "#53a7f5";
  const skyLow = traits.night
    ? "#3a506b"
    : traits.sunset
    ? "#f9c74f"
    : traits.cafe
    ? "#e7c8a0"
    : "#ccebff";

  const horizonY = Math.round(height * 0.52);
  const safeHref = sanitizeSourceImageHref(options?.sourceImageDataUrl);
  const titleText = escapeSvgXml(cleanPosterTitle(prompt));
  const promptBadge = escapeSvgXml(
    (prompt || "Omni Poster").replace(/\s+/g, " ").trim().slice(0, 68)
  );
  const ratioLabel = escapeSvgXml((aspectRatio || "1:1").trim());

  const titleSize = Math.max(24, Math.round(Math.min(width, height) * 0.052));
  const subSize = Math.max(13, Math.round(titleSize * 0.44));
  const pad = Math.round(Math.min(width, height) * 0.045);

  // Proportional helper coordinates scaled to width & height
  const x = (pct: number) => Math.round(width * pct);
  const y = (pct: number) => Math.round(height * pct);

  const starsLayer = traits.night
    ? `<g id="scene-stars" fill="#ffffff" opacity="0.85">
        <circle cx="${x(0.14)}" cy="${y(0.12)}" r="2.2" />
        <circle cx="${x(0.28)}" cy="${y(0.08)}" r="1.6" />
        <circle cx="${x(0.42)}" cy="${y(0.16)}" r="2.4" />
        <circle cx="${x(0.58)}" cy="${y(0.11)}" r="1.8" />
        <circle cx="${x(0.73)}" cy="${y(0.09)}" r="2.5" />
        <circle cx="${x(0.86)}" cy="${y(0.18)}" r="1.7" />
        <circle cx="${x(0.21)}" cy="${y(0.24)}" r="1.5" />
        <circle cx="${x(0.65)}" cy="${y(0.22)}" r="2" />
      </g>`
    : "";

  const celestialLayer = traits.night
    ? `<g id="scene-moon">
        <circle cx="${x(0.8)}" cy="${y(0.18)}" r="${Math.round(Math.min(width, height) * 0.07)}" fill="#fef3c7" opacity="0.95" />
        <circle cx="${x(0.8) + Math.round(Math.min(width, height) * 0.025)}" cy="${y(0.18) - Math.round(Math.min(width, height) * 0.015)}" r="${Math.round(Math.min(width, height) * 0.06)}" fill="${skyTop}" />
      </g>`
    : `<g id="scene-sun">
        <circle cx="${x(0.78)}" cy="${y(0.2)}" r="${Math.round(Math.min(width, height) * 0.11)}" fill="#fde68a" opacity="0.28" />
        <circle cx="${x(0.78)}" cy="${y(0.2)}" r="${Math.round(Math.min(width, height) * 0.065)}" fill="${traits.sunset ? "#fb923c" : "#fef08a"}" opacity="0.95" />
      </g>`;

  const cloudsLayer = traits.night
    ? ""
    : `<g id="scene-clouds" fill="#ffffff" opacity="0.78">
        <ellipse cx="${x(0.2)}" cy="${y(0.18)}" rx="${x(0.07)}" ry="${y(0.032)}" />
        <ellipse cx="${x(0.24)}" cy="${y(0.165)}" rx="${x(0.055)}" ry="${y(0.038)}" />
        <ellipse cx="${x(0.28)}" cy="${y(0.185)}" rx="${x(0.05)}" ry="${y(0.028)}" />
        <ellipse cx="${x(0.55)}" cy="${y(0.14)}" rx="${x(0.065)}" ry="${y(0.026)}" />
        <ellipse cx="${x(0.59)}" cy="${y(0.13)}" rx="${x(0.048)}" ry="${y(0.032)}" />
      </g>`;

  const mountainsLayer = showMountains
    ? `<g id="scene-mountains">
        <polygon points="0,${horizonY} ${x(0.14)},${y(0.27)} ${x(0.3)},${horizonY}" fill="#486581" opacity="0.92" />
        <polygon points="${x(0.2)},${horizonY} ${x(0.41)},${y(0.2)} ${x(0.62)},${horizonY}" fill="#334e68" />
        <polygon points="${x(0.48)},${horizonY} ${x(0.7)},${y(0.24)} ${x(0.9)},${horizonY}" fill="#486581" opacity="0.95" />
        <polygon points="${x(0.76)},${horizonY} ${x(0.92)},${y(0.29)} ${width},${horizonY}" fill="#243b53" />
        <!-- Sunlit snow caps -->
        <polygon points="${x(0.41)},${y(0.2)} ${x(0.355)},${y(0.285)} ${x(0.39)},${y(0.275)} ${x(0.415)},${y(0.305)} ${x(0.44)},${y(0.272)} ${x(0.465)},${y(0.288)}" fill="#f8fafc" opacity="0.94" />
        <polygon points="${x(0.14)},${y(0.27)} ${x(0.1)},${y(0.34)} ${x(0.14)},${y(0.33)} ${x(0.175)},${y(0.34)}" fill="#e2e8f0" opacity="0.88" />
        <polygon points="${x(0.7)},${y(0.24)} ${x(0.65)},${y(0.32)} ${x(0.69)},${y(0.31)} ${x(0.72)},${y(0.33)} ${x(0.75)},${y(0.318)}" fill="#f1f5f9" opacity="0.9" />
      </g>`
    : "";

  const cityLayer = traits.city
    ? `<g id="scene-city" fill="#1e293b" opacity="0.88">
        <rect x="${x(0.08)}" y="${y(0.36)}" width="${x(0.07)}" height="${y(0.2)}" rx="4" />
        <rect x="${x(0.17)}" y="${y(0.31)}" width="${x(0.08)}" height="${y(0.25)}" rx="4" />
        <rect x="${x(0.28)}" y="${y(0.38)}" width="${x(0.06)}" height="${y(0.18)}" rx="4" />
        <rect x="${x(0.66)}" y="${y(0.33)}" width="${x(0.09)}" height="${y(0.23)}" rx="4" />
        <rect x="${x(0.78)}" y="${y(0.37)}" width="${x(0.07)}" height="${y(0.19)}" rx="4" />
      </g>`
    : "";

  const parkTrees = (cx: number, baseY: number, scale: number) => `
    <g transform="translate(${cx}, ${baseY}) scale(${scale})">
      <rect x="-5" y="-22" width="10" height="24" rx="3" fill="#6b4423" />
      <circle cx="0" cy="-38" r="24" fill="#15803d" />
      <circle cx="-14" cy="-28" r="16" fill="#16a34a" />
      <circle cx="15" cy="-28" r="16" fill="#22c55e" />
      <circle cx="0" cy="-48" r="15" fill="#4ade80" opacity="0.55" />
    </g>
  `;

  const parkLayer = showPark
    ? `<g id="scene-park">
        <path d="M0,${horizonY} Q${x(0.28)},${y(0.47)} ${x(0.54)},${horizonY + 8} T${width},${horizonY - 4} L${width},${height} L0,${height} Z" fill="url(#parkGrass)" />
        <path d="M0,${y(0.64)} Q${x(0.35)},${y(0.58)} ${x(0.72)},${y(0.66)} T${width},${y(0.62)} L${width},${height} L0,${height} Z" fill="#16a34a" opacity="0.45" />
        <!-- Park walking path -->
        <path d="M${x(0.05)},${height} Q${x(0.18)},${y(0.76)} ${x(0.26)},${y(0.62)} Q${x(0.3)},${y(0.56)} ${x(0.34)},${y(0.54)} L${x(0.37)},${y(0.54)} Q${x(0.33)},${y(0.6)} ${x(0.26)},${y(0.78)} Q${x(0.2)},${y(0.92)} ${x(0.15)},${height} Z" fill="#e7d7b9" opacity="0.86" />
        ${parkTrees(x(0.11), y(0.59), Math.min(width, height) / 620)}
        ${parkTrees(x(0.2), y(0.56), Math.min(width, height) / 760)}
        ${parkTrees(x(0.84), y(0.58), Math.min(width, height) / 600)}
        ${parkTrees(x(0.92), y(0.63), Math.min(width, height) / 540)}
        <!-- Flowers & park bench accent -->
        <circle cx="${x(0.16)}" cy="${y(0.73)}" r="4" fill="#fb7185" />
        <circle cx="${x(0.18)}" cy="${y(0.75)}" r="3.5" fill="#facc15" />
        <circle cx="${x(0.83)}" cy="${y(0.72)}" r="4" fill="#f472b6" />
        <circle cx="${x(0.86)}" cy="${y(0.74)}" r="3.5" fill="#fde047" />
      </g>`
    : `<rect x="0" y="${horizonY}" width="${width}" height="${height - horizonY}" fill="url(#parkGrass)" />`;

  const canalLayer = showCanal
    ? `<g id="scene-canal">
        <!-- Stone embankment border -->
        <path d="M${x(0.49)},${horizonY + 2} C${x(0.44)},${y(0.62)} ${x(0.68)},${y(0.72)} ${x(0.46)},${height} L${x(0.8)},${height} C${x(0.88)},${y(0.76)} ${x(0.56)},${y(0.62)} ${x(0.56)},${horizonY + 2} Z" fill="#cbd5e1" opacity="0.72" />
        <!-- Blue canal water (neeli nehar) -->
        <path d="M${x(0.505)},${horizonY + 2} C${x(0.46)},${y(0.62)} ${x(0.69)},${y(0.72)} ${x(0.49)},${height} L${x(0.76)},${height} C${x(0.84)},${y(0.76)} ${x(0.55)},${y(0.62)} ${x(0.545)},${horizonY + 2} Z" fill="url(#blueCanal)" />
        <!-- Water shimmer ripples -->
        <path d="M${x(0.53)},${y(0.63)} Q${x(0.58)},${y(0.625)} ${x(0.61)},${y(0.635)}" stroke="#e0f2fe" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.85" />
        <path d="M${x(0.58)},${y(0.73)} Q${x(0.65)},${y(0.72)} ${x(0.71)},${y(0.735)}" stroke="#bae6fd" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.85" />
        <path d="M${x(0.54)},${y(0.84)} Q${x(0.62)},${y(0.83)} ${x(0.7)},${y(0.845)}" stroke="#e0f2fe" stroke-width="4.5" fill="none" stroke-linecap="round" opacity="0.85" />
        <path d="M${x(0.53)},${y(0.92)} Q${x(0.63)},${y(0.91)} ${x(0.71)},${y(0.925)}" stroke="#ffffff" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.65" />
      </g>`
    : "";

  const embeddedSource = safeHref
    ? `<g id="scene-source-photo" opacity="0.34">
        <image href="${safeHref}" x="${pad}" y="${pad}" width="${width - pad * 2}" height="${height - pad * 2}" preserveAspectRatio="xMidYMid slice" />
      </g>`
    : "";

  const badgeHeight = Math.round(titleSize + subSize + 36);
  const badgeY = height - pad - badgeHeight;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${titleText}">
  <defs>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${skyTop}" />
      <stop offset="55%" stop-color="${skyMid}" />
      <stop offset="100%" stop-color="${skyLow}" />
    </linearGradient>
    <linearGradient id="parkGrass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#4ade80" />
      <stop offset="45%" stop-color="#22c55e" />
      <stop offset="100%" stop-color="#15803d" />
    </linearGradient>
    <linearGradient id="blueCanal" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0%" stop-color="#38bdf8" />
      <stop offset="45%" stop-color="#0284c7" />
      <stop offset="100%" stop-color="#0369a1" />
    </linearGradient>
    <linearGradient id="cardGlass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a" stop-opacity="0.72" />
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.52" />
    </linearGradient>
  </defs>

  <rect width="${width}" height="${height}" fill="url(#skyGrad)" />
  ${starsLayer}
  ${celestialLayer}
  ${cloudsLayer}
  ${mountainsLayer}
  ${cityLayer}
  ${parkLayer}
  ${canalLayer}
  ${embeddedSource}

  <!-- Crisp poster border & title plaque -->
  <rect x="${Math.round(pad * 0.45)}" y="${Math.round(pad * 0.45)}" width="${width - Math.round(pad * 0.9)}" height="${height - Math.round(pad * 0.9)}" rx="22" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="2" />

  <g id="poster-caption">
    <rect x="${pad}" y="${badgeY}" width="${Math.min(width - pad * 2, Math.round(width * 0.72))}" height="${badgeHeight}" rx="18" fill="url(#cardGlass)" stroke="#ffffff" stroke-opacity="0.28" stroke-width="1.5" />
    <text x="${pad + 22}" y="${badgeY + titleSize + 8}" fill="#ffffff" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="${titleSize}" font-weight="700" letter-spacing="-0.02em">${titleText}</text>
    <text x="${pad + 22}" y="${badgeY + titleSize + subSize + 20}" fill="#e2e8f0" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="${subSize}" font-weight="500">${ratioLabel} • ${promptBadge}</text>
  </g>
</svg>`;
}

export function buildLocalPosterImage(
  prompt: string,
  aspectRatio = "1:1",
  options?: { sourceImageDataUrl?: string | null }
): LocalPosterImageResult {
  const { width, height } = getLocalPosterDimensions(aspectRatio);
  const svg = buildLocalPosterSvg(prompt, aspectRatio, options);
  const base64 = encodeUtf8Base64(svg);
  return {
    ok: true,
    dataUrl: `data:image/svg+xml;base64,${base64}`,
    mimeType: "image/svg+xml",
    model: "omni-local-poster",
    fallbackUsed: true,
    provider: "local-poster",
    width,
    height,
  };
}
