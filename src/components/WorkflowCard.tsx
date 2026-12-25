import React, { useState } from "react";
import { CheckCircle2, Circle, BookmarkPlus, Check, ShieldAlert } from "lucide-react";
import type { WorkflowTemplate } from "../types";

interface WorkflowCardProps {
  workflow: WorkflowTemplate;
  onSaveWorkflow?: (wf: WorkflowTemplate) => void;
  onToggleStep?: (workflowId: string, stepId: string) => void;
}

export function WorkflowCard({ workflow, onSaveWorkflow, onToggleStep }: WorkflowCardProps) {
  const [saved, setSaved] = useState(false);
  const completedCount = workflow.steps.filter((s) => s.done).length;

  return (
    <div className="mt-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {workflow.name}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
            {completedCount} of {workflow.steps.length} steps complete
            {workflow.scheduleHint ? ` · Suggested: ${workflow.scheduleHint}` : ""}
          </div>
        </div>
        {onSaveWorkflow && (
          <button
            type="button"
            onClick={() => {
              onSaveWorkflow(workflow);
              setSaved(true);
            }}
            disabled={saved}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-70"
          >
            {saved ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Save template</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="w-full h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
        <div
          className="h-full omni-theme-accent transition-all duration-200"
          style={{
            width: `${workflow.steps.length ? Math.round((completedCount / workflow.steps.length) * 100) : 0}%`,
          }}
        />
      </div>

      <ul className="space-y-2">
        {workflow.steps.map((step) => (
          <li key={step.id}>
            <button
              type="button"
              onClick={() => onToggleStep?.(workflow.id, step.id)}
              className="w-full flex items-start gap-2.5 text-left py-1 px-1.5 -mx-1.5 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors cursor-pointer"
            >
              {step.done ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Circle className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
              )}
              <span className="flex-1 min-w-0">
                <span
                  className={`block text-sm ${
                    step.done
                      ? "line-through text-zinc-400"
                      : "text-zinc-800 dark:text-zinc-200"
                  }`}
                >
                  {step.title}
                </span>
                {step.requiresConfirmation && (
                  <span className="inline-flex items-center gap-1 mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
                    <ShieldAlert className="w-3 h-3" />
                    <span>Needs confirmation before external action</span>
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
