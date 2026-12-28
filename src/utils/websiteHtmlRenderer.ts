import type {
  WebsiteCategoryId,
  WebsiteContentSpec,
  WebsitePlanSpec,
  WebsiteThemeSpec,
} from "../types.ts";
import { stripForbiddenWatermarks } from "./websiteBuilder.ts";

export function escapeHtml(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeCssHex(color: string, fallback = "#1E40AF"): string {
  const clean = (color || "").trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(clean)) return clean;
  return fallback;
}

export function isSafeRenderImageSrc(src?: string): boolean {
  if (!src || typeof src !== "string") return false;
  const trimmed = src.trim();
  return (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) ||
    /^https:\/\//i.test(trimmed)
  );
}

// Crisp Lucide-compatible 24x24 vector SVG paths so exported HTML works 100% standalone offline.
const LUCIDE_ICON_PATHS: Record<string, string> = {
  briefcase:
    '<rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  "shopping-bag":
    '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  palette:
    '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  utensils:
    '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  "book-open":
    '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  layers:
    '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  cpu:
    '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  "graduation-cap":
    '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  "heart-pulse":
    '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
  building:
    '<rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
  compass:
    '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  globe:
    '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  "trending-up":
    '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  "shield-check":
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  "check-circle":
    '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
  "bar-chart":
    '<line x1="12" x2="12" y1="20" y2="10"/><line x1="18" x2="18" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="16"/>',
  "dollar-sign":
    '<line x1="12" x2="12" y1="2" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  zap:
    '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  star:
    '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  mail:
    '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  phone:
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  "map-pin":
    '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  package:
    '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  truck:
    '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  clock:
    '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  activity:
    '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  flame:
    '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  feather:
    '<path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z"/><path d="M16 8 2 22"/><path d="M17.5 15H9"/>',
  bookmark:
    '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  target:
    '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  award:
    '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  heart:
    '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  key:
    '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
  sun:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  "arrow-right":
    '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  "pen-tool":
    '<path d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z"/><path d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18"/><path d="m2.3 2.3 7.286 7.286"/><circle cx="11" cy="11" r="2"/>',
  grid:
    '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  calendar:
    '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  lock:
    '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  tag:
    '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
  eye:
    '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
};

export function renderLucideSvg(iconName: string, size = 20): string {
  const key = (iconName || "check-circle").toLowerCase().trim();
  const paths = LUCIDE_ICON_PATHS[key] || LUCIDE_ICON_PATHS["check-circle"];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

function buildDomainHeroVisual(
  category: WebsiteCategoryId,
  theme: WebsiteThemeSpec,
  plan: WebsitePlanSpec,
  content: WebsiteContentSpec
): string {
  const accent = sanitizeCssHex(theme.accent, "#1E40AF");
  const surface = sanitizeCssHex(theme.surface, "#FFFFFF");
  const surfaceAlt = sanitizeCssHex(theme.surfaceAlt, "#F1F5F9");
  const border = sanitizeCssHex(theme.border, "#E2E8F0");
  const ink = sanitizeCssHex(theme.ink, "#0F172A");
  const muted = sanitizeCssHex(theme.mutedInk, "#475569");
  const mainIcon = renderLucideSvg(theme.iconSet[0] || "layers", 26);

  const items = (content.offerings || []).slice(0, 3);
  return `<div class="hero-visual-panel" style="background:linear-gradient(145deg,${surfaceAlt} 0%,${surface} 100%);border:1px solid ${border};border-radius:${theme.radiusPx + 4}px;padding:24px;">
    <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid ${border};">
      <div style="display:flex;align-items:center;gap:12px;">
        <div style="width:44px;height:44px;border-radius:${Math.max(8, theme.radiusPx)}px;background:${accent};color:${sanitizeCssHex(theme.accentInk, "#FFFFFF")};display:flex;align-items:center;justify-content:center;">${mainIcon}</div>
        <div>
          <div style="font-weight:700;font-size:15px;color:${ink};">${escapeHtml(plan.siteName)}</div>
          <div style="font-size:12px;color:${muted};">${escapeHtml(plan.tagline)}</div>
        </div>
      </div>
    </div>
    <div style="display:grid;gap:12px;margin-top:18px;">
      ${items
        .map(
          (item, i) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;background:${surface};border:1px solid ${border};border-radius:${theme.radiusPx}px;">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
              <span style="color:${accent};flex-shrink:0;display:inline-flex;">${renderLucideSvg(item.icon || theme.iconSet[i] || "check-circle", 18)}</span>
              <div style="min-width:0;">
                <div style="font-weight:600;font-size:13.5px;color:${ink};">${escapeHtml(item.title)}</div>
                <div style="font-size:12px;color:${muted};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.description)}</div>
              </div>
            </div>
            ${item.priceOrMeta ? `<span style="font-size:12px;font-weight:600;color:${accent};white-space:nowrap;">${escapeHtml(item.priceOrMeta)}</span>` : ""}
          </div>`
        )
        .join("")}
    </div>
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid ${border};display:flex;align-items:center;justify-content:space-between;font-size:12px;color:${muted};">
      <span>${escapeHtml(category === "income" ? "Transparent Execution" : "Verified Quality")}</span>
      <span>${escapeHtml(content.contactLocation)}</span>
    </div>
  </div>`;
}

function buildGoogleFontsUrl(displayFont: string, bodyFont: string): string {
  const fonts = Array.from(new Set([displayFont, bodyFont].filter(Boolean)));
  const families = fonts
    .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@400;500;600;700`)
    .join("&");
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

/**
 * Renders a complete, self-contained, zero-watermark HTML document for a generated WebsiteProject.
 */
export function renderWebsiteHtml(spec: {
  category: WebsiteCategoryId;
  plan: WebsitePlanSpec;
  theme: WebsiteThemeSpec;
  content: WebsiteContentSpec;
  heroImageDataUrl?: string;
}): string {
  const siteName = stripForbiddenWatermarks(spec.plan.siteName, spec.plan.siteName) || "Brand Studio";
  const clean = (s: string | undefined) => stripForbiddenWatermarks(s || "", siteName);

  const theme = spec.theme;
  const canvas = sanitizeCssHex(theme.canvas, "#FFFFFF");
  const surface = sanitizeCssHex(theme.surface, "#F8FAFC");
  const surfaceAlt = sanitizeCssHex(theme.surfaceAlt, "#F1F5F9");
  const ink = sanitizeCssHex(theme.ink, "#0F172A");
  const mutedInk = sanitizeCssHex(theme.mutedInk, "#475569");
  const accent = sanitizeCssHex(theme.accent, "#1E40AF");
  const accentInk = sanitizeCssHex(theme.accentInk, "#FFFFFF");
  const border = sanitizeCssHex(theme.border, "#E2E8F0");
  const radius = Math.max(4, Math.min(20, theme.radiusPx || 10));

  const fontsUrl = buildGoogleFontsUrl(theme.displayFont, theme.bodyFont);
  const navLinks = (spec.plan.navLinks || ["About", "Services", "Pricing", "Contact"]).slice(0, 5);
  const sectionIds = ["about", "offerings", "features", "testimonials", "pricing", "contact"];

  const heroMedia = isSafeRenderImageSrc(spec.heroImageDataUrl)
    ? `<div style="border-radius:${radius + 4}px;overflow:hidden;border:1px solid ${border};background:${surfaceAlt};">
        <img src="${escapeHtml(spec.heroImageDataUrl || "")}" alt="${escapeHtml(siteName)}" style="width:100%;height:100%;min-height:320px;max-height:460px;object-fit:cover;display:block;" />
      </div>`
    : buildDomainHeroVisual(spec.category, theme, spec.plan, spec.content);

  const isCenteredHero = theme.layoutStyle === "classic-column";

  const offeringsCards = (spec.content.offerings || [])
    .map((item, idx) => {
      const spanTwo = theme.layoutStyle === "modern-bento" && idx === 0 ? "bento-wide" : "";
      return `<article class="card ${spanTwo}">
        <div class="card-head">
          <span class="icon-box">${renderLucideSvg(item.icon || theme.iconSet[idx] || "layers", 20)}</span>
          ${item.priceOrMeta ? `<span class="meta-label">${escapeHtml(clean(item.priceOrMeta))}</span>` : ""}
        </div>
        <h3>${escapeHtml(clean(item.title))}</h3>
        <p>${escapeHtml(clean(item.description))}</p>
      </article>`;
    })
    .join("");

  const featureItems = (spec.content.features || [])
    .map(
      (f, idx) => `<div class="feature-row">
        <span class="icon-box">${renderLucideSvg(f.icon || theme.iconSet[idx] || "check-circle", 18)}</span>
        <div>
          <h3>${escapeHtml(clean(f.title))}</h3>
          <p>${escapeHtml(clean(f.description))}</p>
        </div>
      </div>`
    )
    .join("");

  const testimonialCards = (spec.content.testimonials || [])
    .map(
      (t) => `<blockquote class="card testimonial-card">
        <p class="quote">“${escapeHtml(clean(t.quote))}”</p>
        <footer>
          <strong>${escapeHtml(clean(t.author))}</strong>
          <span> · ${escapeHtml(clean(t.role))}</span>
        </footer>
      </blockquote>`
    )
    .join("");

  const pricingSection =
    spec.content.pricing && spec.content.pricing.length > 0
      ? `<section id="pricing" class="section alt-band">
        <div class="container">
          <div class="section-header">
            <h2>${escapeHtml(clean(spec.content.pricingHeading || "Transparent Plans"))}</h2>
          </div>
          <div class="grid-3">
            ${spec.content.pricing
              .map(
                (tier) => `<article class="card ${tier.highlighted ? "tier-highlight" : ""}">
                  <div class="tier-audience">${escapeHtml(clean(tier.audience))}</div>
                  <h3>${escapeHtml(clean(tier.name))}</h3>
                  <div class="tier-price">${escapeHtml(clean(tier.price))}</div>
                  <ul class="check-list">
                    ${(tier.features || [])
                      .map(
                        (feat) =>
                          `<li><span class="check-icon">${renderLucideSvg("check-circle", 15)}</span><span>${escapeHtml(clean(feat))}</span></li>`
                      )
                      .join("")}
                  </ul>
                  <a href="#contact" class="btn ${tier.highlighted ? "btn-primary" : "btn-secondary"}" style="width:100%;justify-content:center;margin-top:auto;">
                    ${escapeHtml(clean(spec.plan.primaryCta))}
                  </a>
                </article>`
              )
              .join("")}
          </div>
        </div>
      </section>`
      : "";

  const faqSection =
    spec.content.faqs && spec.content.faqs.length > 0
      ? `<section id="faq" class="section">
        <div class="container narrow">
          <div class="section-header">
            <h2>${escapeHtml(clean(spec.content.faqHeading || "Frequently Asked Questions"))}</h2>
          </div>
          <div class="faq-list">
            ${spec.content.faqs
              .map(
                (faq) => `<details class="faq-item">
                  <summary>${escapeHtml(clean(faq.question))}</summary>
                  <p>${escapeHtml(clean(faq.answer))}</p>
                </details>`
              )
              .join("")}
          </div>
        </div>
      </section>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(siteName)} — ${escapeHtml(clean(spec.plan.tagline))}</title>
  <meta name="description" content="${escapeHtml(clean(spec.content.heroSubheadline).slice(0, 155))}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${escapeHtml(fontsUrl)}" rel="stylesheet" />
  <style>
    :root {
      --canvas: ${canvas};
      --surface: ${surface};
      --surface-alt: ${surfaceAlt};
      --ink: ${ink};
      --muted: ${mutedInk};
      --accent: ${accent};
      --accent-ink: ${accentInk};
      --border: ${border};
      --radius: ${radius}px;
      --font-display: "${escapeHtml(theme.displayFont)}", system-ui, -apple-system, sans-serif;
      --font-body: "${escapeHtml(theme.bodyFont)}", system-ui, -apple-system, sans-serif;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      background: var(--canvas);
      color: var(--ink);
      font-family: var(--font-body);
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
      overflow-x: hidden;
    }
    a { color: inherit; text-decoration: none; }
    h1, h2, h3 {
      font-family: var(--font-display);
      line-height: 1.15;
      margin: 0;
      letter-spacing: -0.02em;
      text-wrap: balance;
    }
    p { margin: 0; color: var(--muted); }
    .container { max-width: 1140px; margin: 0 auto; padding: 0 24px; }
    .container.narrow { max-width: 820px; }

    /* Header (3-zone contract) */
    .site-header {
      position: sticky;
      top: 0;
      z-index: 40;
      background: var(--canvas);
      border-bottom: 1px solid var(--border);
    }
    .header-inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
      height: 68px;
    }
    .brand {
      font-family: var(--font-display);
      font-weight: 700;
      font-size: 1.2rem;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .nav-links {
      display: flex;
      align-items: center;
      gap: 28px;
      font-size: 0.92rem;
      font-weight: 500;
      color: var(--muted);
    }
    .nav-links a { white-space: nowrap; transition: color 0.15s ease; }
    .nav-links a:hover { color: var(--ink); }
    .header-actions { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }
    .mobile-menu-btn {
      display: none;
      background: transparent;
      border: 1px solid var(--border);
      color: var(--ink);
      border-radius: var(--radius);
      padding: 8px 12px;
      cursor: pointer;
      font-family: inherit;
      font-size: 0.875rem;
    }
    .mobile-drawer {
      display: none;
      border-top: 1px solid var(--border);
      padding: 16px 24px;
      background: var(--canvas);
      flex-direction: column;
      gap: 12px;
    }
    .mobile-drawer.open { display: flex; }

    .btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 11px 20px;
      border-radius: var(--radius);
      font-weight: 600;
      font-size: 0.92rem;
      cursor: pointer;
      border: 1px solid transparent;
      white-space: nowrap;
      transition: transform 0.15s ease, opacity 0.15s ease;
    }
    .btn:hover { opacity: 0.93; transform: translateY(-1px); }
    .btn-primary { background: var(--accent); color: var(--accent-ink); }
    .btn-secondary { background: var(--surface); color: var(--ink); border-color: var(--border); }

    /* Hero */
    .hero { padding: 72px 0 64px; }
    .hero-grid {
      display: grid;
      grid-template-columns: ${isCenteredHero ? "1fr" : "1.15fr 0.85fr"};
      gap: 44px;
      align-items: center;
    }
    ${isCenteredHero ? ".hero-copy { max-width: 740px; margin: 0 auto; text-align: center; } .hero-ctas { justify-content: center; }" : ""}
    .eyebrow {
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--accent);
      margin-bottom: 14px;
    }
    .hero h1 { font-size: clamp(2.15rem, 4.2vw, 3.5rem); margin-bottom: 18px; }
    .hero-sub { font-size: 1.08rem; max-width: 60ch; margin-bottom: 28px; ${isCenteredHero ? "margin-left:auto;margin-right:auto;" : ""} }
    .hero-ctas { display: flex; flex-wrap: wrap; gap: 12px; }

    /* Sections */
    .section { padding: 72px 0; }
    .alt-band { background: var(--surface-alt); border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }
    .section-header { margin-bottom: 36px; max-width: 640px; }
    .section-header h2 { font-size: clamp(1.6rem, 2.8vw, 2.35rem); margin-bottom: 10px; }

    .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; }
    ${theme.layoutStyle === "modern-bento" ? ".bento-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; } .bento-wide { grid-column: span 2; }" : ""}

    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 26px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .card h3 { font-size: 1.18rem; }
    .card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .icon-box {
      width: 40px;
      height: 40px;
      border-radius: calc(var(--radius) * 0.75);
      background: var(--surface-alt);
      color: var(--accent);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .meta-label { font-size: 0.85rem; font-weight: 600; color: var(--accent); font-variant-numeric: tabular-nums; }

    .about-grid { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 36px; align-items: start; }
    .check-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
    .check-list li { display: flex; align-items: flex-start; gap: 10px; font-size: 0.94rem; color: var(--ink); }
    .check-icon { color: var(--accent); margin-top: 3px; flex-shrink: 0; display: inline-flex; }

    .feature-row {
      display: flex;
      align-items: flex-start;
      gap: 16px;
      padding: 22px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    .feature-row h3 { font-size: 1.05rem; margin-bottom: 6px; }

    .testimonial-card { margin: 0; }
    .testimonial-card .quote { font-size: 1.02rem; color: var(--ink); line-height: 1.65; }
    .testimonial-card footer { margin-top: auto; padding-top: 12px; font-size: 0.86rem; color: var(--muted); }
    .testimonial-card strong { color: var(--ink); }

    .tier-highlight { border-color: var(--accent); box-shadow: 0 10px 30px -15px rgba(0,0,0,0.22); }
    .tier-audience { font-size: 0.82rem; color: var(--muted); }
    .tier-price { font-family: var(--font-display); font-size: 2rem; font-weight: 700; font-variant-numeric: tabular-nums; margin: 4px 0 8px; }

    .faq-list { display: grid; gap: 12px; }
    .faq-item {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 18px 22px;
    }
    .faq-item summary { font-weight: 600; cursor: pointer; list-style: none; display: flex; justify-content: space-between; align-items: center; }
    .faq-item summary::after { content: "+"; font-size: 1.2rem; color: var(--muted); }
    .faq-item[open] summary::after { content: "−"; }
    .faq-item p { margin-top: 10px; font-size: 0.94rem; }

    .contact-grid { display: grid; grid-template-columns: 0.95fr 1.05fr; gap: 36px; align-items: start; }
    .contact-meta { display: grid; gap: 14px; margin-top: 22px; }
    .contact-line { display: flex; align-items: center; gap: 12px; font-size: 0.95rem; color: var(--ink); }
    .contact-form {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 28px;
      display: grid;
      gap: 14px;
    }
    .contact-form label { font-size: 0.85rem; font-weight: 600; display: grid; gap: 6px; }
    .contact-form input, .contact-form textarea {
      width: 100%;
      padding: 11px 13px;
      border: 1px solid var(--border);
      border-radius: calc(var(--radius) * 0.75);
      background: var(--canvas);
      color: var(--ink);
      font-family: inherit;
      font-size: 0.95rem;
    }
    .form-notice {
      display: none;
      padding: 12px 14px;
      border-radius: calc(var(--radius) * 0.75);
      background: var(--surface-alt);
      border: 1px solid var(--accent);
      color: var(--ink);
      font-size: 0.9rem;
    }
    .form-notice.show { display: block; }

    .site-footer {
      border-top: 1px solid var(--border);
      padding: 36px 0;
      font-size: 0.88rem;
      color: var(--muted);
    }
    .footer-inner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }
    .footer-links { display: flex; flex-wrap: wrap; gap: 20px; }

    @media (max-width: 900px) {
      .hero-grid, .about-grid, .contact-grid, .grid-3, .grid-2 { grid-template-columns: 1fr; }
      .bento-grid { grid-template-columns: 1fr; }
      .bento-wide { grid-column: auto; }
      .nav-links, .header-cta-desktop { display: none; }
      .mobile-menu-btn { display: inline-flex; }
    }
  </style>
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a href="#top" class="brand">${escapeHtml(siteName)}</a>
      <nav class="nav-links" aria-label="Primary navigation">
        ${navLinks
          .map((label, idx) => `<a href="#${sectionIds[idx] || "contact"}">${escapeHtml(clean(label))}</a>`)
          .join("")}
      </nav>
      <div class="header-actions">
        <a href="#contact" class="btn btn-primary header-cta-desktop">${escapeHtml(clean(spec.plan.primaryCta))}</a>
        <button type="button" class="mobile-menu-btn" id="menuToggle" aria-expanded="false">Menu</button>
      </div>
    </div>
    <div class="mobile-drawer" id="mobileDrawer">
      ${navLinks
        .map((label, idx) => `<a href="#${sectionIds[idx] || "contact"}" class="drawer-link">${escapeHtml(clean(label))}</a>`)
        .join("")}
      <a href="#contact" class="btn btn-primary drawer-link">${escapeHtml(clean(spec.plan.primaryCta))}</a>
    </div>
  </header>

  <main id="top">
    <section class="hero">
      <div class="container hero-grid">
        <div class="hero-copy">
          <div class="eyebrow">${escapeHtml(clean(spec.content.heroEyebrow))}</div>
          <h1>${escapeHtml(clean(spec.content.heroHeadline))}</h1>
          <p class="hero-sub">${escapeHtml(clean(spec.content.heroSubheadline))}</p>
          <div class="hero-ctas">
            <a href="#contact" class="btn btn-primary">${escapeHtml(clean(spec.plan.primaryCta))}</a>
            <a href="#offerings" class="btn btn-secondary">${escapeHtml(clean(spec.plan.secondaryCta))}</a>
          </div>
        </div>
        ${heroMedia}
      </div>
    </section>

    <section id="about" class="section alt-band">
      <div class="container about-grid">
        <div>
          <div class="section-header" style="margin-bottom:18px;">
            <h2>${escapeHtml(clean(spec.content.aboutHeading))}</h2>
          </div>
          <p style="font-size:1.03rem;">${escapeHtml(clean(spec.content.aboutBody))}</p>
        </div>
        <div class="card">
          <h3 style="font-size:1rem;">Key Commitments</h3>
          <ul class="check-list">
            ${(spec.content.aboutHighlights || [])
              .map(
                (h) => `<li><span class="check-icon">${renderLucideSvg("check-circle", 16)}</span><span>${escapeHtml(clean(h))}</span></li>`
              )
              .join("")}
          </ul>
        </div>
      </div>
    </section>

    <section id="offerings" class="section">
      <div class="container">
        <div class="section-header">
          <h2>${escapeHtml(clean(spec.content.offeringsHeading))}</h2>
          <p>${escapeHtml(clean(spec.plan.valueProposition))}</p>
        </div>
        <div class="${theme.layoutStyle === "modern-bento" ? "bento-grid" : "grid-3"}">
          ${offeringsCards}
        </div>
      </div>
    </section>

    <section id="features" class="section alt-band">
      <div class="container">
        <div class="section-header">
          <h2>${escapeHtml(clean(spec.content.featuresHeading))}</h2>
        </div>
        <div class="grid-3">
          ${featureItems}
        </div>
      </div>
    </section>

    <section id="testimonials" class="section">
      <div class="container">
        <div class="section-header">
          <h2>${escapeHtml(clean(spec.content.testimonialsHeading))}</h2>
        </div>
        <div class="grid-2">
          ${testimonialCards}
        </div>
      </div>
    </section>

    ${pricingSection}
    ${faqSection}

    <section id="contact" class="section ${faqSection ? "alt-band" : ""}">
      <div class="container contact-grid">
        <div>
          <div class="section-header" style="margin-bottom:14px;">
            <h2>${escapeHtml(clean(spec.content.contactHeading))}</h2>
            <p>${escapeHtml(clean(spec.content.contactSubheading))}</p>
          </div>
          <div class="contact-meta">
            <div class="contact-line"><span style="color:var(--accent);display:inline-flex;">${renderLucideSvg("mail", 18)}</span><span>${escapeHtml(clean(spec.content.contactEmail))}</span></div>
            <div class="contact-line"><span style="color:var(--accent);display:inline-flex;">${renderLucideSvg("phone", 18)}</span><span>${escapeHtml(clean(spec.content.contactPhone))}</span></div>
            <div class="contact-line"><span style="color:var(--accent);display:inline-flex;">${renderLucideSvg("map-pin", 18)}</span><span>${escapeHtml(clean(spec.content.contactLocation))}</span></div>
          </div>
        </div>
        <form class="contact-form" id="contactForm">
          <label>Full Name<input type="text" name="name" required placeholder="Your name" /></label>
          <label>Email Address<input type="email" name="email" required placeholder="you@example.com" /></label>
          <label>How can we help?<textarea name="message" rows="4" required placeholder="Share your goals or timeline..."></textarea></label>
          <button type="submit" class="btn btn-primary" style="justify-content:center;">Send Message</button>
          <div class="form-notice" id="formNotice" role="status">Thank you! Your message has been received by ${escapeHtml(siteName)}.</div>
        </form>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <span>${escapeHtml(clean(spec.content.footerCopyright || `© ${new Date().getFullYear()} ${siteName}. All rights reserved.`))}</span>
      <div class="footer-links">
        ${navLinks
          .map((label, idx) => `<a href="#${sectionIds[idx] || "contact"}">${escapeHtml(clean(label))}</a>`)
          .join("")}
      </div>
    </div>
  </footer>

  <script>
    (function() {
      var toggle = document.getElementById("menuToggle");
      var drawer = document.getElementById("mobileDrawer");
      if (toggle && drawer) {
        toggle.addEventListener("click", function() {
          var isOpen = drawer.classList.toggle("open");
          toggle.setAttribute("aria-expanded", String(isOpen));
        });
        var links = drawer.querySelectorAll(".drawer-link");
        for (var i = 0; i < links.length; i++) {
          links[i].addEventListener("click", function() {
            drawer.classList.remove("open");
            toggle.setAttribute("aria-expanded", "false");
          });
        }
      }
      var form = document.getElementById("contactForm");
      var notice = document.getElementById("formNotice");
      if (form && notice) {
        form.addEventListener("submit", function(e) {
          e.preventDefault();
          notice.classList.add("show");
          form.reset();
        });
      }
    })();
  </script>
</body>
</html>`;
}
