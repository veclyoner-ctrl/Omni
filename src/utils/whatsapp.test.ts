import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildWaLink, cleanWaPhone, isValidWaPhone } from "./whatsapp";

describe("whatsapp", () => {
  it("normalizes PK and international numbers", () => {
    assert.equal(cleanWaPhone("0300 1234567"), "923001234567");
    assert.equal(cleanWaPhone("+92 300-1234567"), "923001234567");
    assert.equal(cleanWaPhone("0092 300 1234567"), "923001234567");
    assert.equal(cleanWaPhone("+1 (555) 123-4567"), "15551234567");
    assert.equal(cleanWaPhone(""), "");
  });
  it("rejects empty and too-short numbers", () => {
    assert.equal(isValidWaPhone(""), false);
    assert.equal(isValidWaPhone("12345"), false);
    assert.equal(isValidWaPhone("0300 1234567"), true);
  });
  it("builds encoded wa.me links", () => {
    assert.equal(buildWaLink("0300 1234567", "Assalam o alaikum!"), "https://wa.me/923001234567?text=Assalam%20o%20alaikum!");
    assert.equal(buildWaLink("+92 300 1234567", ""), "https://wa.me/923001234567");
  });
});
