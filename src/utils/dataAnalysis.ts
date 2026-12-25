import type { DataChartSpec } from "../types";

export interface ParsedTable {
  headers: string[];
  rows: string[][];
}

/** RFC 4180 CSV parser (handles quoted fields, escaped quotes, CRLF/LF). */
export function parseCsvText(csvText: string): ParsedTable {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);

  if (rows.length === 0) return { headers: [], rows: [] };
  return { headers: rows[0], rows: rows.slice(1) };
}

export interface ColumnStats {
  name: string;
  count: number;
  numericCount: number;
  min?: number;
  max?: number;
  sum?: number;
  mean?: number;
  median?: number;
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return Math.abs(n) >= 1000
    ? n.toLocaleString(undefined, { maximumFractionDigits: 2 })
    : Number.isInteger(n)
    ? String(n)
    : n.toFixed(2);
}

export function analyzeTable(table: ParsedTable): {
  rowCount: number;
  columns: ColumnStats[];
  summaryMarkdown: string;
  chart: DataChartSpec | null;
} {
  const columns: ColumnStats[] = table.headers.map((header, colIdx) => {
    const values = table.rows.map((r) => (r[colIdx] ?? "").trim()).filter((v) => v !== "");
    const nums = values
      .map((v) => Number(v.replace(/[$,%\s,]/g, "")))
      .filter((n) => Number.isFinite(n));
    if (nums.length >= Math.max(1, Math.floor(values.length * 0.6))) {
      const sorted = [...nums].sort((a, b) => a - b);
      const sum = nums.reduce((a, b) => a + b, 0);
      const mid = Math.floor(sorted.length / 2);
      const median =
        sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      return {
        name: header || `Column ${colIdx + 1}`,
        count: values.length,
        numericCount: nums.length,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        sum,
        mean: sum / nums.length,
        median,
      };
    }
    return {
      name: header || `Column ${colIdx + 1}`,
      count: values.length,
      numericCount: 0,
    };
  });

  const numericCols = columns.filter((c) => c.numericCount > 0);
  const labelColIdx = columns.findIndex((c) => c.numericCount === 0);
  const valueColIdx = numericCols.length > 0 ? columns.indexOf(numericCols[0]) : -1;

  let chart: DataChartSpec | null = null;
  if (valueColIdx >= 0 && table.rows.length > 0) {
    const points = table.rows
      .slice(0, 16)
      .map((r, idx) => {
        const label =
          labelColIdx >= 0 && r[labelColIdx]
            ? String(r[labelColIdx]).slice(0, 20)
            : `Row ${idx + 1}`;
        const value = Number(String(r[valueColIdx] ?? "").replace(/[$,%\s,]/g, ""));
        return Number.isFinite(value) ? { label, value } : null;
      })
      .filter((p): p is { label: string; value: number } => p !== null);

    if (points.length > 0) {
      const vc = columns[valueColIdx];
      chart = {
        title: `${vc.name} by ${labelColIdx >= 0 ? columns[labelColIdx].name : "Row"}`,
        type: points.length > 8 ? "line" : "bar",
        xLabel: labelColIdx >= 0 ? columns[labelColIdx].name : "Row",
        yLabel: vc.name,
        points,
        stats: [
          { label: "Rows", value: String(table.rows.length) },
          { label: "Sum", value: fmtNum(vc.sum ?? 0) },
          { label: "Avg", value: fmtNum(vc.mean ?? 0) },
          { label: "Max", value: fmtNum(vc.max ?? 0) },
        ],
        csvExport: toCsvString(table),
      };
    }
  }

  const lines: string[] = [
    `**Dataset summary:** ${table.rows.length} rows × ${table.headers.length} columns`,
    "",
  ];
  if (numericCols.length > 0) {
    lines.push("| Column | Count | Min | Max | Mean | Median | Sum |");
    lines.push("| --- | --- | --- | --- | --- | --- | --- |");
    for (const c of numericCols) {
      lines.push(
        `| ${c.name} | ${c.numericCount} | ${fmtNum(c.min ?? 0)} | ${fmtNum(c.max ?? 0)} | ${fmtNum(c.mean ?? 0)} | ${fmtNum(c.median ?? 0)} | ${fmtNum(c.sum ?? 0)} |`
      );
    }
  } else {
    lines.push("No numeric columns detected for summary statistics.");
  }

  return {
    rowCount: table.rows.length,
    columns,
    summaryMarkdown: lines.join("\n"),
    chart,
  };
}

export function toCsvString(table: ParsedTable): string {
  const esc = (v: string) =>
    /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  return [table.headers, ...table.rows]
    .map((r) => r.map((cell) => esc(String(cell ?? ""))).join(","))
    .join("\n");
}

export function downloadCsvFile(csvContent: string, filename = "omni-report.csv"): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Safe recursive-descent arithmetic evaluator (NO eval / Function).
 * Supports +, -, *, /, %, ^, and parentheses.
 */
export function evaluateSafeMath(expr: string): number | null {
  const clean = expr.replace(/\s+/g, "").replace(/×/g, "*").replace(/÷/g, "/");
  if (!clean || !/^[0-9+\-*/%^().]+$/.test(clean)) return null;
  let pos = 0;

  const peek = () => clean[pos];
  const consume = () => clean[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = consume();
      const right = parsePower();
      if ((op === "/" || op === "%") && right === 0) return NaN;
      left = op === "*" ? left * right : op === "/" ? left / right : left % right;
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek() === "^") {
      consume();
      base = Math.pow(base, parsePower());
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === "+") {
      consume();
      return parseUnary();
    }
    if (peek() === "-") {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (peek() === "(") {
      consume();
      const val = parseExpression();
      if (consume() !== ")") return NaN;
      return val;
    }
    const start = pos;
    while (/[0-9.]/.test(peek() || "")) consume();
    const numStr = clean.slice(start, pos);
    if (!numStr) return NaN;
    return Number(numStr);
  }

  const result = parseExpression();
  if (pos !== clean.length || !Number.isFinite(result)) return null;
  return result;
}
