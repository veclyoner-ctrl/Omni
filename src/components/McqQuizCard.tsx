import React, { useState } from "react";
import { CheckCircle2, XCircle, RotateCcw, ArrowRight } from "lucide-react";
import type { McqSet } from "../types";

interface McqQuizCardProps {
  mcq: McqSet;
}

export function McqQuizCard({ mcq }: McqQuizCardProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  const questions = mcq.questions ?? [];
  const total = questions.length;
  const current = questions[currentIdx];

  if (!total || !current) return null;

  const isAnswered = selected !== null;
  const isCorrect = selected === current.correctIndex;

  const handleSelect = (idx: number) => {
    if (isAnswered) return;
    setSelected(idx);
    if (idx === current.correctIndex) {
      setScore((s) => s + 1);
    }
  };

  const handleNext = () => {
    if (currentIdx + 1 >= total) {
      setFinished(true);
    } else {
      setCurrentIdx((i) => i + 1);
      setSelected(null);
    }
  };

  const handleRestart = () => {
    setCurrentIdx(0);
    setSelected(null);
    setScore(0);
    setFinished(false);
  };

  if (finished) {
    const pct = Math.round((score / total) * 100);
    return (
      <div className="my-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/70 p-6 animate-omni-in">
        <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-1">
          Quiz complete
        </div>
        <h4 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {mcq.title}
        </h4>
        <div className="mt-4 flex items-baseline gap-2 tabular-nums">
          <span className="text-4xl font-semibold text-blue-600 dark:text-blue-400">
            {score}/{total}
          </span>
          <span className="text-sm text-zinc-500 dark:text-zinc-400">
            ({pct}%)
          </span>
        </div>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
          {pct >= 80
            ? "Excellent work! You mastered this topic."
            : pct >= 50
            ? "Good effort! Review the missed questions and try again."
            : "Keep practicing—every attempt makes you sharper."}
        </p>
        <button
          type="button"
          onClick={handleRestart}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Try again</span>
        </button>
      </div>
    );
  }

  return (
    <div className="my-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/70 p-5 animate-omni-in">
      <div className="flex items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400 mb-3 tabular-nums">
        <span className="truncate font-medium text-zinc-700 dark:text-zinc-300">
          {mcq.title}
        </span>
        <span className="shrink-0">
          Question {currentIdx + 1} of {total} · Score {score}
        </span>
      </div>

      <p className="text-[15px] font-medium text-zinc-900 dark:text-zinc-100 leading-snug mb-4">
        {current.question}
      </p>

      <div className="space-y-2" role="radiogroup" aria-label={current.question}>
        {current.options.slice(0, 4).map((opt, idx) => {
          const isPicked = selected === idx;
          const isRight = idx === current.correctIndex;
          let rowClasses =
            "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-zinc-400 dark:hover:border-zinc-600 text-zinc-800 dark:text-zinc-200";
          if (isAnswered) {
            if (isRight) {
              rowClasses =
                "border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200";
            } else if (isPicked && !isRight) {
              rowClasses =
                "border-red-500 bg-red-50/80 dark:bg-red-950/40 text-red-900 dark:text-red-200";
            } else {
              rowClasses =
                "border-zinc-200/70 dark:border-zinc-800/70 bg-white/60 dark:bg-zinc-950/60 text-zinc-400 dark:text-zinc-500";
            }
          }

          return (
            <button
              key={idx}
              type="button"
              role="radio"
              aria-checked={isPicked}
              disabled={isAnswered}
              onClick={() => handleSelect(idx)}
              className={`w-full flex items-center gap-3 text-left px-3.5 py-2.5 rounded-xl border text-sm transition-colors ${
                isAnswered ? "cursor-default" : "cursor-pointer"
              } ${rowClasses}`}
            >
              <span
                className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                  isPicked
                    ? isRight
                      ? "border-emerald-600 bg-emerald-600"
                      : "border-red-600 bg-red-600"
                    : isAnswered && isRight
                    ? "border-emerald-600 bg-emerald-600"
                    : "border-zinc-300 dark:border-zinc-600"
                }`}
              >
                {(isPicked || (isAnswered && isRight)) && (
                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                )}
              </span>
              <span className="flex-1">{opt}</span>
              {isAnswered && isRight && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              {isAnswered && isPicked && !isRight && (
                <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {isAnswered && (
        <div className="mt-4 pt-3.5 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm">
            <span
              className={`font-semibold mr-1.5 ${
                isCorrect
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-red-600 dark:text-red-400"
              }`}
            >
              {isCorrect ? "Correct!" : "Wrong."}
            </span>
            <span className="text-zinc-600 dark:text-zinc-300">
              {current.explanation}
            </span>
          </div>
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{currentIdx + 1 >= total ? "View score" : "Next"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
