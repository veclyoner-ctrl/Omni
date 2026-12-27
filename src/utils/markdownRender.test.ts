import { describe, it } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import fs from "node:fs";
import path from "node:path";
import { CodeBlock } from "../components/CodeBlock.tsx";

function renderMarkdown(markdown: string): string {
  return renderToStaticMarkup(
    React.createElement(
      "div",
      { className: "omni-prose" },
      React.createElement(
        ReactMarkdown,
        {
          remarkPlugins: [remarkGfm],
          components: {
            code({ className, children, ...props }) {
              const match = /language-([a-zA-Z0-9_+#-]+)/.exec(className || "");
              const lang = (match?.[1] || "").toLowerCase();
              const codeStr = String(children).replace(/\n$/, "");
              if (match || codeStr.includes("\n")) {
                return React.createElement(CodeBlock, { language: lang, code: codeStr });
              }
              return React.createElement("code", props, children);
            },
            table({ children }) {
              return React.createElement(
                "div",
                { className: "omni-table-wrap" },
                React.createElement("table", null, children)
              );
            },
          },
        },
        markdown
      )
    )
  );
}

describe("Markdown rendering for beautiful assistant text answers", () => {
  it("renders headings, bold text, bullet/numbered lists, blockquote, and link with no raw markdown symbols", () => {
    const sample = [
      "# Main Title",
      "",
      "Intro with **important term** and [Omni Docs](https://example.com).",
      "",
      "## Key Steps",
      "",
      "- First point",
      "- Second point",
      "",
      "1. Step one",
      "2. Step two",
      "",
      "> Helpful note here.",
      "",
      "---",
    ].join("\n");

    const html = renderMarkdown(sample);
    assert.match(html, /<h1>Main Title<\/h1>/);
    assert.match(html, /<strong>important term<\/strong>/);
    assert.match(html, /<a href="https:\/\/example\.com">Omni Docs<\/a>/);
    assert.match(html, /<h2>Key Steps<\/h2>/);
    assert.match(html, /<ul>\s*<li>First point<\/li>\s*<li>Second point<\/li>\s*<\/ul>/);
    assert.match(html, /<ol>\s*<li>Step one<\/li>\s*<li>Step two<\/li>\s*<\/ol>/);
    assert.match(html, /<blockquote>[\s\S]*Helpful note here\.[\s\S]*<\/blockquote>/);
    assert.match(html, /<hr\/?>/);

    // No raw markdown tokens left unrendered
    assert.doesNotMatch(html, /\*\*important term\*\*/);
    assert.doesNotMatch(html, /## Key Steps/);
  });

  it("renders fenced code blocks with language label and Copy button", () => {
    const html = renderMarkdown("```typescript\nconst greet = (n: string) => `Hi ${n}`;\n```");
    assert.match(html, />typescript</);
    assert.match(html, />Copy</);
    assert.match(html, /const greet/);
    assert.doesNotMatch(html, /```/);
  });

  it("renders GFM tables inside horizontally scrollable wrapper", () => {
    const tableMd = [
      "| Model | Speed | Cost |",
      "| --- | --- | --- |",
      "| Fast | High | Low |",
      "| Pro | Medium | Medium |",
    ].join("\n");

    const html = renderMarkdown(tableMd);
    assert.match(html, /class="omni-table-wrap"/);
    assert.match(html, /<table>/);
    assert.match(html, /<th>Model<\/th>/);
    assert.match(html, /<td>Fast<\/td>/);
    assert.doesNotMatch(html, /\| --- \|/);
  });

  it("configures compact readable typography (~15px, 1.55 line-height) and short-answer styling", () => {
    const css = fs.readFileSync(path.resolve("src/index.css"), "utf8");
    assert.match(css, /\.omni-prose\s*\{[\s\S]*font-size:\s*0\.9375rem;/);
    assert.match(css, /\.omni-prose\s*\{[\s\S]*line-height:\s*1\.55;/);
    assert.match(css, /overflow-x:\s*auto/);

    const promptSrc = fs.readFileSync(path.resolve("src/utils/systemPrompt.ts"), "utf8");
    assert.match(promptSrc, /short questions get 1–2 lines/i);
    assert.match(promptSrc, /max ~80–120 words/i);
  });
});
