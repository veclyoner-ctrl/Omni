import React, { useMemo, useState } from "react";
import {
  Copy,
  Check,
  ExternalLink,
  Printer,
  ArrowUpRight,
  Search,
  Sparkles,
  Film,
  Image as ImageIcon,
  Volume2,
  Calculator, PenLine, GraduationCap, Briefcase, Code, HeartPulse, Wallet, Scale, MapPin, MessageCircle, Palette, Database, ShieldCheck, CalendarCheck, Languages, Megaphone, ShoppingBag, ChefHat, Video, Percent, BadgePercent, FileText, Zap,
} from "lucide-react";
import {
  OMNI_BRAIN_CATEGORIES,
  getOmniBrainStats,
  searchOmniBrainTools,
  type OmniBrainTool,
  type OmniToolCategory,
} from "../utils/omniBrain";
import { VideoStudio } from "./VideoStudio";
import OmniWorkBrainPanel from "./OmniWorkBrainPanel";
import type { StreamAllowanceSnapshot } from "../utils/chatStream";
import {
  calculateLossRecovery,
  formatPercentNumber,
  type RecoveryMode,
} from "../utils/sequentialPercent"; import { buildWaLink, isValidWaPhone } from "../utils/whatsapp";

const CATEGORY_ICONS: Record<string, React.ElementType> = { "Writing": PenLine, "Education & Study": GraduationCap, "Business": Briefcase, "Coding": Code, "Planning & Strategy": HeartPulse, "Math & Calculators": Calculator, "Documents & Files": Scale, "Research": Search, "Social Media": MessageCircle, "Image Generation": ImageIcon, "Data & Analytics": Database, "Automation & Workflows": ShieldCheck, "Productivity": CalendarCheck, "Translation & Languages": Languages, "Marketing": Megaphone, "Image Editing": ShoppingBag, "Audio & Voice": Volume2, "Video Creation & Editing": Film, "Design & Branding": Palette }; const CATEGORY_TONES: Record<string, string> = { "Writing": "bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300", "Education & Study": "bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300", "Business": "bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300", "Coding": "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300", "Planning & Strategy": "bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300", "Math & Calculators": "bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300", "Documents & Files": "bg-slate-200 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300", "Research": "bg-teal-100 text-teal-600 dark:bg-teal-500/15 dark:text-teal-300", "Social Media": "bg-pink-100 text-pink-600 dark:bg-pink-500/15 dark:text-pink-300", "Image Generation": "bg-fuchsia-100 text-fuchsia-600 dark:bg-fuchsia-500/15 dark:text-fuchsia-300", "Data & Analytics": "bg-cyan-100 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-300", "Automation & Workflows": "bg-green-100 text-green-600 dark:bg-green-500/15 dark:text-green-300", "Productivity": "bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300", "Translation & Languages": "bg-lime-100 text-lime-700 dark:bg-lime-500/15 dark:text-lime-300", "Marketing": "bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300", "Image Editing": "bg-blue-100 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300", "Audio & Voice": "bg-yellow-100 text-yellow-700 dark:bg-yellow-500/15 dark:text-yellow-300", "Video Creation & Editing": "bg-purple-100 text-purple-600 dark:bg-purple-500/15 dark:text-purple-300", "Design & Branding": "bg-fuchsia-100 text-fuchsia-600 dark:bg-fuchsia-500/15 dark:text-fuchsia-300" };  interface SmartToolsViewProps {
  onAskOmni: (prompt: string) => void;
  onSelectBrainTool?: (tool: OmniBrainTool) => void;
  onOpenImages?: () => void;
  initialTab?: ToolId;
  idToken: string | null;
  onAllowanceUpdated?: (snapshot: StreamAllowanceSnapshot) => void;
  initialVideoPrompt?: string | null;
  onVideoPromptHandled?: () => void;
}

type ToolId =
  | "brain"
  | "video"
  | "bmi"
  | "zakat"
  | "percentage"
  | "discount"
  | "units"
  | "whatsapp"
  | "cv"
  | "ai";

export function SmartToolsView({
  onAskOmni,
  onSelectBrainTool,
  onOpenImages,
  initialTab = "brain",
  idToken,
  onAllowanceUpdated,
  initialVideoPrompt,
  onVideoPromptHandled,
}: SmartToolsViewProps) {
  const [active, setActive] = useState<ToolId>(() => initialTab !== "brain" ? initialTab : ((typeof localStorage !== "undefined" && localStorage.getItem("omni-smart-tab")) as ToolId) || initialTab);
  const [copied, setCopied] = useState(false);
  const [brainQuery, setBrainQuery] = useState("");
  const [brainCategory, setBrainCategory] = useState<OmniToolCategory | "All">("All");

  const brainStats = useMemo(() => getOmniBrainStats(), []);
  const filteredBrainTools = useMemo(
    () => searchOmniBrainTools(brainQuery, brainCategory),
    [brainQuery, brainCategory]
  );

  React.useEffect(() => {
    if (initialTab !== "brain") setActive(initialTab);
  }, [initialTab]);

  // BMI
  const [weightKg, setWeightKg] = useState("70");
  const [heightCm, setHeightCm] = useState("175");

  // Zakat
  const [cash, setCash] = useState("0");
  const [goldValue, setGoldValue] = useState("0");
  const [silverValue, setSilverValue] = useState("0");
  const [investments, setInvestments] = useState("0");
  const [liabilities, setLiabilities] = useState("0");
  const [nisab, setNisab] = useState("180000");

  // Percentage
  const [pctPart, setPctPart] = useState("25");
  const [pctWhole, setPctWhole] = useState("200");

  // Loss & Recovery (sequential percentages, explicit base, separate P variable)
  const [lrStart, setLrStart] = useState("100");
  const [lrLossPct, setLrLossPct] = useState("10");
  const [lrRecoveryPct, setLrRecoveryPct] = useState("5");
  const [lrMode, setLrMode] = useState<RecoveryMode>("of_previous_loss");

  // Discount
  const [origPrice, setOrigPrice] = useState("5000");
  const [discPct, setDiscPct] = useState("20");

  // Tola / Marla converter
  const [tolaVal, setTolaVal] = useState("1");
  const [marlaVal, setMarlaVal] = useState("5");

  // WhatsApp link
  const [waPhone, setWaPhone] = useState("923001234567");
  const [waText, setWaText] = useState("Assalam o Alaikum, I'd like to connect.");

  // CV builder
  const [cvName, setCvName] = useState("Your Name");
  const [cvTitle, setCvTitle] = useState("Software Developer");
  const [cvContact, setCvContact] = useState("you@gmail.com · +92 300 0000000");
  const [cvSummary, setCvSummary] = useState("Results-driven professional passionate about building clean, practical products.");
  const [cvSkills, setCvSkills] = useState("TypeScript, React, Node.js, Design, Problem Solving");
  const [cvExp, setCvExp] = useState("2024–Present · Senior Builder · Delivered fast web applications.");

  React.useEffect(() => { try { localStorage.setItem("omni-smart-tab", active); } catch {} }, [active]); React.useEffect(() => { try { const s = JSON.parse(localStorage.getItem("omni-cv") || "{}"); if (s.name) setCvName(s.name); if (s.title) setCvTitle(s.title); if (s.contact) setCvContact(s.contact); if (s.summary) setCvSummary(s.summary); if (s.skills) setCvSkills(s.skills); if (s.exp) setCvExp(s.exp); } catch {} }, []); React.useEffect(() => { try { localStorage.setItem("omni-cv", JSON.stringify({ name: cvName, title: cvTitle, contact: cvContact, summary: cvSummary, skills: cvSkills, exp: cvExp })); } catch {} }, [cvName, cvTitle, cvContact, cvSummary, cvSkills, cvExp]); const copyText = async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const tabs: Array<{ id: ToolId; label: string; icon: React.ElementType }> = [
    { id: "brain", label: `Omni Brain (${brainStats.totalTools})`, icon: Sparkles },
    { id: "video", label: "Video Studio", icon: Video },
    { id: "bmi", label: "BMI", icon: HeartPulse },
    { id: "zakat", label: "Zakat", icon: Wallet },
    { id: "percentage", label: "Percentage", icon: Percent },
    { id: "discount", label: "Discount", icon: BadgePercent },
    { id: "units", label: "Tola / Marla", icon: Scale },
    { id: "whatsapp", label: "WhatsApp Link", icon: MessageCircle },
    { id: "cv", label: "CV Builder", icon: FileText },
    { id: "ai", label: "Quick Prompts", icon: Zap },
  ];

  const handleUseTool = (tool: OmniBrainTool) => {
    if (tool.executionMode === "local_utility" && tool.localTab) {
      setActive(tool.localTab as ToolId);
      return;
    }
    if (tool.executionMode === "video_studio") {
      setActive("video");
      return;
    }
    if ((tool.executionMode === "image_create" || tool.executionMode === "image_edit") && onOpenImages) { onOpenImages(); return; } if (onSelectBrainTool) {
      onSelectBrainTool(tool);
      return;
    }
    if ((tool.executionMode === "image_create" || tool.executionMode === "image_edit") && onOpenImages) {
      onOpenImages();
      return;
    }
    onAskOmni(tool.examplePrompt);
  };

  // Computations
  const w = parseFloat(weightKg) || 0;
  const hM = (parseFloat(heightCm) || 0) / 100;
  const bmi = hM > 0 ? w / (hM * hM) : 0;
  const bmiLabel =
    bmi <= 0
      ? "Enter values"
      : bmi < 18.5
      ? "Underweight"
      : bmi < 25
      ? "Normal weight"
      : bmi < 30
      ? "Overweight"
      : "Obese";

  const zakatNet =
    (parseFloat(cash) || 0) +
    (parseFloat(goldValue) || 0) +
    (parseFloat(silverValue) || 0) +
    (parseFloat(investments) || 0) -
    (parseFloat(liabilities) || 0);
  const nisabVal = parseFloat(nisab) || 0;
  const zakatDue = zakatNet >= nisabVal && zakatNet > 0 ? zakatNet * 0.025 : 0;

  const pctOfWhole = ((parseFloat(pctPart) || 0) / 100) * (parseFloat(pctWhole) || 0);
  const partAsPct =
    (parseFloat(pctWhole) || 0) > 0
      ? ((parseFloat(pctPart) || 0) / (parseFloat(pctWhole) || 0)) * 100
      : 0;

  const priceNum = parseFloat(origPrice) || 0;
  const discNum = parseFloat(discPct) || 0;
  const discClamped = Math.min(100, Math.max(0, discNum)); const priceClamped = Math.max(0, priceNum); const savedAmt = priceClamped * (discClamped / 100);
  const finalPrice = Math.max(0, priceClamped - savedAmt);

  const lossRecoveryResult = useMemo(
    () =>
      calculateLossRecovery({
        startValue: parseFloat(lrStart) || 0,
        lossRatePercent: parseFloat(lrLossPct) || 0,
        recoveryRatePercent: parseFloat(lrRecoveryPct) || 0,
        recoveryMode: lrMode,
      }),
    [lrStart, lrLossPct, lrRecoveryPct, lrMode]
  );
  const lossRecoveryContrast = useMemo(
    () =>
      calculateLossRecovery({
        startValue: parseFloat(lrStart) || 0,
        lossRatePercent: parseFloat(lrLossPct) || 0,
        recoveryRatePercent: parseFloat(lrRecoveryPct) || 0,
        recoveryMode: lrMode === "of_previous_loss" ? "of_current_value" : "of_previous_loss",
      }),
    [lrStart, lrLossPct, lrRecoveryPct, lrMode]
  );

  const tolaNum = parseFloat(tolaVal) || 0;
  const marlaNum = parseFloat(marlaVal) || 0;

  
  const waValid = isValidWaPhone(waPhone); const waUrl = buildWaLink(waPhone, waText);

  const aiShortcuts = [
    {
      title: "Recipe Generator",
      desc: "Quick halal recipes with ingredients and step-by-step instructions.",
      prompt: "Give me an easy, delicious Pakistani chicken karahi recipe with exact measurements.",
    },
    {
      title: "Workout Planner",
      desc: "Weekly home or gym workout plan tailored to your goal.",
      prompt: "Create a balanced 4-day home workout plan for strength and fat loss.",
    },
    {
      title: "Instant Translator",
      desc: "Translation between English, Urdu, Roman Urdu, and Arabic — review nuance for important text.",
      prompt: "Translate the following into natural Urdu and Roman Urdu: 'Keep moving forward with patience and focus.'",
    },
    {
      title: "Viral Video / Reel Script",
      desc: "Hooks, scene breakdowns, and 2D/3D animation prompts.",
      prompt: "Write a 30-second viral Instagram Reel script with a strong hook and 3D animated scene prompts about productivity.",
    },
    {
      title: "MCQ Practice Quiz",
      desc: "Interactive one-by-one 4-option quiz with instant score.",
      prompt: "Create a 5-question MCQ quiz on general science and world knowledge.",
    },
    {
      title: "Tilawat & Islamic Guidance",
      desc: "Quran verse lookups with Surah and Ayah references — cross-check with a Mushaf or primary source.",
      prompt: "Share Surah Al-Fatiha with Arabic text, Urdu translation, and English meaning.",
    },
  ];

  const inputClass =
    "w-full px-3.5 py-2.5 rounded-xl text-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 tabular-nums";
  const labelClass = "block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5";

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Omni Brain &amp; Smart Tools
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
              {brainStats.totalTools} live tools across {brainStats.categoryCount} categories — plus in-browser Video Studio and calculators.
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 pb-3 mb-5 border-b border-zinc-200 dark:border-zinc-800 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActive(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap transition-all cursor-pointer ${
                active === t.id
                  ? "bg-zinc-900 text-white disabled:opacity-40 disabled:cursor-not-allowed dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              {React.createElement(t.icon, { className: "w-3.5 h-3.5 shrink-0", "aria-hidden": true })}{t.label}
            </button>
          ))}
        </div>

        {/* Omni Brain 100-Tool Registry */}
        {active === "brain" && (
      
          <div className="space-y-4">
            <OmniWorkBrainPanel onAskOmni={onAskOmni} />
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={brainQuery}
                  onChange={(e) => setBrainQuery(e.target.value)}
                  placeholder="Search all 100 tools (e.g. SEO, logo, SQL, video, Zakat)..."
                  aria-label="Search Omni Brain tools"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
              <select
                value={brainCategory}
                onChange={(e) => setBrainCategory(e.target.value as OmniToolCategory | "All")}
                aria-label="Filter tools by category"
                className="px-3 py-2.5 rounded-xl text-sm border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
              >
                <option value="All">All categories ({brainStats.totalTools})</option>
                {OMNI_BRAIN_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat} ({brainStats.byCategory[cat] ?? 0})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <span>
                Showing <strong className="text-zinc-800 dark:text-zinc-200">{filteredBrainTools.length}</strong> of {brainStats.totalTools} tools
              </span>
              {(brainQuery || brainCategory !== "All") && (
                <button
                  type="button"
                  onClick={() => {
                    setBrainQuery("");
                    setBrainCategory("All");
                  }}
                  className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>

            {filteredBrainTools.length === 0 ? (
              <div className="py-12 text-center text-sm text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
                No tools matched &ldquo;{brainQuery}&rdquo;. Try another keyword or clear filters.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {filteredBrainTools.map((tool) => {
                  const ModeIcon = CATEGORY_ICONS[tool.category] ?? (
                    tool.executionMode === "video_studio"
                      ? Film
                      : tool.executionMode === "image_create" || tool.executionMode === "image_edit"
                      ? ImageIcon
                      : tool.executionMode === "tts"
                      ? Volume2
                      : tool.executionMode === "local_utility"
                      ? Calculator
                      : Sparkles);
                  return (
                    <div
                      key={tool.id}
                      className="group rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3 flex flex-col justify-between gap-2.5 transition-all hover:-translate-y-0.5 hover:shadow-md hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                            <span className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${CATEGORY_TONES[tool.category] ?? "bg-blue-100 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300"}`}><ModeIcon className="w-3.5 h-3.5" /></span>
                            <span className="truncate">{tool.category}</span>
                          </div>
                        </div>
                        <h3 className="text-[13px] leading-snug font-semibold text-zinc-900 dark:text-zinc-100 mt-2">
                          {tool.name}
                        </h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed line-clamp-3">
                          {tool.description}
                        </p>
                        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-2">
                          Input: {tool.inputHint}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUseTool(tool)}
                        className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white disabled:opacity-40 disabled:cursor-not-allowed dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        <span>
                          {tool.executionMode === "video_studio"
                            ? "Open Video Studio"
                            : tool.executionMode === "local_utility"
                            ? "Open calculator"
                            : "Use tool"}
                        </span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* In-Browser Video Studio */}
        {active === "video" && <VideoStudio authToken={idToken} isSignedIn onAllowanceUpdated={onAllowanceUpdated} initialPrompt={initialVideoPrompt} onAutoGenerateHandled={onVideoPromptHandled} />}

        {/* BMI */}
        {active === "bmi" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Weight (kg)</label>
                <input type="number" className={inputClass} value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Height (cm)</label>
                <input type="number" className={inputClass} value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
              </div>
            </div>
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Your BMI</div>
              <div className="text-4xl font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums mt-1">
                {bmi > 0 ? bmi.toFixed(1) : "—"}
              </div>
              <div className="text-sm font-medium text-blue-600 dark:text-blue-400 mt-1">
                {bmiLabel}
              </div>
            </div>
          </div>
        )}

        {/* Zakat */}
        {active === "zakat" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Cash & Bank Balance</label>
                <input type="number" className={inputClass} value={cash} onChange={(e) => setCash(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Gold Value</label>
                <input type="number" className={inputClass} value={goldValue} onChange={(e) => setGoldValue(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Silver Value</label>
                <input type="number" className={inputClass} value={silverValue} onChange={(e) => setSilverValue(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Investments / Business Stock</label>
                <input type="number" className={inputClass} value={investments} onChange={(e) => setInvestments(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Debts / Liabilities</label>
                <input type="number" className={inputClass} value={liabilities} onChange={(e) => setLiabilities(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Nisab Threshold (check current rate)</label>
                <input type="number" className={inputClass} value={nisab} onChange={(e) => setNisab(e.target.value)} />
              </div>
            </div>
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-1">
              <div className="text-sm text-zinc-600 dark:text-zinc-400 tabular-nums">
                Net Zakatable Wealth: <strong className="text-zinc-900 dark:text-zinc-100">{Math.max(0, zakatNet).toLocaleString()}</strong>
              </div>
              <div className="text-3xl font-semibold text-blue-600 dark:text-blue-400 tabular-nums pt-1">
                Zakat Due (2.5%): {zakatDue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {zakatNet >= nisabVal ? "Wealth meets or exceeds your entered nisab." : "Below entered nisab threshold (0 Zakat due)."}
              </p>
            </div>
          </div>
        )}

        {/* Percentage */}
        {active === "percentage" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Value (X)</label>
                <input type="number" className={inputClass} value={pctPart} onChange={(e) => setPctPart(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Total / Base (Y)</label>
                <input type="number" className={inputClass} value={pctWhole} onChange={(e) => setPctWhole(e.target.value)} />
              </div>
            </div>
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-4 tabular-nums">
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {pctPart}% of {pctWhole}
                </div>
                <div className="text-3xl font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                  {pctOfWhole.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  {pctPart} as % of {pctWhole}
                </div>
                <div className="text-3xl font-semibold text-blue-600 dark:text-blue-400 mt-1">
                  {partAsPct.toFixed(2)}%
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
              <div>
                <h3 className="text-[13px] leading-snug font-semibold text-zinc-900 dark:text-zinc-100">
                  Loss &amp; Recovery (Step-by-Step, Explicit Base)
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Previous loss (<code className="font-mono">P</code>) is kept as its own variable, separate from current value (<code className="font-mono">V1</code>) and recovery amount (<code className="font-mono">R</code>). Each step names the base its percentage applies to.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelClass}>Start Value (V0)</label>
                  <input type="number" className={inputClass} value={lrStart} onChange={(e) => setLrStart(e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Loss % (of V0)</label>
                  <input type="number" className={inputClass} value={lrLossPct} onChange={(e) => setLrLossPct(e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Recovery %</label>
                  <input type="number" className={inputClass} value={lrRecoveryPct} onChange={(e) => setLrRecoveryPct(e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Recovery % is OF</label>
                  <select
                    className={inputClass}
                    value={lrMode}
                    onChange={(e) => setLrMode(e.target.value as RecoveryMode)}
                  >
                    <option value="of_previous_loss">Previous loss (P)</option>
                    <option value="of_current_value">Current value (V1)</option>
                    <option value="of_original_value">Start value (V0)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Previous Loss (P)</div>
                  <div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {formatPercentNumber(lossRecoveryResult.previousLoss, 4)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">After Loss (V1)</div>
                  <div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {formatPercentNumber(lossRecoveryResult.valueAfterLoss, 4)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Recovery (R)</div>
                  <div className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    +{formatPercentNumber(lossRecoveryResult.recoveryAmount, 4)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Final Value (V2)</div>
                  <div className="text-lg font-semibold text-blue-600 dark:text-blue-400 mt-0.5">
                    {formatPercentNumber(lossRecoveryResult.finalValue, 4)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 col-span-2 sm:col-span-1">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Remaining Loss</div>
                  <div className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {formatPercentNumber(lossRecoveryResult.remainingLoss, 4)}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-xs text-left tabular-nums">
                  <thead className="bg-zinc-50 dark:bg-zinc-900/60 text-zinc-500 dark:text-zinc-400">
                    <tr>
                      <th className="px-3 py-2 font-medium">Step</th>
                      <th className="px-3 py-2 font-medium">Base</th>
                      <th className="px-3 py-2 font-medium">Rate</th>
                      <th className="px-3 py-2 font-medium">Amount</th>
                      <th className="px-3 py-2 font-medium">New Value</th>
                      <th className="px-3 py-2 font-medium">Remaining Loss</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200">
                    {lossRecoveryResult.steps.map((s) => (
                      <tr key={s.step}>
                        <td className="px-3 py-2">{s.step}. {s.label}</td>
                        <td className="px-3 py-2">{s.baseLabel} ({formatPercentNumber(s.baseValue, 4)})</td>
                        <td className="px-3 py-2">{s.ratePercent !== null ? `${formatPercentNumber(s.ratePercent, 2)}%` : "—"}</td>
                        <td className="px-3 py-2">{s.amount >= 0 ? `+${formatPercentNumber(s.amount, 4)}` : formatPercentNumber(s.amount, 4)}</td>
                        <td className="px-3 py-2 font-medium">{formatPercentNumber(s.newValue, 4)}</td>
                        <td className="px-3 py-2">{formatPercentNumber(s.remainingLoss, 4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                <p>
                  <strong className="text-zinc-700 dark:text-zinc-300">Alternative interpretation:</strong>{" "}
                  {lrMode === "of_previous_loss"
                    ? `If meant as ${lrRecoveryPct}% gain on current value V1 (${formatPercentNumber(lossRecoveryResult.valueAfterLoss, 4)}), R = ${formatPercentNumber(lossRecoveryContrast.recoveryAmount, 4)} and V2 = ${formatPercentNumber(lossRecoveryContrast.finalValue, 4)}.`
                    : `If meant as ${lrRecoveryPct}% of previous loss P (${formatPercentNumber(lossRecoveryResult.previousLoss, 4)}), R = ${formatPercentNumber(lossRecoveryContrast.recoveryAmount, 4)} and V2 = ${formatPercentNumber(lossRecoveryContrast.finalValue, 4)}.`}
                </p>
                <p>
                  <strong className="text-zinc-700 dark:text-zinc-300">Break-even check:</strong>{" "}
                  {lossRecoveryResult.breakEvenNote}
                </p>
                <p>
                  <strong className="text-zinc-700 dark:text-zinc-300">Conservation check:</strong>{" "}
                  {lossRecoveryResult.finalValue <= lossRecoveryResult.startValue
                    ? `V2 (${formatPercentNumber(lossRecoveryResult.finalValue, 4)}) + Remaining Loss (${formatPercentNumber(lossRecoveryResult.remainingLoss, 4)}) = ${formatPercentNumber(lossRecoveryResult.finalValue + lossRecoveryResult.remainingLoss, 4)} vs V0 (${formatPercentNumber(lossRecoveryResult.startValue, 4)}). `
                    : `V2 (${formatPercentNumber(lossRecoveryResult.finalValue, 4)}) exceeds V0 (${formatPercentNumber(lossRecoveryResult.startValue, 4)}) by +${formatPercentNumber(lossRecoveryResult.finalValue - lossRecoveryResult.startValue, 4)}. `}
                  {lossRecoveryResult.roundingNote}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Discount */}
        {active === "discount" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Original Price</label>
                <input type="number" className={inputClass} value={origPrice} onChange={(e) => setOrigPrice(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Discount (%)</label>
                <input type="number" className={inputClass} value={discPct} onChange={(e) => setDiscPct(e.target.value)} />
              </div>
            </div>
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 gap-4 tabular-nums">
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Final Price</div>
                <div className="text-3xl font-semibold text-zinc-900 dark:text-zinc-100 mt-1">
                  {finalPrice.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">You Save</div>
                <div className="text-3xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                  {savedAmt.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {discNum > 100 ? "Discount capped at 100% — more than 100% is not valid, final price never below 0. " : ""}For multiple sequential discounts (e.g., 10% then 5%), apply each step to the new reduced price — never add discount percentages together.
            </p>
          </div>
        )}

        {/* Tola / Marla Converter */}
        {active === "units" && (
          <div className="space-y-8">
            <div className="space-y-3">
              <h3 className="text-[13px] leading-snug font-semibold text-zinc-900 dark:text-zinc-100">
                Gold Weight (Tola)
              </h3>
              <div>
                <label className={labelClass}>Tola</label>
                <input type="number" className={inputClass} value={tolaVal} onChange={(e) => setTolaVal(e.target.value)} />
              </div>
              <div className="grid grid-cols-3 gap-3 text-sm tabular-nums pt-1">
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">Grams</div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {(tolaNum * 11.6638).toFixed(3)} g
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">Masha</div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {(tolaNum * 12).toFixed(2)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">Troy Oz</div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {(tolaNum * 0.375).toFixed(3)} oz
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-6 border-t border-zinc-200 dark:border-zinc-800">
              <h3 className="text-[13px] leading-snug font-semibold text-zinc-900 dark:text-zinc-100">
                Land Area (Marla — 272.25 sq ft standard)
              </h3>
              <div>
                <label className={labelClass}>Marla</label>
                <input type="number" className={inputClass} value={marlaVal} onChange={(e) => setMarlaVal(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm tabular-nums pt-1">
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">Sq Feet</div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {(marlaNum * 272.25).toFixed(1)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">Sq Yards (Gaz)</div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {(marlaNum * 30.25).toFixed(2)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">Kanal</div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {(marlaNum / 20).toFixed(3)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div className="text-xs text-zinc-500">Sq Meters</div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                    {(marlaNum * 25.2929).toFixed(2)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* WhatsApp Link */}
        {active === "whatsapp" && (
          <div className="space-y-4">
            <div>
              <label className={labelClass}>Phone number (0300… or +92 300… — local numbers auto-convert to 92)</label>
              <input type="text" className={inputClass} value={waPhone} onChange={(e) => setWaPhone(e.target.value)} placeholder="923001234567" />
            </div>
            <div>
              <label className={labelClass}>Pre-filled message</label>
              <textarea rows={3} className={inputClass} value={waText} onChange={(e) => setWaText(e.target.value)} />
            </div>
            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs font-mono break-all text-zinc-700 dark:text-zinc-300">
              {waValid ? waUrl : "Enter a valid phone number (e.g. 0300 1234567 or +92 300 1234567) to generate a WhatsApp link."}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!waValid} onClick={() => copyText(waUrl)} data-wa-disabled={!waValid}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-zinc-900 text-white disabled:opacity-40 disabled:cursor-not-allowed dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? "Copied" : "Copy link"}</span>
              </button>
              <a
                href={waValid ? waUrl : "#"} aria-disabled={!waValid} onClick={(e) => { if (!waValid) e.preventDefault(); }}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 aria-disabled:opacity-40 aria-disabled:cursor-not-allowed"
              >
                <span>Open WhatsApp</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>
        )}

        {/* CV Builder */}
        {active === "cv" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={labelClass}>Full Name</label>
                <input className={inputClass} value={cvName} onChange={(e) => setCvName(e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Title</label>
                <input className={inputClass} value={cvTitle} onChange={(e) => setCvTitle(e.target.value)} />
              </div>
            </div>
            <div>
              <label className={labelClass}>Contact</label>
              <input className={inputClass} value={cvContact} onChange={(e) => setCvContact(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Summary</label>
              <textarea rows={2} className={inputClass} value={cvSummary} onChange={(e) => setCvSummary(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Skills</label>
              <input className={inputClass} value={cvSkills} onChange={(e) => setCvSkills(e.target.value)} />
            </div>
            <div>
              <label className={labelClass}>Experience</label>
              <textarea rows={3} className={inputClass} value={cvExp} onChange={(e) => setCvExp(e.target.value)} />
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-3">
              <div>
                <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">{cvName}</h2>
                <p className="text-sm text-blue-600 dark:text-blue-400">{cvTitle}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{cvContact}</p>
              </div>
              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div className="text-xs font-semibold text-zinc-500">Summary</div>
                <p className="text-sm text-zinc-700 dark:text-zinc-300 mt-1">{cvSummary}</p>
              </div>
              <div>
                <div className="text-xs font-semibold text-zinc-500">Skills</div>
                <p className="text-sm text-zinc-700 dark:text-zinc-300 mt-1">{cvSkills}</p>
              </div>
              <div>
                <div className="text-xs font-semibold text-zinc-500">Experience</div>
                <p className="text-sm text-zinc-700 dark:text-zinc-300 mt-1 whitespace-pre-line">{cvExp}</p>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-zinc-900 text-white disabled:opacity-40 disabled:cursor-not-allowed dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  copyText(`${cvName}\n${cvTitle}\n${cvContact}\n\nSummary:\n${cvSummary}\n\nSkills:\n${cvSkills}\n\nExperience:\n${cvExp}`)
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? "Copied" : "Copy CV"}</span>
              </button>
            </div>
          </div>
        )}

        {/* More AI Helpers */}
        {active === "ai" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {aiShortcuts.map((s) => (
              <button
                key={s.title}
                type="button"
                onClick={() => onAskOmni(s.prompt)}
                className="text-left p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {s.title}
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-zinc-400 group-hover:text-blue-600 transition-colors" />
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  {s.desc}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
