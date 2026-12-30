import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCvPosterDataUrl,
  isCvPosterRequest,
  mergeUserCvDetails,
  parseCvProfile,
  renderCvPosterSvg,
} from "./cvPoster.ts";
import { isClientImageIntent, isImageCreateIntent, isImageEditIntent } from "./imageLimit.ts";

describe("CV poster routing", () => {
  it("routes English and Roman Urdu CV poster requests to the image flow", () => {
    for (const prompt of [
      "Create a professional CV poster from my profile details",
      "Make me a resume profile card",
      "Meri CV poster banao",
      "professional profile poster bana do",
    ]) {
      assert.equal(isCvPosterRequest(prompt), true, prompt);
      assert.equal(isImageCreateIntent(prompt), true, prompt);
      assert.equal(isClientImageIntent(prompt), true, prompt);
    }
  });

  it("does not treat ordinary CV writing, photo questions, or negated requests as poster creation", () => {
    assert.equal(isCvPosterRequest("Write a CV for a software engineer"), false);
    assert.equal(isImageCreateIntent("Write a CV for a software engineer"), false);
    assert.equal(isCvPosterRequest("What is in this profile photo?"), false);
    assert.equal(isCvPosterRequest("Do not create a CV poster"), false);
    assert.equal(isImageEditIntent("Create a CV profile poster", true), false);
  });
});

describe("CV detail extraction and deterministic rendering", () => {
  it("keeps exact extracted details and gives explicitly typed values precedence", () => {
    const profile = parseCvProfile({
      name: "Ayesha Noor",
      title: "Frontend Developer",
      email: "wrong@example.com",
      phone: "+92 300 1234567",
      skills: ["TypeScript", "React"],
      experience: [{ title: "Engineer", company: "Example Co.", dates: "2022–2024", details: ["Built web apps"] }],
      education: [{ degree: "BS Computer Science", institution: "City University", dates: "2018-2022", details: [] }],
      photoCrop: { x: 0.2, y: 0.1, width: 0.3, height: 0.6 },
    });
    assert.ok(profile);
    const merged = mergeUserCvDetails(
      profile,
      "Name: Ayesha Noor; Email: AyEsha.Noor+cv@example.com; Phone: +92 (300) 123-4567; Skills: TypeScript, React",
    );
    assert.equal(merged.name, "Ayesha Noor");
    assert.equal(merged.email, "AyEsha.Noor+cv@example.com");
    assert.equal(merged.phone, "+92 (300) 123-4567");
    assert.deepEqual(merged.skills, ["TypeScript", "React"]);
  });

  it("parses comma-separated CV details without trailing separators or duplicate labeled sections", () => {
    const prompt =
      "Make a professional CV poster image using exactly these details, no fake person photo: Name: Ahmed Khan, Title: Web Developer, Email: ahmed.khan@example.com, Phone: +92 300 1234567, Skills: React, TypeScript, Cloudflare, Experience: Frontend Developer 2022-2026, Education: BS Computer Science";
    const profile = parseCvProfile({
      name: "Ahmed Khan,",
      title: "Web Developer,",
      email: "ahmed.khan@example.com,",
      phone: "+92 300 1234567,",
      skills: [
        "React",
        "TypeScript",
        "Cloudflare",
        "Experience: Frontend Developer 2022-2026",
        "Education: BS Computer Science",
      ],
      experience: [{ title: "Frontend Developer", dates: "2022-2026", details: [] }],
      education: [{ degree: "BS Computer Science", details: [] }],
    });
    assert.ok(profile);

    const merged = mergeUserCvDetails(profile, prompt);
    assert.equal(merged.name, "Ahmed Khan");
    assert.equal(merged.title, "Web Developer");
    assert.equal(merged.email, "ahmed.khan@example.com");
    assert.equal(merged.phone, "+92 300 1234567");
    assert.deepEqual(merged.skills, ["React", "TypeScript", "Cloudflare"]);

    const svg = renderCvPosterSvg(merged);
    assert.match(svg, /Ahmed Khan/);
    assert.match(svg, /Web Developer/);
    assert.match(svg, /ahmed\.khan@example\.com/);
    assert.match(svg, /\+92 300 1234567/);
    assert.match(svg, /Frontend Developer.*2022-2026/);
    assert.match(svg, /BS Computer Science/);
    assert.match(svg, />AK</);
    assert.doesNotMatch(svg, /<image /);
    assert.doesNotMatch(svg, /Ahmed Khan,|Web Developer,|example\.com,|1234567,|Skills[\s\S]*Experience:|Skills[\s\S]*Education:/);
  });

  it("renders exact text with XML escaping, responsive line wrapping, and only a supplied photo", () => {
    const profile = parseCvProfile({
      name: "Sam <Taylor>",
      title: "Senior Software Engineer",
      email: "sam.taylor@example.com",
      phone: "0300-1234567",
      photoCrop: { x: 0.1, y: 0.1, width: 0.7, height: 0.8 },
      summary: "Builds reliable products with exact details and a long profile summary that must wrap rather than clip.",
      skills: ["TypeScript & React"],
      experience: [{ title: "Engineer", company: "North & South", dates: "2022-2024", details: ["Improved platform reliability"] }],
    });
    assert.ok(profile);
    const svg = renderCvPosterSvg(profile, "data:image/png;base64,aGVsbG8=");
    assert.match(svg, /Sam &lt;Taylor&gt;/);
    assert.match(svg, /sam\.taylor@example\.com/);
    assert.match(svg, /0300-1234567/);
    assert.match(svg, /TypeScript &amp; React/);
    assert.match(svg, /data:image\/png;base64,aGVsbG8=/);
    assert.match(svg, /viewBox="0 0 1080 \d+"/);
    assert.doesNotMatch(svg, /stock|placeholder|lorem ipsum/i);
    assert.match(buildCvPosterDataUrl(profile), /^data:image\/svg\+xml;charset=utf-8,/);
  });

  it("rejects invalid photo crops and omits absent details instead of inventing them", () => {
    const profile = parseCvProfile({
      name: "R. Khan",
      photoCrop: { x: 0.9, y: 0, width: 0.3, height: 1 },
    });
    assert.ok(profile);
    assert.equal(profile.photoCrop, undefined);
    const svg = renderCvPosterSvg(profile);
    assert.match(svg, />RK</);
    assert.doesNotMatch(svg, /@|0300|Experience|Education|Skills/);
    assert.doesNotMatch(svg, /<image /);
  });

  it("uses the neutral initials avatar when the upload has no verified portrait crop", () => {
    const profile = parseCvProfile({ name: "Ayesha Noor" });
    assert.ok(profile);
    const svg = renderCvPosterSvg(profile, "data:image/png;base64,aGVsbG8=");
    assert.match(svg, />AN</);
    assert.doesNotMatch(svg, /<image /);
  });
});
