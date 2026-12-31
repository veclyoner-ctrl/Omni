import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildCombinedLibraryEntries,
  deduplicateChats,
  hasUnsyncedItems,
  mergeChats,
  mergeLibraryItems,
  renameLibraryItem,
  upsertLibraryItem,
} from "./libraryStore.ts";
import { onRequestPost } from "../../functions/api/chat.ts";
import type { ChatThread, LibraryItem } from "../types.ts";

function makeChat(id: string, title: string, updatedAt: number, msgCount = 1): ChatThread {
  return {
    id,
    title,
    createdAt: updatedAt - 1000,
    updatedAt,
    messages: Array.from({ length: msgCount }, (_, i) => ({
      id: `${id}-m${i}`,
      chatId: id,
      role: i % 2 === 0 ? "user" : "assistant",
      content: `Message ${i} in ${title}`,
      timestamp: updatedAt - (msgCount - i),
    })),
  };
}

describe("Library store & Recents deduplication", () => { it("clears stale creating status on load but keeps live status", () => { const chat = makeChat("c9", "Poster", Date.now(), 1); chat.messages[0] = { ...chat.messages[0], role: "assistant", content: "", statusText: "Creating your image..." }; assert.equal(deduplicateChats([chat])[0].messages[0].statusText, "Creating your image..."); const loaded = deduplicateChats([chat], true)[0].messages[0]; assert.equal(loaded.statusText, undefined); assert.match(loaded.content, /ruk gaya/); });
  it("deduplicates chats by id, keeps newest/richest copy, and sorts newest first", () => {
    const older = makeChat("c1", "Old title", 1000, 1);
    const newer = makeChat("c1", "Updated title", 2000, 2);
    const duplicateSameTsShorter = makeChat("c1", "Updated title", 2000, 1);
    const other = makeChat("c2", "Other chat", 3000, 1);
    const oldest = makeChat("c3", "Oldest chat", 500, 1);

    const result = deduplicateChats([older, oldest, duplicateSameTsShorter, other, newer]);
    assert.deepEqual(
      result.map((c) => c.id),
      ["c2", "c1", "c3"]
    );
    assert.equal(result[1].title, "Updated title");
    assert.equal(result[1].messages.length, 2);
  });

  it("merges local and remote chats without duplicates and detects unsynced local items", () => {
    const local = [makeChat("local-1", "Guest chat", 5000, 2), makeChat("shared", "Shared", 2500, 2)];
    const remote = [makeChat("remote-1", "Cloud chat", 4000, 2), makeChat("shared", "Shared", 2000, 1)];

    const merged = mergeChats(local, remote);
    assert.deepEqual(
      merged.map((c) => c.id),
      ["local-1", "remote-1", "shared"]
    );
    assert.equal(merged[2].messages.length, 2);
    assert.equal(hasUnsyncedItems(merged, remote), true);
    assert.equal(hasUnsyncedItems(remote, remote), false);
  });

  it("merges local and remote library items without duplicates including exact duplicate images", () => {
    const fakeImg = `data:image/png;base64,${"A".repeat(120)}XYZ`;
    const localItems: LibraryItem[] = [
      { id: "img-a", type: "image", title: "Sunset", dataUrl: fakeImg, createdAt: 2000 },
      { id: "site-1", type: "website", title: "Cafe", content: "<html>1</html>", createdAt: 3000 },
    ];
    const remoteItems: LibraryItem[] = [
      { id: "img-b", type: "image", title: "Sunset copy", dataUrl: fakeImg, createdAt: 1500 },
      { id: "site-1", type: "website", title: "Cafe", content: "<html>2</html>", createdAt: 2500, updatedAt: 2500 },
    ];

    const merged = mergeLibraryItems(localItems, remoteItems);
    assert.equal(merged.filter((it) => it.type === "image").length, 1);
    assert.equal(merged.filter((it) => it.type === "website").length, 1);
    assert.equal(merged[0].id, "site-1");
    assert.equal(merged[0].content, "<html>1</html>");

    const upserted = upsertLibraryItem(merged, {
      id: "site-1",
      type: "website",
      title: "Cafe Updated",
      content: "<html>3</html>",
      createdAt: 3000,
      updatedAt: 4000,
    });
    assert.equal(upserted.length, 2);
    assert.equal(upserted[0].title, "Cafe Updated");
  });

  it("builds combined Library entries containing chats, images, and websites", () => {
    const chats = [makeChat("c1", "Biology Notes", 4000, 2), makeChat("c1", "Biology Notes", 4000, 2)];
    const items: LibraryItem[] = [
      { id: "img-1", type: "image", title: "Poster", dataUrl: "data:image/png;base64,BBBB", createdAt: 5000 },
      { id: "site-1", type: "website", title: "Portfolio", content: "<html></html>", createdAt: 3000 },
    ];
    const combined = buildCombinedLibraryEntries(items, chats);
    assert.deepEqual(
      combined.map((it) => it.type),
      ["image", "chat", "website"]
    );
    assert.equal(combined[1].chatId, "c1");
    assert.equal(combined[1].messageCount, 2);
  });

  it("renames media and website library entries without losing saved data", () => {
    const item: LibraryItem = {
      id: "img-1",
      type: "image",
      title: "Before",
      dataUrl: "data:image/png;base64,AA==",
      createdAt: 100,
      updatedAt: 100,
    };
    const renamed = renameLibraryItem([item], item.id, "  After  ", 200);
    assert.equal(renamed[0].title, "After");
    assert.equal(renamed[0].updatedAt, 200);
    assert.equal(renamed[0].dataUrl, item.dataUrl);
    assert.equal(renameLibraryItem([item], item.id, "  ", 300)[0].title, "Before");
  });
});

describe("Audit UI and model routing invariants", () => {
  it("routes omni-0.1, omni-0.5, and omni-1.2 to three distinct Gemini models and reports model metadata", async () => {
    const calledModels: string[] = [];
    const results: Array<Record<string, unknown>> = [];

    for (const omniModel of ["omni-0.1", "omni-0.5", "omni-1.2"]) {
      let seenModel = "";
      const resp = await onRequestPost(
        {
          request: new Request("https://omni.test/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              prompt: "What is 2 + 2?",
              model: omniModel,
              languagePreference: "en",
            }),
          }),
          env: { GEMINI_API_KEY: "test-key" },
        },
        {
          sleepFn: async () => {},
          attemptTimeoutMs: 3000,
          fetchFn: async (input) => {
            const url = String(input);
            const match = url.match(/models\/([^:?]+)/);
            if (!seenModel && match?.[1]) seenModel = match[1];
            return new Response(
              `data: ${JSON.stringify({
                candidates: [
                  {
                    content: { parts: [{ text: "4." }] },
                    finishReason: "STOP",
                  },
                ],
              })}\n\n`,
              { status: 200, headers: { "Content-Type": "text/event-stream" } }
            );
          },
        }
      );
      const raw = await resp.text();
      const events = raw.split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
      const done = events.find((e) => e.type === "done") ?? {};
      calledModels.push(seenModel);
      results.push(done);
    }

    assert.equal(new Set(calledModels).size, 3, `Expected 3 distinct models, got ${calledModels.join(", ")}`);
    assert.deepEqual(
      results.map((r) => r.model),
      ["omni-0.1", "omni-0.5", "omni-1.2"]
    );
    assert.deepEqual(
      results.map((r) => r.backendModel),
      calledModels
    );
  });

  it("shows selected model name (not Think), guards guest plugin chips, deduplicates Sidebar, and opens Library to guests", () => {
    const composer = fs.readFileSync(path.resolve("src/components/ComposerBar.tsx"), "utf8");
    const library = fs.readFileSync(path.resolve("src/components/LibraryView.tsx"), "utf8");
    const sidebar = fs.readFileSync(path.resolve("src/components/Sidebar.tsx"), "utf8");
    const msgList = fs.readFileSync(path.resolve("src/components/MessageList.tsx"), "utf8");
    const appSrc = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");

    assert.doesNotMatch(appSrc, /gated:\s*AppView\[\]\s*=\s*\[[^\]]*"library"/);
    assert.doesNotMatch(appSrc, /access your Library/i);
    assert.doesNotMatch(composer, />\s*Think\s*<\/button>/);
    assert.match(composer, /resolveOmniModel/);
    assert.match(composer, /isLoggedIn\s*&&\s*connectedPlugins\.length\s*>\s*0/);

    assert.doesNotMatch(library, /if\s*\(!user\)\s*\{\s*return/);
    assert.match(library, /Sign in to sync across devices/i);
    assert.match(library, /Chats/);
    assert.match(library, /Images/);
    assert.match(library, /Websites/);

    assert.match(sidebar, /deduplicateChats/);
    assert.match(msgList, /OMNI_MODELS\.find/);
  });
});
