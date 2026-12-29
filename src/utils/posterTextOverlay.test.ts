import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractPosterTextPlan,
  POSTER_BACKGROUND_MARKER,
} from "./posterTextOverlay.ts";

describe("extractPosterTextPlan", () => {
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
      "Learn from Basic to Advanced",
      "Work on Real Projects",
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

  it("does not take over short text or non-poster images", () => {
    assert.equal(extractPosterTextPlan('poster with "SALE"'), null);
    assert.equal(extractPosterTextPlan("a photo of a fairground at sunset"), null);
  });
});
