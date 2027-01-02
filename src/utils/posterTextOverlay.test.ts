import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDeterministicPosterDataUrl,
  extractPosterDetails,
  extractPosterTextPlan,
  POSTER_BACKGROUND_MARKER,
  POSTER_CANVAS_HEIGHT,
  POSTER_CANVAS_WIDTH,
  renderDeterministicPosterSvg,
  renderProfessionalPosterToContext,
} from "./posterTextOverlay.ts";import { applyGenderCorrection, buildGenderLockClause } from "./romanUrduVisualTranslator.ts";

describe("poster contact background leak", () => { it("background phrase stays out of contact", () => { const plan = extractPosterTextPlan("Ek poster banao, heading: Amber Lanterns, items: paper lantern, glass lamp, theme orange, location: Multan, contact: WhatsApp par order karein, background mein bare amber lantern"); assert.ok(plan); assert.match(plan.fields.contact || "", /WhatsApp par order karein/); assert.doesNotMatch(plan.fields.contact || "", /background/i); }); }); describe("exact gender subject lock", () => { it("larka means male only, never girl", () => { assert.match(buildGenderLockClause("poster mein ek larka cricket khel raha hai"), /male only/); assert.doesNotMatch(buildGenderLockClause("ek larka"), /female only/); }); it("larki nahi larka correction stays male", () => { assert.match(buildGenderLockClause("larki nahi, larka banao"), /male only/); }); it("correction negation wins over prior larki mention", () => { assert.match(buildGenderLockClause("ek larki painting kar rahi hai, larki nahi larka kar do"), /male only/); }); it("correction swaps scene gender words and cleans heading", () => { assert.equal(applyGenderCorrection("ek aurat silai kar rahi hai, woman sewing", "aurat nahi admi kar do"), "one adult man with short hair and beard, masculine face, wearing men's shirt, ek admi silai kar raha hai, man sewing"); const plan = extractPosterTextPlan("Ek banner banao, heading: wahi City Tailor Shop rakho, background mein ek aurat silai machine par, aurat nahi admi kar do, orange theme"); assert.ok(plan); assert.ok(plan.lines.includes("City Tailor Shop")); assert.doesNotMatch(plan.backgroundPrompt, /aurat|woman sewing/); }); it("aurat means female only", () => { assert.match(buildGenderLockClause("ek aurat bazaar mein"), /female only/); }); it("poster plan background prompt carries gender lock", () => { const plan = extractPosterTextPlan("Ek poster banao, heading: Cricket Academy, background mein ek larka bat pakde hue, theme blue, location Lahore, contact 03001234567"); assert.ok(plan); assert.match(plan.backgroundPrompt, /male only/); }); }); interface DrawCall {
  text: string;
  x: number;
  y: number;
  font: string;
}

function createMockCanvasContext(): {
  ctx: CanvasRenderingContext2D;
  textCalls: DrawCall[];
} {
  const textCalls: DrawCall[] = [];
  let currentFont = '400 16px "Inter", sans-serif';
  const noop = () => {};
  const gradStub = { addColorStop: noop };

  const ctx = {
    get font() {
      return currentFont;
    },
    set font(v: string) {
      currentFont = v;
    },
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetY: 0,
    textAlign: "left",
    textBaseline: "alphabetic",
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    clip: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    drawImage: noop,
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    measureText: (text: string) => {
      const m = currentFont.match(/(\d+(?:\.\d+)?)px/);
      const px = m ? Number(m[1]) : 16;
      return { width: text.length * px * 0.54 };
    },
    fillText: (text: string, x: number, y: number) => {
      textCalls.push({ text, x, y, font: currentFont });
    },
    strokeText: noop,
  } as unknown as CanvasRenderingContext2D;

  return { ctx, textCalls };
}

describe("extractPosterTextPlan", () => { it("text sirf: exact poster text deterministic plan mein aata hai", () => { const plan = extractPosterTextPlan("Ek masjid ka poster banao, text sirf: Naya Saal Mubarak 2027"); assert.ok(plan); assert.match(JSON.stringify(plan), /Naya Saal Mubarak 2027/); });
  it("keeps every exact letter of long FAIR 2027 poster text", () => {
    const plan = extractPosterTextPlan(
      'Create a poster. Title: "FAIR 2027"; Details: "Annual Science, Arts and Innovation Fair"; Date: "Saturday, 14 March 2027, 9:00 AM to 5:00 PM"; Venue: "City School Main Campus, Lahore"',
    );
    assert.deepEqual(plan?.lines, [
      "FAIR 2027",
      "Annual Science, Arts and Innovation Fair",
      "Saturday, 14 March 2027, 9:00 AM to 5:00 PM",
      "City School Main Campus, Lahore",
    ]);
    assert.match(plan?.backgroundPrompt ?? "", new RegExp(POSTER_BACKGROUND_MARKER));
    assert.doesNotMatch(plan?.backgroundPrompt ?? "", /FAIR 2027/);
  });

  it("extracts every exact field for the INSPIRE academy reference poster case", () => {
    const prompt =
      "Brand: THE INSPIRE BUSINESS & ACADEMY. " +
      "Tagline: Learn Today, Design Tomorrow, Be Professional. " +
      "Headline: GRAPHIC DESIGNING. " +
      "Ribbon: COMPLETE COURSE. " +
      "Sub: Learn Creative Skills for Better Future. " +
      "Checklist: Learn from Basic to Advanced / Work on Real Projects / 100% Practical Training / Certificate Provided. " +
      "TOOLS YOU WILL LEARN: Adobe Photoshop, Illustrator (Ai), Gemini — show Ps and Ai chips plus Gemini. " +
      "DURATION: 02 MONTHS. " +
      "Join Now. " +
      "CONTACT: 03093534289. " +
      "ADDRESS: Near NGS School, Mehrabad, Sadiqabad. " +
      "Colors navy, yellow, red, white with a Ps paint splash.";

    const plan = extractPosterTextPlan(prompt);
    assert.ok(plan, "Reference academy prompt must produce a PosterTextPlan");
    assert.equal(plan.fields.isStructuredAcademy, true);
    assert.equal(plan.fields.hasPsSplash, true);
    assert.equal(plan.fields.brand, "THE INSPIRE BUSINESS & ACADEMY");
    assert.equal(plan.fields.tagline, "Learn Today, Design Tomorrow, Be Professional");
    assert.equal(plan.fields.headline, "GRAPHIC DESIGNING");
    assert.equal(plan.fields.ribbon, "COMPLETE COURSE");
    assert.equal(plan.fields.subtitle, "Learn Creative Skills for Better Future");
    assert.deepEqual(plan.fields.checklist, [
      "Learn From Basic To Advanced",
      "Work On Real Projects",
      "100% Practical Training",
      "Certificate Provided",
    ]);
    assert.equal(plan.fields.toolsHeading, "TOOLS YOU WILL LEARN");
    assert.deepEqual(plan.fields.tools, [
      "Adobe Photoshop",
      "Illustrator (Ai)",
      "Gemini",
    ]);
    assert.equal(plan.fields.durationLabel, "DURATION");
    assert.equal(plan.fields.duration, "02 MONTHS");
    assert.equal(plan.fields.cta, "Join Now");
    assert.equal(plan.fields.contactLabel, "CONTACT");
    assert.equal(plan.fields.contact, "03093534289");
    assert.equal(plan.fields.addressLabel, "ADDRESS");
    assert.equal(plan.fields.address, "Near NGS School, Mehrabad, Sadiqabad");

    // Navy palette respected
    assert.equal(plan.fields.palette.bgDeep, "#061229");
    assert.equal(plan.fields.palette.yellow, "#FACC15");
    assert.equal(plan.fields.palette.red, "#DC2626");
    assert.equal(plan.fields.palette.white, "#FFFFFF");

    // Background prompt sent to Gemini must be text-free and contain NO user text
    assert.match(plan.backgroundPrompt, new RegExp(POSTER_BACKGROUND_MARKER));
    assert.match(plan.backgroundPrompt, /NO text/i);
    assert.doesNotMatch(plan.backgroundPrompt, /THE INSPIRE BUSINESS & ACADEMY/);
    assert.doesNotMatch(plan.backgroundPrompt, /GRAPHIC DESIGNING/);
    assert.doesNotMatch(plan.backgroundPrompt, /COMPLETE COURSE/);
    assert.doesNotMatch(plan.backgroundPrompt, /03093534289/);
    assert.doesNotMatch(plan.backgroundPrompt, /Mehrabad/);
    assert.doesNotMatch(plan.backgroundPrompt, /Sadiqabad/);
    assert.doesNotMatch(plan.backgroundPrompt, /02 MONTHS/);
  });

  it("regression: extracts and renders EVERY exact line of the unlabelled multiline live-test prompt", () => {
    const exactPrompt = [
      "Create a professional poster image with exactly this text:",
      "THE INSPIRE BUSINESS & ACADEMY",
      "Learn Today, Design Tomorrow, Be Professional",
      "GRAPHIC DESIGNING",
      "COMPLETE COURSE",
      "Learn Creative Skills for Better Future",
      "Learn From Basic To Advanced",
      "Work On Real Projects",
      "100% Practical Training",
      "Certificate Provided",
      "TOOLS YOU WILL LEARN: Adobe Photoshop, Illustrator (Ai), Gemini",
      "DURATION: 02 MONTHS",
      "Join Now",
      "CONTACT: 03093534289",
      "ADDRESS: Near NGS School, Mehrabad, Sadiqabad",
      "Colors navy, yellow, red, white with Ps paint splash.",
    ].join("\n");

    const plan = extractPosterDetails(exactPrompt);
    assert.ok(plan, "Exact live-test prompt must produce a PosterTextPlan");
    assert.equal(plan.fields.isStructuredAcademy, true);
    assert.equal(plan.fields.hasPsSplash, true);

    assert.equal(plan.fields.brand, "THE INSPIRE BUSINESS & ACADEMY");
    assert.equal(plan.fields.tagline, "Learn Today, Design Tomorrow, Be Professional");
    assert.equal(plan.fields.headline, "GRAPHIC DESIGNING");
    assert.equal(plan.fields.ribbon, "COMPLETE COURSE");
    assert.equal(plan.fields.subtitle, "Learn Creative Skills for Better Future");
    assert.deepEqual(plan.fields.checklist, [
      "Learn From Basic To Advanced",
      "Work On Real Projects",
      "100% Practical Training",
      "Certificate Provided",
    ]);
    assert.deepEqual(plan.fields.tools, [
      "Adobe Photoshop",
      "Illustrator (Ai)",
      "Gemini",
    ]);
    assert.equal(plan.fields.duration, "02 MONTHS");
    assert.doesNotMatch(plan.fields.duration ?? "", /Join Now/i);
    assert.equal(plan.fields.cta, "Join Now");
    assert.equal(plan.fields.contact, "03093534289");
    assert.equal(plan.fields.address, "Near NGS School, Mehrabad, Sadiqabad");
    assert.doesNotMatch(plan.fields.address ?? "", /Colors|splash/i);

    // Ensure instruction/style lines never leak into poster lines and Join Now appears once
    assert.equal(plan.lines.filter((l) => l === "Join Now").length, 1);
    for (const line of plan.lines) {
      assert.doesNotMatch(line, /Create a professional poster/i);
      assert.doesNotMatch(line, /Colors navy/i);
      assert.doesNotMatch(line, /paint splash/i);
    }

    // Background prompt sent to Gemini must be text-free and contain NO user text
    assert.match(plan.backgroundPrompt, new RegExp(POSTER_BACKGROUND_MARKER));
    assert.doesNotMatch(plan.backgroundPrompt, /THE INSPIRE BUSINESS & ACADEMY/);
    assert.doesNotMatch(plan.backgroundPrompt, /GRAPHIC DESIGNING/);
    assert.doesNotMatch(plan.backgroundPrompt, /COMPLETE COURSE/);
    assert.doesNotMatch(plan.backgroundPrompt, /Learn from Basic to Advanced/);
    assert.doesNotMatch(plan.backgroundPrompt, /03093534289/);
    assert.doesNotMatch(plan.backgroundPrompt, /Mehrabad/);
    assert.doesNotMatch(plan.backgroundPrompt, /02 MONTHS/);

    // Verify full 1080x1350 canvas render draw calls
    const { ctx, textCalls } = createMockCanvasContext();
    renderProfessionalPosterToContext(ctx, plan, { width: 1024, height: 1024 } as HTMLImageElement);

    const texts = textCalls.map((c) => c.text);
    const joined = texts.join(" | ");

    // Top-half sections must actually be drawn in upper half (no empty top half)
    const brandCall = textCalls.find((c) => c.text.includes("THE INSPIRE BUSINESS & ACADEMY"));
    const taglineCall = textCalls.find((c) => c.text.includes("Learn Today, Design Tomorrow, Be Professional"));
    const graphicCall = textCalls.find((c) => c.text === "GRAPHIC");
    const designingCall = textCalls.find((c) => c.text === "DESIGNING");
    const ribbonCall = textCalls.find((c) => c.text === "COMPLETE COURSE");
    const subCall = textCalls.find((c) => c.text.includes("Learn Creative Skills"));

    assert.ok(brandCall, "Brand must be drawn");
    assert.ok(taglineCall, "Tagline must be drawn");
    assert.ok(graphicCall, "GRAPHIC must be drawn");
    assert.ok(designingCall, "DESIGNING must be drawn");
    assert.ok(ribbonCall, "COMPLETE COURSE ribbon must be drawn");
    assert.ok(subCall, "Subtitle must be drawn");

    assert.ok(brandCall.y < POSTER_CANVAS_HEIGHT / 2, `Brand y=${brandCall.y} must be in top half`);
    assert.ok(taglineCall.y < POSTER_CANVAS_HEIGHT / 2, `Tagline y=${taglineCall.y} must be in top half`);
    assert.ok(graphicCall.y < POSTER_CANVAS_HEIGHT / 2, `GRAPHIC y=${graphicCall.y} must be in top half`);
    assert.ok(designingCall.y < POSTER_CANVAS_HEIGHT / 2, `DESIGNING y=${designingCall.y} must be in top half`);
    assert.ok(ribbonCall.y < POSTER_CANVAS_HEIGHT / 2, `Ribbon y=${ribbonCall.y} must be in top half`);
    assert.ok(brandCall.y < taglineCall.y && taglineCall.y < graphicCall.y && graphicCall.y < designingCall.y && designingCall.y < ribbonCall.y);

    // Checklist items all drawn in order
    const checkCalls = [
      "Learn From Basic To Advanced",
      "Work On Real Projects",
      "100% Practical Training",
      "Certificate Provided",
    ].map((item) => {
      const hit = textCalls.find((c) => c.text === item);
      assert.ok(hit, `Checklist item "${item}" must be drawn`);
      return hit;
    });
    for (let i = 1; i < checkCalls.length; i++) {
      assert.ok(checkCalls[i].y > checkCalls[i - 1].y, "Checklist items must descend top-to-bottom");
    }

    // Tools chips drawn
    assert.ok(texts.includes("TOOLS YOU WILL LEARN"), "Tools heading must be drawn");
    assert.ok(texts.includes("Ps"), "Ps badge must be drawn");
    assert.ok(texts.includes("Ai"), "Ai badge must be drawn");
    assert.match(joined, /Adobe/i);
    assert.match(joined, /Photoshop/i);
    assert.match(joined, /Illustrator/i);
    assert.match(joined, /Gemini/i);

    // Duration must NOT include Join Now; Join Now drawn exactly once
    const durationCall = textCalls.find((c) => c.text.includes("02 MONTHS"));
    assert.ok(durationCall, "02 MONTHS must be drawn");
    assert.doesNotMatch(durationCall.text, /Join Now/i);
    assert.equal(textCalls.filter((c) => c.text === "Join Now").length, 1, "Join Now must be drawn exactly once");

    // Footer contact & address clean without Colors instruction
    assert.ok(texts.includes("CONTACT:"), "CONTACT: label must be drawn");
    assert.ok(texts.includes("03093534289"), "Phone number must be drawn");
    assert.ok(texts.includes("ADDRESS:"), "ADDRESS: label must be drawn");
    const addrText = textCalls
      .filter((c) => c.y > POSTER_CANVAS_HEIGHT - 148 && c.text !== "ADDRESS:" && c.text !== "CONTACT:" && c.text !== "03093534289")
      .map((c) => c.text)
      .join(" ");
    assert.equal(addrText, "Near NGS School, Mehrabad, Sadiqabad");
    assert.doesNotMatch(joined, /Colors/i);
    assert.doesNotMatch(joined, /paint splash/i);
    assert.doesNotMatch(joined, /Create a professional/i);

    // All drawn text stays inside canvas bounds
    for (const c of textCalls) {
      assert.ok(c.y >= 0 && c.y <= POSTER_CANVAS_HEIGHT, `y out of bounds: ${c.text} @ ${c.y}`);
      assert.ok(c.x >= 0 && c.x <= POSTER_CANVAS_WIDTH, `x out of bounds: ${c.text} @ ${c.x}`);
    }
  });

  it("extracts phone numbers from natural text even without a CONTACT label", () => {
    const plan = extractPosterTextPlan(
      "Create a poster. Brand: Bright Academy. Headline: Web Development. Call us at 03001234567. Address: Model Town, Lahore.",
    );
    assert.ok(plan);
    assert.equal(plan.fields.brand, "Bright Academy");
    assert.equal(plan.fields.headline, "Web Development");
    assert.equal(plan.fields.contact, "03001234567");
    assert.equal(plan.fields.address, "Model Town, Lahore");
  });

  it("regression: extracts and renders exact fast-food poster lines on both canvas and deterministic SVG", () => {
    const fastFoodPrompt = [
      "Create a fast food poster image with exactly this text:",
      "BURGER PIZZA FRIES",
      "SPECIAL COMBO DEAL",
      "ORDER NOW",
    ].join("\n");

    const plan = extractPosterTextPlan(fastFoodPrompt);
    assert.ok(plan, "Exact fast-food prompt must produce a PosterTextPlan");
    assert.equal(plan.fields.isFastFood, true);
    assert.equal(plan.fields.headline, "BURGER PIZZA FRIES");
    assert.equal(plan.fields.ribbon, "SPECIAL COMBO DEAL");
    assert.equal(plan.fields.cta, "ORDER NOW");
    assert.deepEqual(plan.lines, [
      "BURGER PIZZA FRIES",
      "SPECIAL COMBO DEAL",
      "ORDER NOW",
    ]);

    // Intro instruction line and user text must NOT leak into Gemini background prompt
    assert.match(plan.backgroundPrompt, new RegExp(POSTER_BACKGROUND_MARKER));
    assert.doesNotMatch(plan.backgroundPrompt, /BURGER PIZZA FRIES/);
    assert.doesNotMatch(plan.backgroundPrompt, /SPECIAL COMBO DEAL/);
    assert.doesNotMatch(plan.backgroundPrompt, /ORDER NOW/);

    // Verify 1080x1350 Canvas render draws all 3 lines cleanly with no duplicates or instruction line
    const { ctx, textCalls } = createMockCanvasContext();
    renderProfessionalPosterToContext(ctx, plan, null);
    const drawn = textCalls.map((c) => c.text).join(" ");
    assert.match(drawn, /BURGER/);
    assert.match(drawn, /PIZZA/);
    assert.match(drawn, /FRIES/);
    assert.equal(textCalls.filter((c) => c.text === "SPECIAL COMBO DEAL").length, 1);
    assert.equal(textCalls.filter((c) => c.text === "ORDER NOW").length, 1);
    assert.doesNotMatch(drawn, /Create a fast food poster/i);
    assert.doesNotMatch(drawn, /exactly this text/i);

    // Verify deterministic SVG fallback renders valid escaped SVG containing all exact text
    const svg = renderDeterministicPosterSvg(plan);
    assert.match(svg, /<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /BURGER/);
    assert.match(svg, /PIZZA/);
    assert.match(svg, /FRIES/);
    assert.match(svg, /SPECIAL COMBO DEAL/);
    assert.match(svg, /ORDER NOW/);
    assert.doesNotMatch(svg, /Create a fast food poster/i);
    assert.doesNotMatch(svg, /exactly this text/i);

    const dataUrl = buildDeterministicPosterDataUrl(plan);
    assert.ok(dataUrl.startsWith("data:image/svg+xml;base64,"));
    const decoded = Buffer.from(dataUrl.split(",")[1], "base64").toString("utf8");
    assert.match(decoded, /SPECIAL COMBO DEAL/);
    assert.match(decoded, /ORDER NOW/);
  });

  it("escapes XML special characters safely in deterministic SVG posters", () => {
    const plan = extractPosterTextPlan([
      "Create a fast food poster image with exactly this text:",
      "HOT & SPICY <COMBO>",
      "BEST \"DEAL\" EVER",
      "ORDER NOW",
    ].join("\n"));
    assert.ok(plan);
    const svg = renderDeterministicPosterSvg(plan);
    assert.match(svg, /HOT &amp; SPICY/);
    assert.match(svg, /&lt;COMBO&gt;/);
    assert.doesNotMatch(svg, /<COMBO>/);
  });

  it("does not take over short text, scenic photo posters, or non-poster images", () => {
    assert.equal(extractPosterTextPlan('poster with "SALE"'), null);
    assert.equal(extractPosterTextPlan("a photo of a fairground at sunset"), null);
    assert.equal(extractPosterTextPlan("16:9 poster: pahad park neeli nehar"), null);
    assert.equal(extractPosterTextPlan("create a poster for a coffee shop"), null);
  });

  it("renders Pizza Press layout with 5 items and strictly ordered Contact, Location, WhatsApp footer without inventing numbers", () => {
    const barePrompt =
      "Create a poster for Pizza Press with big Pizza Press title at top, pizza, cheese fries, burger, shawarma and cold drink in center, and Contact, Location, WhatsApp icons at bottom";
    const barePlan = extractPosterTextPlan(barePrompt);
    assert.ok(barePlan, "Pizza Press prompt must produce a PosterTextPlan");
    assert.equal(barePlan.fields.isPizzaPress, true);
    assert.equal(barePlan.fields.brand, "Pizza Press");
    assert.equal(barePlan.fields.contact, undefined);
    assert.equal(barePlan.fields.address, undefined);
    assert.equal(barePlan.fields.whatsapp, undefined);

    const { ctx: bareCtx, textCalls: bareCalls } = createMockCanvasContext();
    renderProfessionalPosterToContext(bareCtx, barePlan, null);
    const bareDrawn = bareCalls.map((c) => c.text);
    assert.ok(bareDrawn.includes("Pizza Press"));
    assert.ok(bareDrawn.includes("PIZZA"));
    assert.ok(bareDrawn.includes("CHEESE FRIES"));
    assert.ok(bareDrawn.includes("BURGER"));
    assert.ok(bareDrawn.includes("SHAWARMA"));
    assert.ok(bareDrawn.includes("COLD DRINK"));
    const cCall = bareCalls.find((c) => c.text === "CONTACT");
    const lCall = bareCalls.find((c) => c.text === "LOCATION");
    const wCall = bareCalls.find((c) => c.text === "WHATSAPP");
    assert.ok(cCall && lCall && wCall, "All 3 footer labels must render on canvas");
    assert.ok(cCall.x < lCall.x && lCall.x < wCall.x, "Footer order must be Contact -> Location -> WhatsApp");

    const bareSvg = renderDeterministicPosterSvg(barePlan);
    assert.doesNotMatch(bareSvg, /\b03\d{2}/, "Must never invent fake phone digits when omitted");
    assert.ok(bareSvg.indexOf(">CONTACT<") < bareSvg.indexOf(">LOCATION<"));
    assert.ok(bareSvg.indexOf(">LOCATION<") < bareSvg.indexOf(">WHATSAPP<"));

    // With explicit Contact, Location, WhatsApp values provided by user
    const richPrompt = [
      "Create a fast food restaurant poster for Pizza Press:",
      "Brand: Pizza Press",
      "Ribbon: MEGA 5-IN-1 COMBO",
      "Contact: 0300-1112233",
      "Location: Main Market Gulberg Lahore",
      "WhatsApp: 0321-9998877",
    ].join("\n");
    const richPlan = extractPosterTextPlan(richPrompt);
    assert.ok(richPlan);
    assert.equal(richPlan.fields.isPizzaPress, true);
    assert.equal(richPlan.fields.contact, "0300-1112233");
    assert.equal(richPlan.fields.address, "Main Market Gulberg Lahore");
    assert.equal(richPlan.fields.whatsapp, "0321-9998877");
    const richSvg = renderDeterministicPosterSvg(richPlan);
    assert.match(richSvg, />0300-1112233</);
    assert.match(richSvg, />Main Market Gulberg Lahore</);
    assert.match(richSvg, />0321-9998877</);
  });

  it("extracts quoted brand text on logo requests for 3D emblem + overlaid brand typography", () => {
    const logoPlan = extractPosterTextPlan('Create a 3D logo for "Meri Cycle" with a red bicycle');
    assert.ok(logoPlan);
    assert.equal(logoPlan.fields.isLogoWithBrandText, true);
    assert.deepEqual(logoPlan.lines, ["Meri Cycle"]);
    assert.equal(logoPlan.fields.textPosition, "bottom");
  });
});
