import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const EXTS = [".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".json"];

function stripCommentsPreservingStrings(code: string): string {
  let out = "";
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < n && code[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(code[i] === "*" && code[i + 1] === "/")) {
        if (code[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      out += ch;
      i++;
      while (i < n) {
        if (code[i] === "\\" && i + 1 < n) {
          out += code[i] + code[i + 1];
          i += 2;
          continue;
        }
        out += code[i];
        if (code[i] === q) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "`") {
      out += "`";
      i++;
      while (i < n) {
        if (code[i] === "\\" && i + 1 < n) {
          out += "  ";
          i += 2;
          continue;
        }
        if (code[i] === "`") {
          out += "`";
          i++;
          break;
        }
        out += code[i] === "\n" ? "\n" : " ";
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

interface FoundSpecifier {
  kind: "import" | "export" | "side-effect" | "dynamic-import";
  isTypeOnly: boolean;
  spec: string;
  line: number;
}

function getRelativeSpecifiers(filePath: string): FoundSpecifier[] {
  const raw = fs.readFileSync(filePath, "utf8");
  const code = stripCommentsPreservingStrings(raw);
  const found: FoundSpecifier[] = [];
  const lineOf = (idx: number) => code.slice(0, idx).split("\n").length;

  const reFrom =
    /\b(import|export)\s+(type\s+)?(?:[^;{}]*?|\{[^}]*\}|\*\s*(?:as\s+\w+)?)\s*from\s*["'](\.[^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = reFrom.exec(code)) !== null) {
    found.push({
      kind: m[1] as "import" | "export",
      isTypeOnly: Boolean(m[2]),
      spec: m[3],
      line: lineOf(m.index),
    });
  }

  const reSide = /\bimport\s+["'](\.[^"']+)["']/g;
  while ((m = reSide.exec(code)) !== null) {
    found.push({
      kind: "side-effect",
      isTypeOnly: false,
      spec: m[1],
      line: lineOf(m.index),
    });
  }

  const reDyn = /\bimport\s*\(\s*["'](\.[^"']+)["']\s*\)/g;
  while ((m = reDyn.exec(code)) !== null) {
    found.push({
      kind: "dynamic-import",
      isTypeOnly: false,
      spec: m[1],
      line: lineOf(m.index),
    });
  }

  return found;
}

function resolveRelative(
  fromFile: string,
  spec: string
): { file: string; hasExt: boolean; suggestedExt?: string } | null {
  const base = path.resolve(path.dirname(fromFile), spec);
  if (fs.existsSync(base) && fs.statSync(base).isFile()) {
    return { file: base, hasExt: true };
  }
  for (const ext of EXTS) {
    if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) {
      return { file: base + ext, hasExt: false, suggestedExt: ext };
    }
  }
  for (const ext of EXTS) {
    const idx = path.join(base, `index${ext}`);
    if (fs.existsSync(idx) && fs.statSync(idx).isFile()) {
      return { file: idx, hasExt: false, suggestedExt: `/index${ext}` };
    }
  }
  return null;
}

function collectGraph(entryFiles: string[], root: string) {
  const visited = new Set<string>();
  const missingExt: string[] = [];
  const unresolved: string[] = [];

  const walk = (file: string) => {
    const norm = path.resolve(file);
    if (visited.has(norm)) return;
    visited.add(norm);
    for (const imp of getRelativeSpecifiers(norm)) {
      const rel = path.relative(root, norm);
      const res = resolveRelative(norm, imp.spec);
      if (!res) {
        unresolved.push(`${rel}:${imp.line} (${imp.kind}) "${imp.spec}"`);
        continue;
      }
      if (!res.hasExt) {
        missingExt.push(
          `${rel}:${imp.line} (${imp.isTypeOnly ? "type " : ""}${imp.kind}) "${imp.spec}" -> "${imp.spec}${res.suggestedExt}"`
        );
      }
      if (!imp.isTypeOnly) {
        walk(res.file);
      }
    }
  };

  for (const entry of entryFiles) walk(entry);
  return { visited: Array.from(visited), missingExt, unresolved };
}

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listTsFiles(full));
    else if (ent.name.endsWith(".ts") || ent.name.endsWith(".mts")) out.push(full);
  }
  return out;
}

describe("Node ESM explicit extension safety (Cloud Run & Cloudflare Pages)", () => {
  const root = process.cwd();

  it("ensures every relative import reachable from server.ts has an explicit file extension", () => {
    const { visited, missingExt, unresolved } = collectGraph(
      [path.join(root, "server.ts")],
      root
    );
    assert.ok(visited.length >= 15, `Expected full server graph scan, saw ${visited.length} files`);
    assert.deepEqual(
      unresolved,
      [],
      `Unresolved relative imports in server.ts graph:\n${unresolved.join("\n")}`
    );
    assert.deepEqual(
      missingExt,
      [],
      `Extensionless relative imports break "node --experimental-strip-types server.ts":\n${missingExt.join("\n")}`
    );
  });

  it("ensures every relative import reachable from functions/ has an explicit extension and zero Node-only imports", () => {
    const entryFiles = listTsFiles(path.join(root, "functions"));
    const { visited, missingExt, unresolved } = collectGraph(entryFiles, root);
    assert.ok(visited.length >= 20, `Expected full functions graph scan, saw ${visited.length} files`);
    assert.deepEqual(
      unresolved,
      [],
      `Unresolved relative imports in functions/ graph:\n${unresolved.join("\n")}`
    );
    assert.deepEqual(
      missingExt,
      [],
      `Extensionless relative imports in functions/ graph:\n${missingExt.join("\n")}`
    );

    const nodeOnlyRe =
      /\bfrom\s+["'](?:node:|fs|path|crypto|http|https|os|net|tls|stream|buffer|child_process|zlib|url)["']/;
    const nodeHits: string[] = [];
    for (const file of entryFiles) {
      const code = stripCommentsPreservingStrings(fs.readFileSync(file, "utf8"));
      if (nodeOnlyRe.test(code)) {
        nodeHits.push(path.relative(root, file));
      }
    }
    assert.deepEqual(
      nodeHits,
      [],
      `Node-only imports are incompatible with Cloudflare Pages Functions:\n${nodeHits.join("\n")}`
    );
  });
});
