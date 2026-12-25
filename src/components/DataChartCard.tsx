import React, { useState } from "react";
import { Download, BarChart3, TrendingUp } from "lucide-react";
import type { DataChartSpec } from "../types";
import { downloadCsvFile } from "../utils/dataAnalysis";

interface DataChartCardProps {
  chart: DataChartSpec;
}

export function DataChartCard({ chart }: DataChartCardProps) {
  const [mode, setMode] = useState<"bar" | "line">(chart.type);
  const points = chart.points.slice(0, 16);
  const maxVal = Math.max(1, ...points.map((p) => Math.abs(p.value)));
  const minVal = Math.min(0, ...points.map((p) => p.value));
  const span = Math.max(1, maxVal - minVal);

  const width = 560;
  const height = 190;
  const padL = 16;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const baselineY = padT + ((maxVal - 0) / span) * plotH;

  const linePath = points
    .map((p, idx) => {
      const x =
        points.length === 1
          ? padL + plotW / 2
          : padL + (idx / (points.length - 1)) * plotW;
      const y = padT + ((maxVal - p.value) / span) * plotH;
      return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="mt-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {chart.title}
          </div>
          {chart.stats && chart.stats.length > 0 && (
            <div className="flex flex-wrap gap-3 mt-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {chart.stats.map((s) => (
                <span key={s.label}>
                  {s.label}: <strong className="text-zinc-800 dark:text-zinc-200">{s.value}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMode("bar")}
            aria-label="Bar chart"
            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
              mode === "bar"
                ? "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                : "text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMode("line")}
            aria-label="Line chart"
            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
              mode === "line"
                ? "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                : "text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
          </button>
          {chart.csvExport && (
            <button
              type="button"
              onClick={() => downloadCsvFile(chart.csvExport!, chart.fileName || "omni-report.csv")}
              className="inline-flex items-center gap-1 ml-1 px-2.5 py-1 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>CSV</span>
            </button>
          )}
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[320px] h-auto" role="img" aria-label={chart.title}>
          <line
            x1={padL}
            x2={width - padR}
            y1={baselineY}
            y2={baselineY}
            stroke="currentColor"
            className="text-zinc-200 dark:text-zinc-700"
            strokeWidth={1}
          />

          {mode === "bar" ? (
            points.map((p, idx) => {
              const slotW = plotW / points.length;
              const barW = Math.max(10, slotW * 0.62);
              const x = padL + idx * slotW + (slotW - barW) / 2;
              const yVal = padT + ((maxVal - p.value) / span) * plotH;
              const y = Math.min(yVal, baselineY);
              const h = Math.max(2, Math.abs(baselineY - yVal));
              return (
                <g key={`${p.label}-${idx}`}>
                  <title>{`${p.label}: ${p.value}`}</title>
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx={4}
                    className="fill-blue-600 dark:fill-blue-500 opacity-90 hover:opacity-100 transition-opacity"
                  />
                  <text
                    x={x + barW / 2}
                    y={height - 12}
                    textAnchor="middle"
                    className="fill-zinc-500 dark:fill-zinc-400 text-[9px]"
                  >
                    {p.label.length > 8 ? p.label.slice(0, 7) + "…" : p.label}
                  </text>
                </g>
              );
            })
          ) : (
            <g>
              <path
                d={linePath}
                fill="none"
                className="stroke-blue-600 dark:stroke-blue-400"
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {points.map((p, idx) => {
                const x =
                  points.length === 1
                    ? padL + plotW / 2
                    : padL + (idx / (points.length - 1)) * plotW;
                const y = padT + ((maxVal - p.value) / span) * plotH;
                return (
                  <g key={`${p.label}-${idx}`}>
                    <title>{`${p.label}: ${p.value}`}</title>
                    <circle
                      cx={x}
                      cy={y}
                      r={3.5}
                      className="fill-blue-600 dark:fill-blue-400"
                    />
                    <text
                      x={x}
                      y={height - 12}
                      textAnchor="middle"
                      className="fill-zinc-500 dark:fill-zinc-400 text-[9px]"
                    >
                      {p.label.length > 8 ? p.label.slice(0, 7) + "…" : p.label}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
