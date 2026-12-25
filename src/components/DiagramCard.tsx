import React, { useMemo } from "react";
import { ArrowRight, ArrowLeft, ArrowLeftRight, RotateCw, GitBranch } from "lucide-react";

export type DiagramKind = "flow" | "cycle" | "compare";

export interface DiagramStep {
  label: string;
  edgeType?: "forward" | "bidirectional";
}

export interface DiagramTrack {
  trackLabel?: string;
  steps: DiagramStep[];
}

export interface ParsedDiagram {
  title?: string;
  kind: DiagramKind;
  caption?: string;
  tracks: DiagramTrack[];
}

const ARROW_SPLIT_RE = /\s*(<->|↔|-->|->|=>|→)\s*/g;
const HAS_ARROW_RE = /(?:<->|↔|-->|->|=>|→)/;

export function parseDiagramBlock(raw: string, isStreaming = false): ParsedDiagram {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let title: string | undefined;
  let caption: string | undefined;
  let kind: DiagramKind = "flow";
  const tracks: DiagramTrack[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const titleMatch = line.match(/^Title\s*:\s*(.+)$/i);
    if (titleMatch) {
      title = titleMatch[1].trim();
      continue;
    }

    const typeMatch = line.match(/^Type\s*:\s*(flow|cycle|compare|comparison)\b/i);
    if (typeMatch) {
      const t = typeMatch[1].toLowerCase();
      kind = t === "cycle" ? "cycle" : t.startsWith("compare") ? "compare" : "flow";
      continue;
    }

    const captionMatch = line.match(/^Caption\s*:\s*(.+)$/i);
    if (captionMatch) {
      caption = captionMatch[1].trim();
      continue;
    }

    // While streaming, skip an incomplete trailing line without a complete arrow yet
    const isLastLine = i === lines.length - 1;
    if (!HAS_ARROW_RE.test(line)) {
      if (isStreaming && isLastLine) continue;
      // Standalone labeled line inside a comparison or single-node block
      if (line.includes(":")) {
        const colonIdx = line.indexOf(":");
        const left = line.slice(0, colonIdx).trim();
        const right = line.slice(colonIdx + 1).trim();
        if (left && right) {
          tracks.push({ trackLabel: left, steps: [{ label: right }] });
          continue;
        }
      }
      continue;
    }

    let trackLabel: string | undefined;
    let body = line;

    // Optional "Track Name: Step 1 -> Step 2"
    const colonIdx = line.indexOf(":");
    if (colonIdx > 0 && colonIdx <= 44) {
      const prefix = line.slice(0, colonIdx).trim();
      const rest = line.slice(colonIdx + 1).trim();
      if (prefix && !HAS_ARROW_RE.test(prefix) && rest) {
        trackLabel = prefix;
        body = rest;
      }
    }

    // Avoid empty trailing node while user is mid-stream after an arrow
    if (isStreaming && isLastLine) {
      body = body.replace(/(?:<->|↔|-->|->|=>|→)\s*$/, "").trim();
    }

    const tokens = body.split(ARROW_SPLIT_RE).filter((t) => t.trim().length > 0);
    const steps: DiagramStep[] = [];

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t].trim();
      if (HAS_ARROW_RE.test(tok)) {
        if (steps.length > 0) {
          steps[steps.length - 1].edgeType =
            tok === "<->" || tok === "↔" ? "bidirectional" : "forward";
        }
      } else {
        steps.push({ label: tok });
      }
    }

    if (steps.length >= 2 || (steps.length === 1 && trackLabel)) {
      tracks.push({ trackLabel, steps });
    }
  }

  return { title, kind, caption, tracks };
}

interface DiagramCardProps {
  code: string;
  isStreaming?: boolean;
  hasUrdu?: boolean;
}

export function DiagramCard({ code, isStreaming = false, hasUrdu = false }: DiagramCardProps) {
  const parsed = useMemo(() => parseDiagramBlock(code, isStreaming), [code, isStreaming]);

  const totalNodes = parsed.tracks.reduce((sum, t) => sum + t.steps.length, 0);
  const stillPreparing = isStreaming && totalNodes < 2;

  const kindLabel =
    parsed.kind === "cycle"
      ? hasUrdu
        ? "چکری خاکہ"
        : "Cycle diagram"
      : parsed.kind === "compare"
      ? hasUrdu
        ? "موازنہ خاکہ"
        : "Comparison flow"
      : hasUrdu
      ? "بصری خاکہ"
      : "Visual flow";

  if (stillPreparing) {
    return (
      <div
        className="my-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 p-4"
        aria-live="polite"
      >
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <GitBranch className="w-3.5 h-3.5" />
            <span>{parsed.title || (hasUrdu ? "خاکہ تیار ہو رہا ہے..." : "Preparing diagram...")}</span>
          </span>
          <span>{kindLabel}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="h-8 w-24 rounded-xl bg-zinc-200/70 dark:bg-zinc-800 animate-pulse" />
          <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
          <div className="h-8 w-28 rounded-xl bg-zinc-200/70 dark:bg-zinc-800 animate-pulse" />
          <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
          <div className="h-8 w-24 rounded-xl bg-zinc-200/70 dark:bg-zinc-800 animate-pulse" />
        </div>
      </div>
    );
  }

  if (parsed.tracks.length === 0) {
    return (
      <div className="my-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 p-4 text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
        {code}
      </div>
    );
  }

  return (
    <figure
      className="my-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/75 dark:bg-zinc-900/65 p-4 sm:p-5"
      dir={hasUrdu ? "rtl" : "ltr"}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 mb-3.5 border-b border-zinc-200/80 dark:border-zinc-800">
        <div className="flex items-center gap-2 min-w-0">
          {parsed.kind === "cycle" ? (
            <RotateCw className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          ) : (
            <GitBranch className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          )}
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {parsed.title || kindLabel}
          </span>
        </div>
        <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
          {kindLabel}
        </span>
      </div>

      <div className="space-y-3.5">
        {parsed.tracks.map((track, tIdx) => (
          <div key={tIdx} className="space-y-2">
            {track.trackLabel && (
              <div className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                {track.trackLabel}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {track.steps.map((step, sIdx) => {
                const isLast = sIdx === track.steps.length - 1;
                const ArrowIcon =
                  step.edgeType === "bidirectional"
                    ? ArrowLeftRight
                    : hasUrdu
                    ? ArrowLeft
                    : ArrowRight;

                return (
                  <React.Fragment key={sIdx}>
                    <div className="inline-flex items-center gap-2 rounded-xl border border-zinc-200/90 dark:border-zinc-700/80 bg-white dark:bg-zinc-950/80 px-3 py-2 shadow-2xs max-w-full">
                      <span className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                        {String(sIdx + 1).padStart(2, "0")}
                      </span>
                      <span className="text-[13px] sm:text-sm font-medium text-zinc-800 dark:text-zinc-100 leading-snug break-words">
                        {step.label}
                      </span>
                    </div>
                    {!isLast && (
                      <ArrowIcon
                        className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </React.Fragment>
                );
              })}
              {parsed.kind === "cycle" && track.steps.length >= 2 && (
                <span
                  className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 font-medium px-1.5"
                  title="Repeats continuously"
                >
                  <RotateCw className="w-3.5 h-3.5 shrink-0" />
                  <span>{hasUrdu ? "دہراؤ" : "Repeats"}</span>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {parsed.caption && (
        <figcaption className="mt-3 pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800/80 text-xs text-zinc-500 dark:text-zinc-400">
          {parsed.caption}
        </figcaption>
      )}
    </figure>
  );
}
