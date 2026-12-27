import { OMNI_EPISTEMIC_POLICY_COMPACT } from "./epistemicPolicy.ts";

export type OmniToolCategory =
  | "Writing"
  | "Research"
  | "Coding"
  | "Data & Analytics"
  | "Math & Calculators"
  | "Business"
  | "Marketing"
  | "Education & Study"
  | "Translation & Languages"
  | "Productivity"
  | "Image Generation"
  | "Image Editing"
  | "Video Creation & Editing"
  | "Audio & Voice"
  | "Documents & Files"
  | "Design & Branding"
  | "Social Media"
  | "Planning & Strategy"
  | "Automation & Workflows";

export type OmniToolExecutionMode =
  | "chat"
  | "image_create"
  | "image_edit"
  | "video_studio"
  | "tts"
  | "local_utility";

export interface OmniBrainTool {
  id: string;
  name: string;
  category: OmniToolCategory;
  description: string;
  inputHint: string;
  examplePrompt: string;
  creditCost: number;
  executionMode: OmniToolExecutionMode;
  systemPromptAddon: string;
  keywords: string[];
  localTab?: "bmi" | "zakat" | "percentage" | "discount" | "units" | "whatsapp" | "cv" | "video";
}

interface RawToolSeed {
  id: string;
  name: string;
  category: OmniToolCategory;
  description: string;
  inputHint: string;
  examplePrompt: string;
  creditCost: number;
  executionMode?: OmniToolExecutionMode;
  systemPromptAddon: string;
  keywords: string[];
  localTab?: OmniBrainTool["localTab"];
}

const RAW_TOOLS: RawToolSeed[] = [
  // 1. Writing (6)
  {
    id: "write-article",
    name: "Article & Blog Writer",
    category: "Writing",
    description: "Drafts structured, engaging long-form articles with clear headings and takeaways.",
    inputHint: "Topic, target audience, and desired word count",
    examplePrompt: "Write a 700-word practical guide on building consistent study habits for university students.",
    creditCost: 3,
    systemPromptAddon: "Act as a senior editorial writer. Deliver a well-structured article with a compelling intro, clear H2/H3 sections, concrete examples, and a crisp conclusion.",
    keywords: ["article", "blog", "post", "write essay"],
  },
  {
    id: "write-story",
    name: "Creative Storyteller",
    category: "Writing",
    description: "Crafts original short stories, dialogues, and dramatic scenes in any tone.",
    inputHint: "Genre, characters, setting, and central conflict",
    examplePrompt: "Write a warm short story about a tea shop owner in Lahore who helps a young inventor.",
    creditCost: 3,
    systemPromptAddon: "Act as a skilled fiction author. Build vivid sensory scenes, authentic dialogue, natural pacing, and a satisfying ending.",
    keywords: ["story", "fiction", "kahani", "short story", "dialogue"],
  },
  {
    id: "write-email",
    name: "Professional Email Drafter",
    category: "Writing",
    description: "Writes polished emails, follow-ups, apologies, and cold outreach with subject lines.",
    inputHint: "Recipient, purpose, key points, and tone",
    examplePrompt: "Draft a polite follow-up email after a software developer interview.",
    creditCost: 2,
    systemPromptAddon: "Act as an executive communications specialist. Provide 1–2 crisp subject line options and a concise, natural, respectful email body.",
    keywords: ["email", "follow up", "cold email", "mail draft", "application"],
  },
  {
    id: "write-rewrite",
    name: "Clarity Rewriter & Humanizer",
    category: "Writing",
    description: "Refines awkward drafts into clear, natural, persuasive prose while keeping meaning.",
    inputHint: "Paste your text and choose tone (formal, simple, warm)",
    examplePrompt: "Rewrite this paragraph to sound clearer, warmer, and more concise: ...",
    creditCost: 2,
    systemPromptAddon: "Act as a veteran copy editor. Preserve exact facts and meaning while improving rhythm, clarity, word choice, and readability.",
    keywords: ["rewrite", "paraphrase", "polish", "humanize", "improve writing"],
  },
  {
    id: "write-proofread",
    name: "Grammar & Proofreader",
    category: "Writing",
    description: "Fixes grammar, spelling, punctuation, and tense errors with brief explanations.",
    inputHint: "Paste the text you want proofread",
    examplePrompt: "Proofread and fix grammar mistakes in this message: ...",
    creditCost: 2,
    systemPromptAddon: "Return the corrected text cleanly first, followed by a brief bullet list of the key fixes made.",
    keywords: ["proofread", "grammar", "spelling", "fix text", "punctuation"],
  },

  // 2. Research (4)
  {
    id: "research-deep-brief",
    name: "Research Brief Builder",
    category: "Research",
    description: "Synthesizes a topic into key facts, competing viewpoints, and open questions.",
    inputHint: "Research question or topic scope",
    examplePrompt: "Prepare a balanced research brief on solar net metering economics in Pakistan.",
    creditCost: 4,
    systemPromptAddon: "Act as a rigorous research analyst. Keep it concise by default (1–3 short sentences, max ~80–120 words, max 3–5 short bullets). Only expand into Executive Summary, Key Findings, Different Perspectives, Risks/Unknowns, and Recommended Next Steps when the user explicitly asks for a full/detailed brief. Never invent citations.",
    keywords: ["research", "brief", "deep dive", "overview", "findings"],
  },
  {
    id: "research-fact-check",
    name: "Claim & Fact Checker",
    category: "Research",
    description: "Breaks down a claim into checkable parts, examines assumptions, and flags uncertainty honestly.",
    inputHint: "Paste the claim, quote, or news snippet to inspect",
    examplePrompt: "Fact-check this claim carefully and note what is well-supported vs uncertain: ...",
    creditCost: 3,
    systemPromptAddon: "Evaluate the claim neutrally. Separate checkable facts, inferences, opinions, and assumptions (test sensitivity). Count only independent sources (syndicated copies, same wire, or same dataset = 1 source), prefer primary sources with dates, NEVER invent sources or citations, and correct wrong-source claims explicitly instead of defending them. Check premises externally (practical success, coherence, or elegance != truth; distinguish validity from soundness; seek counterexamples; no circular reasoning or authority/popularity appeals), require baseline + denominator + time window + absolute vs relative change for any comparison/improvement claim, state checked vs unchecked claims, verification method, and residual uncertainty, and never claim 100% proof.",
    keywords: ["fact check", "verify", "true or false", "claim", "misinformation"],
  },
  {
    id: "research-compare",
    name: "Side-by-Side Comparator",
    category: "Research",
    description: "Compares products, tools, universities, or options in a crisp decision matrix.",
    inputHint: "Items to compare and criteria that matter most",
    examplePrompt: "Compare React, Vue, and Svelte for a small SaaS dashboard team.",
    creditCost: 3,
    systemPromptAddon: "Include a clean Markdown comparison table covering key criteria, pros/cons of each option, and a clear 'best fit' recommendation by scenario.",
    keywords: ["compare", "versus", "vs", "difference between", "matrix"],
  },
  {
    id: "research-competitor",
    name: "Competitor Snapshot",
    category: "Research",
    description: "Maps positioning, strengths, weaknesses, and differentiation opportunities.",
    inputHint: "Your product/market and competitors to examine",
    examplePrompt: "Analyze key strengths and gaps among food delivery apps in mid-sized cities.",
    creditCost: 4,
    systemPromptAddon: "Provide structured positioning notes, strengths, blind spots, pricing/distribution models, and actionable differentiation angles. Mark estimates honestly.",
    keywords: ["competitor", "market gap", "benchmark", "landscape"],
  },

  // 3. Coding (7)
  {
    id: "code-generator",
    name: "Full Code Generator",
    category: "Coding",
    description: "Writes clean, runnable code in TypeScript, Python, HTML/CSS, SQL, Go, and more.",
    inputHint: "Language, framework, inputs/outputs, and constraints",
    examplePrompt: "Write a clean TypeScript debounce hook with cleanup and usage example.",
    creditCost: 4,
    systemPromptAddon: "Act as a principal software engineer. Write clean, typed, complete, runnable code in fenced language blocks with minimal explanation of key choices and edge cases.",
    keywords: ["write code", "build function", "component", "typescript", "python"],
  },
  {
    id: "code-debugger",
    name: "Root-Cause Debugger",
    category: "Coding",
    description: "Pinpoints bugs, stack traces, and race conditions and provides the exact fix.",
    inputHint: "Paste the error message, stack trace, and relevant code",
    examplePrompt: "Debug why this React useEffect runs twice and causes stale state: ...",
    creditCost: 3,
    systemPromptAddon: "Identify the most likely root cause first, explain why it happens simply, then provide the minimal corrected code and a quick check noting what it tests, what remains untested, and any assumptions (a working fix is not general proof).",
    keywords: ["debug", "bug", "error", "stack trace", "fix code", "exception"],
  },
  {
    id: "code-refactor",
    name: "Clean Code Refactorer",
    category: "Coding",
    description: "Simplifies messy code into modular, maintainable, readable functions.",
    inputHint: "Paste the code block and any goals (readability, performance)",
    examplePrompt: "Refactor this nested callback function into clean async/await with error handling.",
    creditCost: 3,
    systemPromptAddon: "Preserve exact behavior while reducing duplication, tightening types, improving naming, and clearly summarizing what changed.",
    keywords: ["refactor", "clean up", "simplify code", "modularize"],
  },
  {
    id: "code-review",
    name: "PR & Security Code Reviewer",
    category: "Coding",
    description: "Reviews diffs for bugs, edge cases, injection risks, and maintainability.",
    inputHint: "Paste code or a git diff to audit",
    examplePrompt: "Review this Express API route for security and edge-case bugs: ...",
    creditCost: 4,
    systemPromptAddon: "Review like a strict senior engineer. Prioritize concrete defects (security, data loss, crashes, race conditions) over nitpicks, with exact fixes.",
    keywords: ["code review", "audit code", "security review", "pr review", "vulnerability"],
  },
  {
    id: "code-sql",
    name: "SQL Query & Schema Architect",
    category: "Coding",
    description: "Designs normalized tables, indexes, RLS policies, and safe parameterized queries.",
    inputHint: "Database flavor (Postgres/MySQL/SQLite) and data model goal",
    examplePrompt: "Design a Postgres schema for orders, line items, and idempotent payment webhooks.",
    creditCost: 3,
    systemPromptAddon: "Use safe parameterized SQL patterns, appropriate indexes, foreign keys, and clear constraints. Note migration safety considerations.",
    keywords: ["sql", "postgres", "schema", "query", "database", "migration"],
  },
  {
    id: "code-regex",
    name: "Regex Builder & Explainer",
    category: "Coding",
    description: "Builds, explains, and stress-tests regular expressions with sample matches.",
    inputHint: "Examples of strings to match and strings to reject",
    examplePrompt: "Build a regex to validate Pakistani mobile numbers (+92 or 03xx format).",
    creditCost: 2,
    systemPromptAddon: "Provide the exact regex, flag recommendations, token-by-token breakdown, and test cases showing matches and non-matches.",
    keywords: ["regex", "regular expression", "pattern match"],
  },
  {
    id: "code-tests",
    name: "Unit Test Generator",
    category: "Coding",
    description: "Writes focused unit and integration tests covering happy paths and edge cases.",
    inputHint: "Paste the function and test framework (Jest/Vitest/node:test/pytest)",
    examplePrompt: "Write unit tests using node:test for this price discount calculator.",
    creditCost: 3,
    systemPromptAddon: "Generate deterministic, isolated tests covering normal cases, boundaries, invalid inputs, and failure recovery without brittle mocks. Summarize what these tests cover and what remains untested (passing tests do not prove general correctness).",
    keywords: ["unit test", "test suite", "vitest", "jest", "pytest"],
  },

  // 4. Data & Analytics (5)
  {
    id: "data-csv-insights",
    name: "CSV & Spreadsheet Analyst",
    category: "Data & Analytics",
    description: "Finds trends, outliers, averages, and actionable insights from pasted or uploaded data.",
    inputHint: "Paste CSV rows/table or upload a spreadsheet file",
    examplePrompt: "Analyze this monthly sales table and highlight top trends and anomalies.",
    creditCost: 3,
    systemPromptAddon: "Calculate totals, averages, growth rates, and outliers carefully. For any comparison or improvement claim, state the baseline/reference class, denominator (sample size/scope), time window, and BOTH absolute and relative change. Double-check every number before outputting, label any baseline/benchmark as assumed with known limits, check whether conclusions depend on that baseline, and present concise takeaway bullets.",
    keywords: ["csv", "excel", "spreadsheet", "data analysis", "insights", "table"],
  },
  {
    id: "data-formula",
    name: "Excel & Sheets Formula Helper",
    category: "Data & Analytics",
    description: "Writes XLOOKUP, QUERY, SUMIFS, pivot logic, and Apps Script formulas.",
    inputHint: "Column names, sheet layout, and desired calculation",
    examplePrompt: "Write a Google Sheets formula to sum revenue by month excluding refunded rows.",
    creditCost: 2,
    systemPromptAddon: "Give the exact ready-to-paste formula, explain each parameter briefly, and handle common #N/A or blank cell edge cases.",
    keywords: ["excel formula", "google sheets", "xlookup", "vlookup", "sumifs"],
  },
  {
    id: "data-kpi-designer",
    name: "KPI & Metrics Designer",
    category: "Data & Analytics",
    description: "Defines north-star metrics, leading indicators, and dashboard layouts.",
    inputHint: "Business type, team goal, and available data",
    examplePrompt: "Define 6 core KPIs for an early-stage online tutoring platform.",
    creditCost: 3,
    systemPromptAddon: "Structure each KPI with exact formula, measurement cadence, owner, target direction, and pitfall/vanity metric to avoid.",
    keywords: ["kpi", "metrics", "dashboard", "analytics plan", "okr"],
  },
  {
    id: "data-cleaning",
    name: "Data Cleaning Guide & Script",
    category: "Data & Analytics",
    description: "Handles duplicates, missing values, date formats, and normalization steps.",
    inputHint: "Describe messy columns and target clean format (Python/SQL/Sheets)",
    examplePrompt: "Give me a pandas script to deduplicate emails and normalize phone numbers.",
    creditCost: 3,
    systemPromptAddon: "Provide deterministic, safe data-cleaning code that preserves raw data backups and reports row counts before/after.",
    keywords: ["clean data", "deduplicate", "pandas", "normalize"],
  },
  {
    id: "data-chart-advisor",
    name: "Chart & Visualization Advisor",
    category: "Data & Analytics",
    description: "Picks the right chart type and generates structured spec/code for clear visuals.",
    inputHint: "Variables, audience, and the story the chart should tell",
    examplePrompt: "Recommend the best chart for comparing 5 product lines across 12 months.",
    creditCost: 2,
    systemPromptAddon: "Recommend the clearest visualization, explain axis/label choices to prevent misleading scales, and include an optional snippet if useful.",
    keywords: ["chart", "graph", "visualization", "plot"],
  },

  // 5. Math & Calculators (7)
  {
    id: "math-step-solver",
    name: "Step-by-Step Math Solver",
    category: "Math & Calculators",
    description: "Solves algebra, calculus, quadratics, ODEs, recurrences, and probability with full checkable step-by-step work.",
    inputHint: "Type the equation, initial conditions (e.g. V0, V1 or y(0), y'(0)), or word problem clearly",
    examplePrompt: "Solve 3x^2 - 12x + 9 = 0 step by step with full discriminant and Vieta cross-check.",
    creditCost: 2,
    systemPromptAddon: "Show complete step-by-step algebra keeping variables consistent, justifying every non-trivial step, checking domain edge cases (n=0, division by zero, sqrt/log domain), spot-checking algebra, and stating the final answer with its conditions (never claim 100% proof from re-checking or confidence). Before solving ODEs/recurrences, define every variable, index range, initial conditions, order, and homogeneous/particular parts. For quadratics/characteristic equations, always show a,b,c with signs, full D=b²-4ac substitution (watch -4ac sign trap), exact √D, exact roots, D sign classification BEFORE choosing closed form (distinct real r1^n/r2^n; repeated D=0 requires n·r^n; complex requires modulus/argument R^n cos/sin), and Vieta sum/product checks. For ODEs/recurrences, apply ALL initial conditions (never drop V1 or y'(t0)), solve the 2×2 system for exact C1,C2, verify closed form against ALL initial conditions AND at least the next TWO terms by direct recurrence iteration, flag missing conditions as underdetermined, check oscillation/sign alternation from negative/complex roots (distinct from continuous complex oscillation), NEVER claim monotonic OR non-monotonic from roots alone (prove V_{n+1}-V_n across ALL n in range; stability |r|<1 ≠ monotonic decrease AND negative root ≠ non-monotonic sequence), require induction base cases matching the recurrence order plus strong vs weak induction clarity and a proved preserved ratio bound 0<m·V(k-1)<=V(k)<V(k-1) (never assert 0.005V(k-1)<0.10V(k) from V(k)<V(k-1) alone or assume n+1), label unconfirmed L0=0 as an ASSUMPTION ('assuming L0=0 — not given/confirmed') with sensitivity if L0≠0, and if asked to prove a false/impossible/ill-posed statement, say so plainly with a counterexample or exact impossible step and offer the nearest true statement (never fake proofs, hide gaps behind 'clearly/obviously/trivially', divide by zero, or use an invalid converse/inverse).",
    keywords: ["solve math", "equation", "algebra", "calculus", "geometry", "integral", "quadratic", "discriminant", "ode", "recurrence", "characteristic"],
  },
  {
    id: "calc-bmi",
    name: "BMI Calculator",
    category: "Math & Calculators",
    description: "Instant in-browser body mass index calculator with healthy category readout.",
    inputHint: "Enter weight (kg) and height (cm)",
    examplePrompt: "Open BMI Calculator",
    creditCost: 0,
    executionMode: "local_utility",
    localTab: "bmi",
    systemPromptAddon: "Provide general non-diagnostic BMI context.",
    keywords: ["bmi", "body mass index", "weight calculator"],
  },
  {
    id: "calc-zakat",
    name: "Zakat Calculator",
    category: "Math & Calculators",
    description: "Instant 2.5% Zakat calculation across cash, gold, silver, investments, and debts.",
    inputHint: "Enter assets, liabilities, and current nisab value",
    examplePrompt: "Open Zakat Calculator",
    creditCost: 0,
    executionMode: "local_utility",
    localTab: "zakat",
    systemPromptAddon: "Help calculate Zakat clearly and remind the user to verify current nisab rates.",
    keywords: ["zakat", "nisab", "islamic calculator"],
  },
  {
    id: "calc-percentage",
    name: "Percentage Calculator",
    category: "Math & Calculators",
    description: "Instant X% of Y, % share, and step-by-step loss/recovery calculator with explicit bases right in the browser.",
    inputHint: "Enter value and total/base, or start value, loss %, and recovery %",
    examplePrompt: "Open Percentage Calculator",
    creditCost: 0,
    executionMode: "local_utility",
    localTab: "percentage",
    systemPromptAddon: "Compute percentages step by step, always naming the base of every %. For loss/recovery, keep previous loss P = L×V0 separate from V1 and recovery R, clarify whether recovery % is of P vs V1, show break-even gain L/(1-L), and verify V2 + remaining loss = V0.",
    keywords: ["percentage", "percent calculator"],
  },
  {
    id: "calc-discount",
    name: "Discount & Savings Calculator",
    category: "Math & Calculators",
    description: "Instant final price and savings calculator for sales and quotes.",
    inputHint: "Enter original price and discount %",
    examplePrompt: "Open Discount Calculator",
    creditCost: 0,
    executionMode: "local_utility",
    localTab: "discount",
    systemPromptAddon: "Compute sale prices and savings step by step on each new price (never add sequential discount percentages together) and name the base of every discount.",
    keywords: ["discount", "sale price", "savings calculator"],
  },
  {
    id: "calc-tola-marla",
    name: "Tola & Marla Converter",
    category: "Math & Calculators",
    description: "Converts gold weight (tola/grams/masha/oz) and land area (marla/kanal/sq ft/gaz).",
    inputHint: "Enter tola or marla value",
    examplePrompt: "Open Tola & Marla Converter",
    creditCost: 0,
    executionMode: "local_utility",
    localTab: "units",
    systemPromptAddon: "Convert South Asian gold and land measurement units accurately.",
    keywords: ["tola", "marla", "kanal", "gaz", "unit converter"],
  },
  {
    id: "math-finance-emi",
    name: "Loan, ROI & Profit Margin",
    category: "Math & Calculators",
    description: "Computes break-even points, gross/net margins, compound interest, and monthly EMI.",
    inputHint: "Principal/cost, rate, timeline, or selling price",
    examplePrompt: "Calculate break-even units if fixed cost is 150,000, unit cost is 400, and price is 900.",
    creditCost: 2,
    systemPromptAddon: "Show the formula, compute sequential percentage steps in order naming each base (never add % across different bases), keep previous loss P = L×V0 separate for recovery problems (clarify % of P vs % of V1; break-even gain = L/(1-L)), double-check arithmetic, label baseline inputs/rates as assumed (with origin/limits), and highlight sensitivity to alternative reasonable baselines.",
    keywords: ["roi", "profit margin", "emi", "compound interest", "break even"],
  },

  // 6. Business (5)
  {
    id: "biz-plan",
    name: "Lean Business Plan",
    category: "Business",
    description: "Turns an idea into a crisp one-page business model, target customer, and launch plan.",
    inputHint: "Business idea, location/market, and starting budget",
    examplePrompt: "Create a lean one-page business plan for a specialty coffee cart in Islamabad.",
    creditCost: 4,
    systemPromptAddon: "Cover Problem, Customer Segment, Value Proposition, Revenue Model, Startup Costs (marked as estimates), Key Channels, and 30-Day Validation Steps.",
    keywords: ["business plan", "startup plan", "lean canvas", "business model"],
  },
  {
    id: "biz-pitch",
    name: "Investor Pitch Deck Outline",
    category: "Business",
    description: "Structures a compelling 10-slide pitch narrative with concise talking points.",
    inputHint: "Startup name, traction, ask, and problem solved",
    examplePrompt: "Outline a 10-slide seed pitch deck for a B2B inventory app.",
    creditCost: 4,
    systemPromptAddon: "Structure 10 crisp slides with slide headline, 3 punchy bullets max, and suggested visual for each slide.",
    keywords: ["pitch deck", "investor deck", "fundraising", "startup pitch"],
  },
  {
    id: "biz-proposal",
    name: "Client Proposal Builder",
    category: "Business",
    description: "Drafts freelance and agency proposals with scope, timeline, and pricing tiers.",
    inputHint: "Client need, deliverables, timeline, and budget range",
    examplePrompt: "Draft a web redesign proposal for a local dental clinic with 3 pricing tiers.",
    creditCost: 3,
    systemPromptAddon: "Deliver a clean client-ready proposal with Understanding, Deliverables, Out-of-Scope Boundaries, Timeline, Pricing Options, and Approval Next Steps.",
    keywords: ["proposal", "client quote", "scope of work", "freelance bid"],
  },
  {
    id: "biz-pricing",
    name: "Pricing Strategy Advisor",
    category: "Business",
    description: "Designs tiered pricing, bundles, and psychological anchoring for products or SaaS.",
    inputHint: "Product type, cost per unit, audience, and competitors",
    examplePrompt: "Design 3 pricing tiers for an AI study assistant app aimed at students.",
    creditCost: 3,
    systemPromptAddon: "Recommend tier structure, feature gating, anchor logic, and risks to test via A/B or customer interviews.",
    keywords: ["pricing", "tiers", "monetization", "bundle"],
  },
  {
    id: "biz-swot",
    name: "SWOT & Risk Matrix",
    category: "Business",
    description: "Maps strengths, weaknesses, opportunities, threats, and concrete mitigations.",
    inputHint: "Company, project, or decision being evaluated",
    examplePrompt: "Create a practical SWOT analysis for launching a handmade leather brand online.",
    creditCost: 2,
    systemPromptAddon: "Keep each quadrant specific and non-generic, followed by 3 prioritized mitigation actions.",
    keywords: ["swot", "risk analysis", "decision matrix"],
  },

  // 7. Marketing (5)
  {
    id: "mkt-ad-copy",
    name: "High-Converting Ad Copy",
    category: "Marketing",
    description: "Generates Facebook, Instagram, Google Search, and TikTok ad variations.",
    inputHint: "Product, offer, target audience, and platform",
    examplePrompt: "Write 5 short Meta ad copy variations for a winter hoodie clearance sale.",
    creditCost: 3,
    systemPromptAddon: "Provide distinct angles (pain point, proof, urgency, curiosity, direct offer) with headline, primary text, and CTA matching platform length limits.",
    keywords: ["ad copy", "facebook ads", "google ads", "meta ads", "cta"],
  },
  {
    id: "mkt-seo",
    name: "SEO Content & Meta Optimizer",
    category: "Marketing",
    description: "Creates target keywords, meta titles, descriptions, FAQs, and H2 outlines.",
    inputHint: "Topic, primary keyword, and target country/language",
    examplePrompt: "Create an SEO outline and meta tags for 'best laptops for coding under 150k PKR'.",
    creditCost: 3,
    systemPromptAddon: "Deliver Search Intent, Title Tag (<60 chars), Meta Description (<155 chars), H2/H3 Outline, Semantic Keywords, and 4 concise FAQ pairs.",
    keywords: ["seo", "meta description", "keywords", "title tag", "search ranking"],
  },
  {
    id: "mkt-landing-page",
    name: "Landing Page Copywriter",
    category: "Marketing",
    description: "Writes hero headlines, benefit sections, objection handling, and CTAs.",
    inputHint: "Product, core promise, ideal buyer, and proof points",
    examplePrompt: "Write landing page copy for a fast mobile invoice app for shop owners.",
    creditCost: 3,
    systemPromptAddon: "Structure top-to-bottom: Hero Headline + Subhead + CTA, Problem, How It Works (3 steps), Key Benefits, FAQ/Objections, Final CTA.",
    keywords: ["landing page", "sales page", "hero copy", "conversion copy"],
  },
  {
    id: "mkt-email-sequence",
    name: "Email Funnel Sequence",
    category: "Marketing",
    description: "Builds welcome, nurture, launch, or cart-recovery multi-email sequences.",
    inputHint: "Goal, audience, number of emails, and offer",
    examplePrompt: "Write a 4-email welcome sequence for new SaaS free-trial signups.",
    creditCost: 4,
    systemPromptAddon: "Provide send timing, subject line, preview text, body, and single focused CTA for each email in the sequence.",
    keywords: ["email sequence", "funnel", "drip campaign", "newsletter"],
  },
  {
    id: "mkt-whatsapp-link",
    name: "WhatsApp Broadcast Link",
    category: "Marketing",
    description: "Instant in-browser wa.me click-to-chat link generator with pre-filled message.",
    inputHint: "Enter phone number with country code and message",
    examplePrompt: "Open WhatsApp Link Generator",
    creditCost: 0,
    executionMode: "local_utility",
    localTab: "whatsapp",
    systemPromptAddon: "Build clean WhatsApp click-to-chat links.",
    keywords: ["whatsapp link", "wa.me", "click to chat"],
  },

  // 8. Education & Study (6)
  {
    id: "edu-study-card",
    name: "Complete Study Card Builder",
    category: "Education & Study",
    description: "Turns any chapter or topic into a structured diagram, notes, definitions, and Q&A.",
    inputHint: "Subject, class/grade, and chapter or topic name",
    examplePrompt: "Create complete study notes on photosynthesis for Class 9 Biology.",
    creditCost: 4,
    systemPromptAddon: "Only use Omni's full Study Card order (diagram block, definitions, steps, examples, short/long questions, MCQs, quick revision) when the user explicitly asks for a chapter, class/grade notes, exam notes, or a full study card. Otherwise give a short, easy 1–3 sentence answer (max ~80–120 words).",
    keywords: ["study notes", "chapter", "biology", "physics", "chemistry", "exam notes"],
  },
  {
    id: "edu-mcq-quiz",
    name: "MCQ Quiz Generator",
    category: "Education & Study",
    description: "Generates exam-ready multiple-choice questions with a hidden answer key.",
    inputHint: "Topic, difficulty, and number of questions",
    examplePrompt: "Create 10 MCQs on World War II with a separate answer key.",
    creditCost: 3,
    systemPromptAddon: "Provide crisp 4-option MCQs (A–D on separate lines) and put answers inside a separate blockquote titled `> **MCQ Answer Key:**`.",
    keywords: ["mcq", "quiz", "test", "multiple choice", "practice test"],
  },
  {
    id: "edu-eli5",
    name: "Simple Concept Explainer",
    category: "Education & Study",
    description: "Explains hard science, finance, or tech ideas using everyday analogies.",
    inputHint: "Concept name and learner level (kid, beginner, exam)",
    examplePrompt: "Explain quantum entanglement simply using a real-world analogy.",
    creditCost: 2,
    systemPromptAddon: "Start with a crystal-clear one-line analogy, then build understanding gently in 3 short steps without jargon overload.",
    keywords: ["explain simply", "eli5", "analogy", "easy explanation", "samjhao"],
  },
  {
    id: "edu-flashcards",
    name: "Active Recall Flashcards",
    category: "Education & Study",
    description: "Creates Front/Back spaced-repetition flashcards ready for revision.",
    inputHint: "Paste notes or name the topic to convert",
    examplePrompt: "Make 12 flashcards for key organic chemistry functional groups.",
    creditCost: 2,
    systemPromptAddon: "Output numbered Q/A pairs formatted cleanly as **Front:** / **Back:** focusing on high-yield recall.",
    keywords: ["flashcards", "anki", "spaced repetition", "revision cards"],
  },
  {
    id: "edu-essay-tutor",
    name: "Essay Outline & Feedback Tutor",
    category: "Education & Study",
    description: "Builds thesis-driven outlines or grades draft essays with concrete improvements.",
    inputHint: "Essay prompt or pasted draft + rubric level",
    examplePrompt: "Outline a strong IELTS Task 2 essay on remote work vs office culture.",
    creditCost: 3,
    systemPromptAddon: "Give clear thesis statement, topic sentences, evidence ideas, and concrete feedback on coherence, grammar, and argument depth.",
    keywords: ["essay", "ielts", "thesis", "outline", "grade essay"],
  },
  {
    id: "edu-lesson-plan",
    name: "Teacher Lesson Planner",
    category: "Education & Study",
    description: "Designs timed classroom lessons with objectives, activities, and exit checks.",
    inputHint: "Grade level, subject, topic, and class length",
    examplePrompt: "Design a 45-minute interactive lesson plan on fractions for Grade 5.",
    creditCost: 3,
    systemPromptAddon: "Include Learning Objectives, Materials, Minute-by-Minute Flow (Warm-up, Teach, Practice, Check), Differentiation Tips, and Quick Exit Ticket.",
    keywords: ["lesson plan", "teacher", "classroom", "syllabus"],
  },

  // 9. Translation & Languages (5)
  {
    id: "lang-translator",
    name: "Exact Multi-Language Translator",
    category: "Translation & Languages",
    description: "Translates faithfully across English, Urdu script, Roman Urdu, Arabic, Hindi, and more.",
    inputHint: "Text to translate + target language/script",
    examplePrompt: "Translate into pure Urdu script: 'Patience and steady effort always win.'",
    creditCost: 2,
    systemPromptAddon: "Preserve exact meaning, names, numbers, and punctuation. Output strictly in the target language and script (pure Arabic-Persian Nastaliq for Urdu script; Latin alphabet for Roman Urdu).",
    keywords: ["translate", "translation", "tarjuma", "urdu translate", "arabic translate"],
  },
  {
    id: "lang-roman-urdu",
    name: "Urdu Script ↔ Roman Urdu",
    category: "Translation & Languages",
    description: "Converts cleanly between Nastaliq Urdu script and natural Pakistani Roman Urdu.",
    inputHint: "Paste Urdu script or Roman Urdu text",
    examplePrompt: "Convert this Roman Urdu paragraph into clean Urdu script: ...",
    creditCost: 2,
    systemPromptAddon: "Transliterate accurately without changing meaning or omitting words. Never output Devanagari/Hindi characters for Urdu.",
    keywords: ["roman urdu", "urdu script", "transliterate", "nastaliq"],
  },
  {
    id: "lang-vocab-coach",
    name: "Vocabulary & Idiom Coach",
    category: "Translation & Languages",
    description: "Teaches useful words, idioms, pronunciation tips, and natural example sentences.",
    inputHint: "Word/phrase or target skill (IELTS, business, daily chat)",
    examplePrompt: "Teach me 8 natural spoken English phrases for workplace meetings with Urdu meanings.",
    creditCost: 2,
    systemPromptAddon: "Give clear definition, tone (formal/casual), pronunciation cue, and 2 natural example sentences each.",
    keywords: ["vocabulary", "idioms", "learn english", "phrases"],
  },
  {
    id: "lang-tone-localizer",
    name: "Cultural Localizer",
    category: "Translation & Languages",
    description: "Adapts slogans, UI text, and ads so they sound native to the target culture.",
    inputHint: "Original copy and target region/language",
    examplePrompt: "Localize this app onboarding screen naturally for Pakistani Roman Urdu users.",
    creditCost: 3,
    systemPromptAddon: "Adapt idioms, politeness level, and cultural references naturally rather than translating word-for-word.",
    keywords: ["localize", "localization", "adapt copy", "native tone"],
  },
  {
    id: "lang-dialogue-practice",
    name: "Conversation Practice Partner",
    category: "Translation & Languages",
    description: "Runs realistic roleplay dialogues (interview, travel, café) with gentle corrections.",
    inputHint: "Language, scenario, and your proficiency level",
    examplePrompt: "Practice a polite English job interview with me one question at a time.",
    creditCost: 2,
    systemPromptAddon: "Keep turns concise, stay in character, and offer gentle helpful phrasing upgrades at the end of each reply.",
    keywords: ["roleplay", "speaking practice", "dialogue practice", "language tutor"],
  },

  // 10. Productivity (5)
  {
    id: "prod-summarizer",
    name: "Smart Summarizer",
    category: "Productivity",
    description: "Compresses long notes, articles, or transcripts into TL;DR, bullets, and actions.",
    inputHint: "Paste long text or attach a document",
    examplePrompt: "Summarize these meeting notes into 5 key decisions and action items.",
    creditCost: 2,
    systemPromptAddon: "Structure output as: **TL;DR** (1–2 lines), **Key Points**, and **Action Items** with owners if mentioned.",
    keywords: ["summarize", "summary", "tldr", "key points", "condense"],
  },
  {
    id: "prod-meeting-minutes",
    name: "Meeting Minutes Extractor",
    category: "Productivity",
    description: "Turns raw call transcripts into structured notes, owners, deadlines, and risks.",
    inputHint: "Paste transcript or rough notes from a meeting",
    examplePrompt: "Turn this rough standup transcript into crisp meeting minutes.",
    creditCost: 2,
    systemPromptAddon: "Extract Decisions Made, Action Items (Owner / Due Date if stated), Open Questions, and Next Meeting Agenda.",
    keywords: ["meeting minutes", "transcript", "action items", "standup"],
  },
  {
    id: "prod-priority-matrix",
    name: "Eisenhower Task Prioritizer",
    category: "Productivity",
    description: "Sorts messy to-do lists into Do Now, Schedule, Delegate, and Drop.",
    inputHint: "Paste your list of tasks and any deadlines",
    examplePrompt: "Prioritize these 10 tasks into an Eisenhower matrix for my work week.",
    creditCost: 2,
    systemPromptAddon: "Group cleanly into Urgent/Important quadrants and recommend the single best first 60-minute focus block.",
    keywords: ["prioritize", "todo", "eisenhower", "task list", "focus"],
  },
  {
    id: "prod-daily-schedule",
    name: "Time-Blocked Day Planner",
    category: "Productivity",
    description: "Builds a realistic daily schedule balancing deep work, breaks, and errands.",
    inputHint: "Start/end hours, fixed commitments, and tasks",
    examplePrompt: "Plan my day from 9am to 6pm with 2 deep-work blocks and gym at 5pm.",
    creditCost: 2,
    systemPromptAddon: "Create a realistic Markdown time-block table with buffer time, breaks, and a simple evening shutdown checklist.",
    keywords: ["day planner", "time block", "schedule", "routine"],
  },
  {
    id: "prod-prompt-engineer",
    name: "AI Prompt Refiner",
    category: "Productivity",
    description: "Turns vague prompts into sharp, reusable instructions with output formatting.",
    inputHint: "Paste your rough prompt and desired output",
    examplePrompt: "Improve this prompt so it produces cleaner, more accurate marketing copy.",
    creditCost: 2,
    systemPromptAddon: "Return the upgraded prompt inside a copyable block, plus 3 crisp bullets explaining what makes it stronger.",
    keywords: ["improve prompt", "prompt engineer", "meta prompt"],
  },

  // 11. Image Generation (6)
  {
    id: "img-create-studio",
    name: "Image Studio Generator",
    category: "Image Generation",
    description: "Generates high-resolution photorealistic or illustrated images directly in Omni.",
    inputHint: "Subject, style, lighting, mood, and aspect ratio",
    examplePrompt: "Generate a photorealistic minimalist desk setup in warm morning sunlight.",
    creditCost: 15,
    executionMode: "image_create",
    systemPromptAddon: "Generate a crisp, high-quality image strictly matching the user's description.",
    keywords: ["generate image", "create image", "tasveer banao", "photo generate", "make picture"],
  },
  {
    id: "img-poster",
    name: "Poster & Flyer Designer",
    category: "Image Generation",
    description: "Designs event posters, sale flyers, and promotional graphics directly in Omni.",
    inputHint: "Event/offer title, colors, layout vibe, and key text",
    examplePrompt: "Create a bold modern sale poster for a summer sneaker discount event.",
    creditCost: 15,
    executionMode: "image_create",
    systemPromptAddon: "Generate a polished, balanced vertical poster/flyer with strong visual hierarchy and clean typography placement.",
    keywords: ["poster", "flyer", "event poster", "sale poster", "poster banao"],
  },
  {
    id: "img-thumbnail",
    name: "YouTube Thumbnail Maker",
    category: "Image Generation",
    description: "Creates high-contrast 16:9 thumbnails designed to stand out in feeds.",
    inputHint: "Video topic, focal subject, emotion, and color palette",
    examplePrompt: "Create a dramatic 16:9 YouTube thumbnail about smartphone camera comparisons.",
    creditCost: 15,
    executionMode: "image_create",
    systemPromptAddon: "Generate a bold, clean 16:9 high-contrast thumbnail composition with strong subject separation and minimal clutter.",
    keywords: ["thumbnail", "youtube thumbnail", "thumbnail banao"],
  },
  {
    id: "img-logo",
    name: "Brand Logo Creator",
    category: "Image Generation",
    description: "Generates clean minimal brand marks, icons, and monogram concepts.",
    inputHint: "Brand name, industry, icon motif, and color scheme",
    examplePrompt: "Create a sleek geometric mountain logo for an outdoor gear brand in teal and charcoal.",
    creditCost: 15,
    executionMode: "image_create",
    systemPromptAddon: "Generate a crisp, scalable, modern minimal vector-style logo on a clean solid background with balanced symmetry.",
    keywords: ["logo", "brand icon", "monogram", "logo banao"],
  },
  {
    id: "img-product",
    name: "Product Photography Shot",
    category: "Image Generation",
    description: "Creates commercial studio product photos with realistic shadows and surfaces.",
    inputHint: "Product description, surface material, background, lighting",
    examplePrompt: "Studio commercial photo of a matte black perfume bottle on dark slate with soft rim light.",
    creditCost: 15,
    executionMode: "image_create",
    systemPromptAddon: "Generate a crisp studio e-commerce product photograph with realistic reflections, soft shadows, and clean framing.",
    keywords: ["product photo", "ecommerce image", "studio shot"],
  },
  {
    id: "img-avatar",
    name: "Portrait & DP Creator",
    category: "Image Generation",
    description: "Creates clean profile pictures, editorial portraits, and stylized avatars.",
    inputHint: "Style (studio, cinematic, anime), wardrobe, backdrop",
    examplePrompt: "Create a polished studio headshot portrait against a soft neutral grey backdrop.",
    creditCost: 15,
    executionMode: "image_create",
    systemPromptAddon: "Generate a flattering, natural, high-resolution portrait framed neatly for a square profile picture.",
    keywords: ["avatar", "dp", "profile picture", "portrait"],
  },

  // 12. Image Editing (5)
  {
    id: "img-edit-bg",
    name: "Image Background Replacer",
    category: "Image Editing",
    description: "Replaces or removes photo backgrounds while keeping the subject's identity intact.",
    inputHint: "Upload a photo and describe the new background",
    examplePrompt: "Replace the background of my attached photo with a sunlit modern office.",
    creditCost: 15,
    executionMode: "image_edit",
    systemPromptAddon: "Preserve exact face, hair, identity, and pose while seamlessly replacing the background and matching lighting and edges.",
    keywords: ["remove background", "replace background", "background hatao", "background badlo"],
  },
  {
    id: "img-edit-retouch",
    name: "Photo Beautify & Retouch",
    category: "Image Editing",
    description: "Balances exposure, sharpens details, and naturally enhances uploaded portraits.",
    inputHint: "Upload a photo and specify natural retouching goals",
    examplePrompt: "Enhance lighting, clarity, and natural skin tones on this attached photo.",
    creditCost: 15,
    executionMode: "image_edit",
    systemPromptAddon: "Keep facial identity identical; improve lighting, color balance, crispness, and remove minor distractions naturally.",
    keywords: ["beautify", "retouch", "enhance photo", "photo saaf", "upscale"],
  },
  {
    id: "img-edit-outfit",
    name: "Virtual Outfit Changer",
    category: "Image Editing",
    description: "Swaps clothing in uploaded portraits while keeping face, pose, and scene consistent.",
    inputHint: "Upload a photo and describe the desired outfit",
    examplePrompt: "Change the outfit in my photo to a tailored navy blazer and crisp white shirt.",
    creditCost: 15,
    executionMode: "image_edit",
    systemPromptAddon: "Keep exact face, expression, hair, body pose, and lighting while realistically swapping only the clothing requested.",
    keywords: ["change outfit", "clothes swap", "dress change", "kapde badlo"],
  },
  {
    id: "img-edit-colorize",
    name: "Photo Restore & Colorize",
    category: "Image Editing",
    description: "Restores faded vintage images and adds natural historically plausible colors.",
    inputHint: "Upload an old or black-and-white photo",
    examplePrompt: "Restore sharpness and naturally colorize this old black-and-white photo.",
    creditCost: 15,
    executionMode: "image_edit",
    systemPromptAddon: "Repair scratches/noise gently, preserve exact facial likeness, and apply realistic, subtle natural colors.",
    keywords: ["colorize", "restore photo", "old photo", "black and white"],
  },
  {
    id: "img-edit-object",
    name: "Object Cleanup & Scene Edit",
    category: "Image Editing",
    description: "Removes photobombers, clutter, or text and adds natural elements to a photo.",
    inputHint: "Upload an image and describe what to remove or add",
    examplePrompt: "Remove the distracting wires and trash bin from the background of this photo.",
    creditCost: 15,
    executionMode: "image_edit",
    systemPromptAddon: "Make only the requested object removals/additions while keeping perspective, shadows, and remaining pixels faithful.",
    keywords: ["remove object", "edit photo", "clean photo", "add to photo"],
  },

  // 13. Video Creation & Editing (6)
  {
    id: "vid-studio-bg",
    name: "Video Background Studio",
    category: "Video Creation & Editing",
    description: "Real in-browser video editor: blur/replace background, trim, filters, overlay & export.",
    inputHint: "Upload a video directly in Omni Video Studio",
    examplePrompt: "Open Omni Video Studio to replace or blur a video background",
    creditCost: 0,
    executionMode: "video_studio",
    localTab: "video",
    systemPromptAddon: "Route video editing and background replacement into Omni's built-in browser Video Studio. Never redirect users to external editing apps.",
    keywords: ["edit video", "video background", "blur video", "replace video background", "video editor"],
  },
  {
    id: "vid-trim-filter",
    name: "Video Trim & Color Grade",
    category: "Video Creation & Editing",
    description: "Trim start/end timestamps, apply Cinematic/Vivid/B&W looks, and export WebM in-browser.",
    inputHint: "Upload a clip in Omni Video Studio",
    examplePrompt: "Open Video Studio to trim and color-grade my video",
    creditCost: 0,
    executionMode: "video_studio",
    localTab: "video",
    systemPromptAddon: "Use Omni's built-in browser Video Studio for trimming, filters, and direct export.",
    keywords: ["trim video", "cut video", "video filter", "color grade video"],
  },
  {
    id: "vid-text-overlay",
    name: "Video Caption & Title Overlay",
    category: "Video Creation & Editing",
    description: "Add positioned title text overlays directly onto uploaded video clips and download.",
    inputHint: "Upload a video and type your overlay title text",
    examplePrompt: "Open Video Studio to add title text onto my clip",
    creditCost: 0,
    executionMode: "video_studio",
    localTab: "video",
    systemPromptAddon: "Use Omni's built-in browser Video Studio for text overlays and direct export.",
    keywords: ["video text", "video overlay", "add title to video", "video caption"],
  },
  {
    id: "vid-reel-script",
    name: "Short / Reel Script Builder",
    category: "Video Creation & Editing",
    description: "Writes 15–60s hooks, visual B-roll cues, spoken lines, and scene pacing.",
    inputHint: "Topic, platform (Shorts/Reels/TikTok), and duration",
    examplePrompt: "Write a 30-second viral Reel script explaining 3 phone battery myths.",
    creditCost: 3,
    systemPromptAddon: "Break into second-by-second beats: Hook (0–3s), Core Value (3–24s), Payoff/CTA (24–30s) with spoken line + visual cue for each beat.",
    keywords: ["reel script", "shorts script", "tiktok script", "video script"],
  },
  {
    id: "vid-storyboard",
    name: "Video Storyboard & Shot List",
    category: "Video Creation & Editing",
    description: "Produces scene-by-scene framing, camera movement, lighting, and visual prompts.",
    inputHint: "Video concept, style (2D/3D/live action), and scene count",
    examplePrompt: "Create a 6-scene storyboard for a cozy tea brand launch ad.",
    creditCost: 3,
    systemPromptAddon: "Present a clean Markdown storyboard table with Scene #, Duration, Camera/Shot, Visual Prompt, Audio/SFX, and On-Screen Text.",
    keywords: ["storyboard", "shot list", "video scenes", "animation prompt"],
  },
  {
    id: "vid-youtube-package",
    name: "YouTube Title, Chapters & SEO",
    category: "Video Creation & Editing",
    description: "Creates click-worthy titles, description, chapter timestamps, and tag lists.",
    inputHint: "Video summary or rough script + target audience",
    examplePrompt: "Generate 5 titles, a description, and tags for a beginner Python tutorial.",
    creditCost: 2,
    systemPromptAddon: "Provide 5 curiosity-driven non-clickbait titles, a clean SEO description with placeholder timestamps, pinned comment idea, and focused tags.",
    keywords: ["youtube title", "video description", "youtube seo", "chapters"],
  },

  // 14. Audio & Voice (5)
  {
    id: "audio-tts-read",
    name: "Natural Voice Narrator (TTS)",
    category: "Audio & Voice",
    description: "Reads text aloud using Omni's warm cloud voice across English, Urdu & Roman Urdu.",
    inputHint: "Paste the script or reply you want spoken aloud",
    examplePrompt: "Assalam-o-Alaikum! Welcome to Omni, your friendly voice assistant.",
    creditCost: 2,
    executionMode: "tts",
    systemPromptAddon: "Synthesize natural, warm conversational speech directly through Omni's TTS endpoint.",
    keywords: ["read aloud", "text to speech", "tts", "voice over", "speak"],
  },
  {
    id: "audio-podcast-outline",
    name: "Podcast Episode Planner",
    category: "Audio & Voice",
    description: "Structures cold opens, guest questions, segments, and episode summaries.",
    inputHint: "Episode topic, guest role, and target length",
    examplePrompt: "Plan a 35-minute podcast episode on freelancing mistakes for beginners.",
    creditCost: 3,
    systemPromptAddon: "Deliver Episode Hook, Intro Script, 5–8 incisive interview questions grouped by arc, and memorable closing prompt.",
    keywords: ["podcast", "interview questions", "episode outline", "audio show"],
  },
  {
    id: "audio-voiceover-script",
    name: "Warm Voiceover Scriptwriter",
    category: "Audio & Voice",
    description: "Writes natural spoken narration paced for clarity, emphasis, and breath.",
    inputHint: "Topic, mood (calm, energetic, documentary), and length",
    examplePrompt: "Write a calm 45-second documentary narration about the Hunza Valley.",
    creditCost: 2,
    systemPromptAddon: "Use short spoken sentences, clear pronunciation cues, and subtle pause markers `[pause]` without clutter.",
    keywords: ["narration", "voiceover", "ad read", "radio script"],
  },
  {
    id: "audio-jingle-lyrics",
    name: "Song, Jingle & Hook Lyrics",
    category: "Audio & Voice",
    description: "Composes rhythmic brand jingles, hooks, rhymes, and respectful poetic verses.",
    inputHint: "Theme, mood, language, and structure",
    examplePrompt: "Write a catchy 15-second Urdu/English brand jingle for a fresh bakery.",
    creditCost: 2,
    systemPromptAddon: "Prioritize singable meter, clean rhyme scheme, and memorable repeated hook lines.",
    keywords: ["jingle", "lyrics", "song", "poem", "poetry", "naat"],
  },
  {
    id: "audio-transcript-cleanup",
    name: "Transcript Cleaner & Polisher",
    category: "Audio & Voice",
    description: "Removes filler words, fixes punctuation, and groups speakers cleanly.",
    inputHint: "Paste raw transcribed audio text",
    examplePrompt: "Clean up filler words and format speaker turns in this interview transcript.",
    creditCost: 2,
    systemPromptAddon: "Preserve exact meaning and speaker attribution while removing ums/ahs and fixing punctuation and paragraph breaks.",
    keywords: ["clean transcript", "transcribe cleanup", "speaker format"],
  },

  // 15. Documents & Files (5)
  {
    id: "doc-cv-builder",
    name: "Interactive CV & Resume Builder",
    category: "Documents & Files",
    description: "Instant in-browser resume builder with live preview, copy, and PDF print.",
    inputHint: "Enter name, role, summary, skills, and experience",
    examplePrompt: "Open CV Builder",
    creditCost: 0,
    executionMode: "local_utility",
    localTab: "cv",
    systemPromptAddon: "Help craft crisp ATS-friendly CV bullets and summaries.",
    keywords: ["cv", "resume", "cv builder", "biodata"],
  },
  {
    id: "doc-pdf-summary",
    name: "Document & PDF Analyzer",
    category: "Documents & Files",
    description: "Extracts key clauses, summaries, tables, and answers from uploaded files.",
    inputHint: "Attach a PDF, DOCX, TXT, or CSV file with your question",
    examplePrompt: "Summarize the key obligations and deadlines in the attached document.",
    creditCost: 3,
    systemPromptAddon: "Cite exact sections/details present in the attached document only. Flag missing or unclear clauses honestly.",
    keywords: ["pdf", "docx", "document summary", "read file", "analyze file"],
  },
  {
    id: "doc-cover-letter",
    name: "Tailored Cover Letter",
    category: "Documents & Files",
    description: "Matches your experience tightly to a job description without robotic clichés.",
    inputHint: "Job description + 3 highlights from your background",
    examplePrompt: "Write a concise cover letter for a Frontend Engineer role matching React/TS skills.",
    creditCost: 3,
    systemPromptAddon: "Keep it under 300 words, specific to the company's role, quantified where possible, and free of empty buzzwords.",
    keywords: ["cover letter", "job application", "motivation letter"],
  },
  {
    id: "doc-sop",
    name: "SOP & Process Manual",
    category: "Documents & Files",
    description: "Writes clear Standard Operating Procedures with roles, checks, and edge cases.",
    inputHint: "Process name, team size, and quality requirements",
    examplePrompt: "Write an SOP for handling e-commerce customer returns and refunds.",
    creditCost: 3,
    systemPromptAddon: "Structure into Purpose, Scope, Roles, Numbered Steps, Quality Checks, Exceptions, and Escalation Path.",
    keywords: ["sop", "manual", "handbook", "playbook", "procedure"],
  },
  {
    id: "doc-contract-explainer",
    name: "Contract Plain-Language Check",
    category: "Documents & Files",
    description: "Explains dense agreements in plain language and highlights questions to review.",
    inputHint: "Paste contract clauses (non-legal-advice summary)",
    examplePrompt: "Explain these freelance payment and IP clauses in plain English.",
    creditCost: 3,
    systemPromptAddon: "Summarize obligations, payment terms, termination, and IP clearly. Always include a brief note that this is informational, not legal advice.",
    keywords: ["contract", "agreement", "clause", "nda", "terms"],
  },

  // 16. Design & Branding (5)
  {
    id: "design-brand-kit",
    name: "Brand Identity Starter Kit",
    category: "Design & Branding",
    description: "Defines brand voice, color palette hex codes, typography pairing, and taglines.",
    inputHint: "Business name, industry, and desired personality",
    examplePrompt: "Create a complete brand kit for a calm minimalist skincare line.",
    creditCost: 3,
    systemPromptAddon: "Deliver Positioning, Voice Traits (do/don't), Color Palette with hex codes & contrast roles, Google Font Pairings, and 5 crisp Taglines.",
    keywords: ["brand kit", "color palette", "brand voice", "typography", "branding"],
  },
  {
    id: "design-ui-wireframe",
    name: "UI/UX Screen Wireframe Plan",
    category: "Design & Branding",
    description: "Maps layout hierarchy, user flow, microcopy, and empty/error states for any screen.",
    inputHint: "App type, screen goal, and platform (web/mobile)",
    examplePrompt: "Design the layout, hierarchy, and microcopy for a mobile checkout screen.",
    creditCost: 3,
    systemPromptAddon: "Outline clear visual hierarchy, component inventory, spacing rules, accessibility checks, and loading/empty/error state copy.",
    keywords: ["ui", "ux", "wireframe", "layout", "screen design"],
  },
  {
    id: "design-tailwind-ui",
    name: "Tailwind Component Builder",
    category: "Design & Branding",
    description: "Writes accessible, responsive React + Tailwind CSS components ready to drop in.",
    inputHint: "Component name, states, dark mode needs, and interactions",
    examplePrompt: "Build a clean responsive pricing card grid in React and Tailwind CSS.",
    creditCost: 3,
    systemPromptAddon: "Write clean semantic HTML, full dark mode support, keyboard accessibility, responsive breakpoints, and zero unnecessary dependencies.",
    keywords: ["tailwind", "ui component", "css", "frontend design"],
  },
  {
    id: "design-naming",
    name: "Brand & Domain Name Lab",
    category: "Design & Branding",
    description: "Generates memorable, pronounceable product, channel, and startup name ideas.",
    inputHint: "Niche, audience vibe, and preferred language/style",
    examplePrompt: "Suggest 15 modern brand names for a fast local grocery delivery service.",
    creditCost: 2,
    systemPromptAddon: "Group names by style (short invented, descriptive, metaphor, local heritage) and include a brief rationale per standout name.",
    keywords: ["brand name", "business name", "domain name", "naming"],
  },

  // 17. Social Media (5)
  {
    id: "social-instagram",
    name: "Instagram Caption & Carousel",
    category: "Social Media",
    description: "Crafts carousel slide text, engaging captions, saves-worthy tips, and hashtags.",
    inputHint: "Topic, post format (carousel/single/reel), and tone",
    examplePrompt: "Write a 7-slide Instagram carousel about 5 ways to stay focused while studying.",
    creditCost: 2,
    systemPromptAddon: "Slide 1 must hook immediately; keep every slide punchy and scannable; end with a natural save/share CTA and focused relevant hashtags.",
    keywords: ["instagram", "carousel", "caption", "hashtags"],
  },
  {
    id: "social-linkedin",
    name: "LinkedIn Thought Leadership",
    category: "Social Media",
    description: "Writes crisp, authentic LinkedIn posts built around real lessons and stories.",
    inputHint: "Key insight, story, and target audience",
    examplePrompt: "Write a grounded LinkedIn post about shipping fast without sacrificing quality.",
    creditCost: 2,
    systemPromptAddon: "Avoid cringe hype clichés. Open with a sharp first line, use short airy paragraphs, share concrete detail, and close with an honest question.",
    keywords: ["linkedin", "thought leadership", "career post"],
  },
  {
    id: "social-x-thread",
    name: "X / Twitter Thread Crafter",
    category: "Social Media",
    description: "Turns articles or notes into tight, punchy threads with strong opening hooks.",
    inputHint: "Topic or draft + thread length (5–10 posts)",
    examplePrompt: "Turn these productivity notes into a tight 6-post thread.",
    creditCost: 2,
    systemPromptAddon: "Keep every post under 270 characters, numbered clearly, with each post earning the scroll to the next.",
    keywords: ["twitter", "thread", "x thread"],
  },
  {
    id: "social-calendar",
    name: "30-Day Content Calendar",
    category: "Social Media",
    description: "Maps a balanced monthly posting schedule across formats and content pillars.",
    inputHint: "Brand/channel niche, platforms, and posts per week",
    examplePrompt: "Build a 30-day content calendar for a local gym on Instagram and TikTok.",
    creditCost: 4,
    systemPromptAddon: "Deliver a clean table covering Day/Week, Pillar, Format, Hook Idea, and Goal (Reach/Trust/Sales).",
    keywords: ["content calendar", "posting plan", "30 day content"],
  },
  {
    id: "social-bio",
    name: "Bio & Profile Optimizer",
    category: "Social Media",
    description: "Writes sharp bios for Instagram, LinkedIn, YouTube, TikTok, and X.",
    inputHint: "Who you are, who you help, and desired action",
    examplePrompt: "Write 5 crisp Instagram bios for a Pakistani home-bakery business.",
    creditCost: 1,
    systemPromptAddon: "Respect platform character limits, emphasize clear value over fluff, and give 5 distinct tone options.",
    keywords: ["bio", "profile bio", "about section"],
  },

  // 18. Planning & Strategy (5)
  {
    id: "plan-project-roadmap",
    name: "Project Milestone Roadmap",
    category: "Planning & Strategy",
    description: "Breaks big launches into phased milestones, dependencies, and risk buffers.",
    inputHint: "Project goal, deadline, and team size",
    examplePrompt: "Create a 6-week roadmap to launch an MVP mobile shopping app.",
    creditCost: 3,
    systemPromptAddon: "Structure by Week/Phase with Deliverables, Owner Role, Dependencies, Success Criteria, and Risk Buffer.",
    keywords: ["roadmap", "project plan", "milestones", "launch plan"],
  },
  {
    id: "plan-travel",
    name: "Smart Travel Itinerary",
    category: "Planning & Strategy",
    description: "Builds day-by-day trip plans with neighborhoods, pacing, and Google Maps links.",
    inputHint: "Destination, days, budget style, and interests",
    examplePrompt: "Plan a relaxed 4-day trip to Skardu with daily stops and packing tips.",
    creditCost: 3,
    systemPromptAddon: "Group spots geographically per day to avoid wasted transit, include Google Maps search links for named places, and mark cost/timing notes as estimates.",
    keywords: ["travel", "itinerary", "trip plan", "vacation"],
  },
  {
    id: "plan-fitness",
    name: "Workout & Fitness Planner",
    category: "Planning & Strategy",
    description: "Creates safe weekly home or gym splits tailored to goal, days, and equipment.",
    inputHint: "Goal, days/week, equipment, and any limitations",
    examplePrompt: "Build a 4-day dumbbell home workout plan for beginners.",
    creditCost: 2,
    systemPromptAddon: "Include warm-up, sets/reps, progression rules, rest days, and a brief note to adapt/stop for pain or consult a clinician for medical concerns.",
    keywords: ["workout", "fitness", "gym plan", "exercise plan"],
  },
  {
    id: "plan-meal",
    name: "Meal & Recipe Planner",
    category: "Planning & Strategy",
    description: "Generates practical weekly meal plans, halal recipes, and grouped grocery lists.",
    inputHint: "Cuisine preferences, dietary goals, servings, and budget",
    examplePrompt: "Create a 5-day budget-friendly Pakistani high-protein dinner plan with grocery list.",
    creditCost: 2,
    systemPromptAddon: "Give exact realistic quantities, simple cooking steps, and a categorized shopping list at the end.",
    keywords: ["meal plan", "recipe", "grocery list", "diet plan", "karahi"],
  },
  {
    id: "plan-event",
    name: "Event & Budget Checklist",
    category: "Planning & Strategy",
    description: "Organizes weddings, workshops, or launches with timelines and budget splits.",
    inputHint: "Event type, guest count, date window, and budget",
    examplePrompt: "Build a checklist and budget split for a 150-guest tech meetup.",
    creditCost: 3,
    systemPromptAddon: "Break down T-minus milestones, vendor checklist, percentage budget allocation (flagged as estimates), and contingency day-of sheet.",
    keywords: ["event plan", "wedding plan", "budget checklist", "meetup"],
  },

  // 19. Automation & Workflows (5)
  {
    id: "auto-workflow-builder",
    name: "Multi-Step Workflow Designer",
    category: "Automation & Workflows",
    description: "Turns repeatable tasks into step-by-step workflows with triggers and checks.",
    inputHint: "Manual process you want automated and tools involved",
    examplePrompt: "Design an automated workflow to log new leads, tag them, and draft a reply.",
    creditCost: 3,
    systemPromptAddon: "Specify Trigger, Steps, Decision Branches, Human Confirmation Gates before external/destructive actions, and Failure Handling.",
    keywords: ["workflow", "automation", "pipeline", "process automation"],
  },
  {
    id: "auto-webhook-spec",
    name: "Webhook & API Integrator",
    category: "Automation & Workflows",
    description: "Writes safe webhook handlers, retry logic, HMAC verification, and idempotency keys.",
    inputHint: "Source service, event type, and target stack",
    examplePrompt: "Write a Node.js webhook handler with signature verification and idempotent retries.",
    creditCost: 4,
    systemPromptAddon: "Include signature check, idempotency deduplication, bounded retry/backoff, safe logging without secrets, and 2xx fast-ack guidance.",
    keywords: ["webhook", "api integration", "zapier", "make", "n8n"],
  },
  {
    id: "auto-cron-script",
    name: "Cron & Scheduled Task Script",
    category: "Automation & Workflows",
    description: "Creates cron expressions and resilient scheduled backup/report scripts.",
    inputHint: "Schedule cadence, timezone, and job action",
    examplePrompt: "Write a cron schedule for every weekday at 9am PKT plus a health-check script.",
    creditCost: 2,
    systemPromptAddon: "Explain the cron expression plainly, account for timezone/UTC, and include failure alerts and safe exit codes.",
    keywords: ["cron", "scheduled task", "automation script", "batch job"],
  },
  {
    id: "auto-qa-checklist",
    name: "QA & Release Checklist",
    category: "Automation & Workflows",
    description: "Generates pre-launch testing matrices covering UI, auth, APIs, and rollbacks.",
    inputHint: "App type, critical user flows, and deployment target",
    examplePrompt: "Build a release QA checklist for deploying a React + Cloudflare Pages app.",
    creditCost: 2,
    systemPromptAddon: "Group by Smoke Tests, Auth/Security, Data Integrity, Mobile/Accessibility, Performance, and Rollback Plan.",
    keywords: ["qa checklist", "release checklist", "deployment checklist", "testing"],
  },
  {
    id: "auto-bot-logic",
    name: "Support Macro & FAQ Flow",
    category: "Automation & Workflows",
    description: "Designs polite customer-support routing trees, macros, and escalation rules.",
    inputHint: "Product type, top 5 support issues, and escalation policy",
    examplePrompt: "Design an automated support FAQ flow for an online clothing store.",
    creditCost: 2,
    systemPromptAddon: "Draft warm concise replies per intent, clear escalation triggers for edge cases, and zero dead-end loops.",
    keywords: ["support flow", "faq bot", "macros", "customer support"],
  },
];

export const OMNI_BRAIN_TOOLS: readonly OmniBrainTool[] = RAW_TOOLS.map((t) => ({
  ...t,
  executionMode: t.executionMode ?? "chat",
}));

export const OMNI_BRAIN_CATEGORIES: readonly OmniToolCategory[] = [
  "Writing",
  "Research",
  "Coding",
  "Data & Analytics",
  "Math & Calculators",
  "Business",
  "Marketing",
  "Education & Study",
  "Translation & Languages",
  "Productivity",
  "Image Generation",
  "Image Editing",
  "Video Creation & Editing",
  "Audio & Voice",
  "Documents & Files",
  "Design & Branding",
  "Social Media",
  "Planning & Strategy",
  "Automation & Workflows",
] as const;

export interface OmniBrainStats {
  totalTools: number;
  categoryCount: number;
  byCategory: Record<string, number>;
  byExecutionMode: Record<OmniToolExecutionMode, number>;
}

export function getOmniBrainStats(): OmniBrainStats {
  const byCategory: Record<string, number> = {};
  const byExecutionMode: Record<OmniToolExecutionMode, number> = {
    chat: 0,
    image_create: 0,
    image_edit: 0,
    video_studio: 0,
    tts: 0,
    local_utility: 0,
  };
  for (const tool of OMNI_BRAIN_TOOLS) {
    byCategory[tool.category] = (byCategory[tool.category] ?? 0) + 1;
    byExecutionMode[tool.executionMode] = (byExecutionMode[tool.executionMode] ?? 0) + 1;
  }
  return {
    totalTools: OMNI_BRAIN_TOOLS.length,
    categoryCount: Object.keys(byCategory).length,
    byCategory,
    byExecutionMode,
  };
}

export function getToolById(id?: string | null): OmniBrainTool | undefined {
  if (!id) return undefined;
  return OMNI_BRAIN_TOOLS.find((t) => t.id === id);
}

export function searchOmniBrainTools(
  query = "",
  category: OmniToolCategory | "All" = "All"
): OmniBrainTool[] {
  const q = query.trim().toLowerCase();
  return OMNI_BRAIN_TOOLS.filter((tool) => {
    if (category !== "All" && tool.category !== category) return false;
    if (!q) return true;
    return (
      tool.name.toLowerCase().includes(q) ||
      tool.category.toLowerCase().includes(q) ||
      tool.description.toLowerCase().includes(q) ||
      tool.inputHint.toLowerCase().includes(q) ||
      tool.keywords.some((k) => k.toLowerCase().includes(q))
    );
  });
}

export function matchToolByIntent(
  prompt: string,
  hasImageAttachment = false,
  hasVideoAttachment = false
): OmniBrainTool | null {
  const raw = (prompt || "").trim().toLowerCase();
  if (!raw) return null;

  if (
    hasVideoAttachment &&
    /\b(edit|trim|cut|filter|overlay|text|blur|replace|remove|background|export|color)\b/.test(raw)
  ) {
    return getToolById("vid-studio-bg") ?? null;
  }
  if (
    hasImageAttachment &&
    /\b(background|remove\s+bg|replace\s+bg|hatao|badlo)\b/.test(raw)
  ) {
    return getToolById("img-edit-bg") ?? null;
  }

  let bestTool: OmniBrainTool | null = null;
  let bestScore = 0;

  for (const tool of OMNI_BRAIN_TOOLS) {
    let score = 0;
    for (const kw of tool.keywords) {
      const k = kw.toLowerCase();
      if (raw.includes(k)) {
        score += k.includes(" ") ? 4 : 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestTool = tool;
    }
  }

  return bestScore >= 2 ? bestTool : null;
}

export function buildToolPromptAddon(tool?: OmniBrainTool | null): string {
  if (!tool) return "";
  return `ACTIVE OMNI BRAIN TOOL: ${tool.name} (${tool.category})\nTool objective: ${tool.description}\nInstructions: ${tool.systemPromptAddon}\nLength override (ChatGPT-like DEFAULT SHORT): Answer directly in 1–3 short sentences (simple = 1–2 lines, normal = max ~80–120 words, max 3–5 short bullets only if helpful). No forced headings, no intro/conclusion/filler/extra summary. Expand longer ONLY if the user explicitly asks for detail, full notes, chapter, or step-by-step (or if the task truly requires code, an essay, a requested list, or essential math steps).\n${OMNI_EPISTEMIC_POLICY_COMPACT}`;
}
