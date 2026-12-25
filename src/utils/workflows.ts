import type { WorkflowStep, WorkflowTemplate } from "../types";

export const WORKFLOWS_STORAGE_KEY = "omni_workflows_v1";

export function loadWorkflows(): WorkflowTemplate[] {
  try {
    const raw = localStorage.getItem(WORKFLOWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWorkflows(items: WorkflowTemplate[]): void {
  try {
    localStorage.setItem(WORKFLOWS_STORAGE_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // ignore quota errors
  }
}

function makeId(prefix = "wf"): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function isWorkflowPlanRequest(input: string): boolean {
  const n = input.trim().toLowerCase();
  if (!n) return false;
  return (
    /\b(build|create|make|plan|design|set\s*up)\s+(a\s+)?(multi[- ]step\s+)?(workflow|pipeline|sop|checklist|automation\s+plan|step[- ]by[- ]step\s+plan)\b/.test(
      n
    ) ||
    /\b(workflow\s+banao|plan\s+banao|steps\s+banao|automation\s+plan)\b/.test(n) ||
    /(ورک\s*فلو\s*بناؤ|قدم\s*بہ\s*قدم\s*پلان)/.test(input)
  );
}

const EXTERNAL_STEP_RE =
  /\b(send\s+email|email|publish|post\s+to|upload|delete|remove|drop\s+table|pay|purchase|buy|submit|deploy|trigger\s+api|webhook|call\s+api|bhejo|delete\s+karo)\b/i;

export function buildWorkflowFromPrompt(input: string): WorkflowTemplate {
  const raw = input.trim();
  const goal = raw
    .replace(/^(please\s+)?(build|create|make|plan|design|set\s*up)\s+(a\s+)?(multi[- ]step\s+)?(workflow|pipeline|sop|checklist|automation\s+plan|step[- ]by[- ]step\s+plan)\s*(for|to|about|:)?\s*/i, "")
    .replace(/\b(workflow\s+banao|plan\s+banao)\b/gi, "")
    .trim() || raw;

  const lower = raw.toLowerCase();
  const steps: WorkflowStep[] = [];

  if (/\b(email|outreach|newsletter|campaign)\b/.test(lower)) {
    steps.push(
      { id: makeId("s"), title: "Define audience, subject, and goal", done: false },
      { id: makeId("s"), title: "Draft message copy in chat and review tone", done: false },
      { id: makeId("s"), title: "Verify recipient list and attachments", done: false },
      { id: makeId("s"), title: "Confirm & send via connected email tool (requires user approval)", requiresConfirmation: true, done: false },
      { id: makeId("s"), title: "Schedule follow-up reminder in Omni", done: false }
    );
  } else if (/\b(report|csv|excel|spreadsheet|sales|data|analytics)\b/.test(lower)) {
    steps.push(
      { id: makeId("s"), title: "Upload or paste CSV / XLSX dataset", done: false },
      { id: makeId("s"), title: "Parse columns and inspect missing/outlier values", done: false },
      { id: makeId("s"), title: "Compute summary stats and generate chart", done: false },
      { id: makeId("s"), title: "Draft key insights and export clean CSV report", done: false },
      { id: makeId("s"), title: "Confirm before sharing externally", requiresConfirmation: true, done: false }
    );
  } else if (/\b(study|exam|learning|course|routine|daily)\b/.test(lower)) {
    steps.push(
      { id: makeId("s"), title: "List topics and target deadline", done: false },
      { id: makeId("s"), title: "Break topics into daily 45-minute blocks", done: false },
      { id: makeId("s"), title: "Add daily study reminder in Settings → Reminders", done: false },
      { id: makeId("s"), title: "Generate practice quiz questions for weak areas", done: false },
      { id: makeId("s"), title: "Review progress weekly and adjust schedule", done: false }
    );
  } else if (/\b(deploy|release|launch|website|app|code)\b/.test(lower)) {
    steps.push(
      { id: makeId("s"), title: "Confirm requirements and acceptance checks", done: false },
      { id: makeId("s"), title: "Implement & review code changes", done: false },
      { id: makeId("s"), title: "Run build, type check, and tests locally", done: false },
      { id: makeId("s"), title: "Confirm environment variables (no hardcoded secrets)", requiresConfirmation: true, done: false },
      { id: makeId("s"), title: "Approve deployment & verify live URL", requiresConfirmation: true, done: false }
    );
  } else {
    // Generic smart 4-step workflow
    steps.push(
      { id: makeId("s"), title: `Clarify inputs and desired outcome for: ${goal.slice(0, 60)}`, done: false },
      { id: makeId("s"), title: "Draft core content, plan, or data structure in Omni", done: false },
      { id: makeId("s"), title: "Review accuracy, formatting, and edge cases", done: false },
      {
        id: makeId("s"),
        title: EXTERNAL_STEP_RE.test(raw)
          ? "Confirm & execute external action (requires approval)"
          : "Finalize output and optionally set a follow-up reminder",
        requiresConfirmation: EXTERNAL_STEP_RE.test(raw),
        done: false,
      }
    );
  }

  const now = Date.now();
  return {
    id: makeId("wf"),
    name: goal.length > 48 ? goal.slice(0, 48).trim() + "…" : goal.charAt(0).toUpperCase() + goal.slice(1),
    goal,
    steps,
    scheduleHint: /\b(daily|roz|every\s+day)\b/i.test(raw)
      ? "Daily"
      : /\b(weekly|every\s+week|har\s+hafte)\b/i.test(raw)
      ? "Weekly"
      : undefined,
    createdAt: now,
    updatedAt: now,
  };
}
