import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GOOGLE_CONNECTOR_SCOPES } from "./googleConnectors.ts";
import { htmlToText } from "../../functions/api/plugins/browser.ts";

test("google connectors use least-privilege conventional scopes", () => {
  assert.match(GOOGLE_CONNECTOR_SCOPES.email, /gmail\.readonly/);
  assert.match(GOOGLE_CONNECTOR_SCOPES.email, /gmail\.send/);
  assert.equal(GOOGLE_CONNECTOR_SCOPES.calendar, "https://www.googleapis.com/auth/calendar.events");
  assert.equal(GOOGLE_CONNECTOR_SCOPES.cloud_storage, "https://www.googleapis.com/auth/drive.readonly");
});

test("google tokens are memory-only and server verifies subject", () => {
  const client = readFileSync("src/utils/googleConnectors.ts", "utf8");
  assert.ok(!client.includes("localStorage.setItem"));
  const server = readFileSync("functions/api/plugins/google.ts", "utf8");
  assert.ok(server.includes("me.data.sub !== user.sub"));
  assert.ok(server.includes("tokeninfo"));
});

test("browser fetch strips scripts and extracts text", () => {
  const out = htmlToText("<title>Hi</title><script>alert(1)</script><p>Hello <b>Omni</b></p>");
  assert.equal(out.title, "Hi");
  assert.match(out.text, /Hello Omni/);
  assert.ok(!out.text.includes("alert"));
});

test("settings connectors are real, not Coming soon", () => {
  const settings = readFileSync("src/components/SettingsView.tsx", "utf8");
  assert.ok(settings.includes("ConnectorPanel"));
  assert.ok(!settings.includes("Coming soon"));
});
