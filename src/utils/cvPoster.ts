export interface CvExperience {
  title?: string;
  company?: string;
  dates?: string;
  details: string[];
}

export interface CvEducation {
  degree?: string;
  institution?: string;
  dates?: string;
  details: string[];
}

export interface CvPhotoCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CvProfile {
  name?: string;
  title?: string;
  email?: string;
  phone?: string;
  location?: string;
  website?: string;
  summary?: string;
  skills: string[];
  experience: CvExperience[];
  education: CvEducation[];
  certifications: string[];
  photoCrop?: CvPhotoCrop;
}

const CV_TERMS = /\b(?:cv|resume|résumé|curriculum\s+vitae|سی\s*وی|ریزیومے)\b/i;
const PROFILE_VISUAL_TERMS =
  /\b(?:poster|card|image|picture|photo|visual|design|graphic|flyer|profile\s+pic(?:ture)?)\b|پوسٹر|تصویر/i;
const CREATE_TERMS =
  /\b(?:make|create|generate|design|render|prepare|banao|bnao|banado|bana\s*(?:kar|ke)?\s*do|banwao|tayyar\s*karo|chahiye|want|need|please|mujhe|mujha|meri|mera)\b/i;

export function isProfilePicRequest(text: string): boolean { return /profile pic|profile picture|display picture|\bdp\b|avatar/i.test(text || ""); } export function isCvPosterRequest(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed || /\b(?:do\s+not|don't|dont|never)\s+(?:make|create|generate|design)\b/i.test(trimmed)) {
    return false;
  }
  if (isProfilePicRequest(trimmed) && !CV_TERMS.test(trimmed)) return false; if (CV_TERMS.test(trimmed)) {
    if (/\b(?:what|why|how|explain|describe|meaning)\b/i.test(trimmed) && !CREATE_TERMS.test(trimmed)) {
      return false;
    }
    return PROFILE_VISUAL_TERMS.test(trimmed) &&
      (CREATE_TERMS.test(trimmed) || /\b(?:poster|card)\b|پوسٹر/i.test(trimmed));
  }
  return /\bprofile\b/i.test(trimmed) &&
    PROFILE_VISUAL_TERMS.test(trimmed) &&
    (CREATE_TERMS.test(trimmed) || /\bprofessional\s+(?:profile\s+)?(?:poster|card)\b/i.test(trimmed));
}

function readString(value: unknown, maxLength = 2_000): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text ? text.slice(0, maxLength) : undefined;
}

function readStringArray(value: unknown, maxItems = 30): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => readString(item, 1_000))
    .filter((item): item is string => Boolean(item))
    .slice(0, maxItems);
}

function readEntries<T extends CvExperience | CvEducation>(
  value: unknown,
  kind: "experience" | "education",
): T[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 8).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    const result =
      kind === "experience"
        ? {
            title: readString(entry.title, 500),
            company: readString(entry.company, 500),
            dates: readString(entry.dates, 250),
            details: readStringArray(entry.details, 12),
          }
        : {
            degree: readString(entry.degree, 500),
            institution: readString(entry.institution, 500),
            dates: readString(entry.dates, 250),
            details: readStringArray(entry.details, 8),
          };
    return Object.values(result).some((field) =>
      Array.isArray(field) ? field.length > 0 : Boolean(field),
    )
      ? [result as T]
      : [];
  });
}

function readPhotoCrop(value: unknown): CvPhotoCrop | undefined {
  if (!value || typeof value !== "object") return undefined;
  const crop = value as Record<string, unknown>;
  const x = Number(crop.x);
  const y = Number(crop.y);
  const width = Number(crop.width);
  const height = Number(crop.height);
  if (
    ![x, y, width, height].every(Number.isFinite) ||
    x < 0 ||
    y < 0 ||
    width <= 0 ||
    height <= 0 ||
    x + width > 1 ||
    y + height > 1
  ) {
    return undefined;
  }
  return { x, y, width, height };
}

export function parseCvProfile(value: unknown): CvProfile | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  return {
    name: readString(data.name, 250),
    title: readString(data.title, 350),
    email: readString(data.email, 320),
    phone: readString(data.phone, 120),
    location: readString(data.location, 300),
    website: readString(data.website, 300),
    summary: readString(data.summary),
    skills: readStringArray(data.skills),
    experience: readEntries<CvExperience>(data.experience, "experience"),
    education: readEntries<CvEducation>(data.education, "education"),
    certifications: readStringArray(data.certifications, 20),
    photoCrop: readPhotoCrop(data.photoCrop),
  };
}

function labeledValue(prompt: string, labels: string): string | undefined {
  const nextLabel =
    "(?:full\\s+name|name|professional\\s+title|job\\s+title|title|profession|email|e-mail|phone|mobile|telephone|contact|location|address|city|website|portfolio|linkedin|url|summary|about|profile\\s+summary|objective|skills?|technical\\s+skills|experience|work\\s+experience|employment|education|certifications?)";
  const match = prompt.match(
    new RegExp(
      `(?:^|[\\n;,|.]|\\s)(?:\\s*)(?:${labels})\\s*:\\s*(.*?)(?=\\s*[\\n;]|[,|]\\s*${nextLabel}\\s*:|\\.\\s*${nextLabel}\\s*:|\\s+${nextLabel}\\s*:|$)`,
      "i",
    ),
  );
  const value = readString(match?.[1], 2_000)?.replace(/^[,;|•\s]+|[,;|•\s]+$/g, "");
  return value || undefined;
}

export function mergeUserCvDetails(profile: CvProfile, prompt: string): CvProfile {
  const merged = { ...profile };
  const explicitFields: Array<[keyof Pick<CvProfile, "name" | "title" | "email" | "phone" | "location" | "website" | "summary">, string]> = [
    ["name", "full\\s+name|name"],
    ["title", "professional\\s+title|job\\s+title|title|profession"],
    ["email", "email|e-mail"],
    ["phone", "phone|mobile|telephone|contact"],
    ["location", "location|address|city"],
    ["website", "website|portfolio|linkedin|url"],
    ["summary", "summary|about|profile\\s+summary|objective"],
  ];
  for (const [field, labels] of explicitFields) {
    const value = labeledValue(prompt, labels);
    if (!value) continue;
    switch (field) {
      case "name":
        merged.name = value;
        break;
      case "title":
        merged.title = value;
        break;
      case "email":
        merged.email = value;
        break;
      case "phone":
        merged.phone = value;
        break;
      case "location":
        merged.location = value;
        break;
      case "website":
        merged.website = value;
        break;
      case "summary":
        merged.summary = value;
        break;
    }
  }
  const email = prompt.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
  if (email) merged.email = email;
  const skills = labeledValue(prompt, "technical\\s+skills|skills?");
  if (skills) {
    merged.skills = skills
      .split(/\s*[,|•]\s*/)
      .map((skill) => readString(skill, 1_000))
      .filter((skill): skill is string => Boolean(skill))
      .slice(0, 30);
  }
  return merged;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(value: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const paragraph of value.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      let remaining = word;
      while (remaining.length > maxChars) {
        if (line) {
          lines.push(line);
          line = "";
        }
        lines.push(remaining.slice(0, maxChars));
        remaining = remaining.slice(maxChars);
      }
      const next = line ? `${line} ${remaining}` : remaining;
      if (next.length > maxChars && line) {
        lines.push(line);
        line = remaining;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    if (!paragraph.trim()) lines.push("");
  }
  return lines.length ? lines : [value];
}

function imageMarkup(dataUrl: string, crop?: CvPhotoCrop): string {
  if (!/^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+=*$/i.test(dataUrl)) return "";
  if (!crop) return "";
  const href = escapeXml(dataUrl);
  const clip = `<svg x="824" y="66" width="192" height="220" viewBox="${crop.x * 1000} ${crop.y * 1000} ${crop.width * 1000} ${crop.height * 1000}" preserveAspectRatio="xMidYMid slice"><image href="${href}" x="0" y="0" width="1000" height="1000" preserveAspectRatio="none"/></svg>`;
  return `<defs><clipPath id="portrait-clip"><rect x="824" y="66" width="192" height="220" rx="24"/></clipPath></defs><g clip-path="url(#portrait-clip)">${clip}</g><rect x="824" y="66" width="192" height="220" rx="24" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="3"/>`;
}

export function renderCvPosterSvg(profile: CvProfile, photoDataUrl?: string): string {
  const name = profile.name || "";
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.match(/[\p{L}\p{N}]/u)?.[0] || "")
    .join("")
    .toUpperCase();
  const portrait = photoDataUrl && profile.photoCrop ? imageMarkup(photoDataUrl, profile.photoCrop) : "";
  const contentX = 64;
  const contentWidth = portrait ? 700 : 920;
  const nameLines = wrapText(name, portrait ? 21 : 28);
  const addText = (
    value: string,
    x: number,
    y: number,
    size: number,
    color: string,
    weight = 400,
  ) =>
    `<text x="${x}" y="${y}" fill="${color}" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="${size}" font-weight="${weight}">${escapeXml(value)}</text>`;

  const titleLines = wrapText(profile.title || "", portrait ? 42 : 58);
  const contact = [profile.email, profile.phone, profile.location, profile.website]
    .filter((value): value is string => Boolean(value))
    .join("  ·  ");
  const contactLines = contact ? wrapText(contact, portrait ? 54 : 76) : [];
  let headerY = 116 + nameLines.length * 58;
  headerY += titleLines.length * 37 + contactLines.length * 27;
  const heroHeight = Math.max(332, headerY + 54);
  let height = heroHeight;
  const nodes: string[] = [
    `<rect width="1080" height="100%" fill="#f4f7fb"/>`,
    `<rect width="1080" height="${heroHeight}" fill="#10243e"/>`,
    `<path d="M0 ${heroHeight - 40} Q540 ${heroHeight + 36} 1080 ${heroHeight - 40} V${heroHeight} H0Z" fill="#1e4268"/>`,
  ];

  nameLines.forEach((line, index) => {
    nodes.push(addText(line, contentX, 106 + index * 58, 48, "#ffffff", 700));
  });
  headerY = 116 + nameLines.length * 58;
  for (const line of titleLines) {
    nodes.push(addText(line, contentX, headerY, 27, "#c5d8ee", 500));
    headerY += 37;
  }
  for (const line of contactLines) {
    nodes.push(addText(line, contentX, headerY + 8, 16, "#e2eaf3"));
    headerY += 27;
  }
  if (portrait) {
    nodes.push(portrait);
  } else {
    nodes.push(
      `<circle cx="920" cy="176" r="86" fill="#31577c"/><text x="920" y="194" text-anchor="middle" fill="#ffffff" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="48" font-weight="700">${escapeXml(initials)}</text>`,
    );
  }
  let y = Math.max(382, heroHeight + 50);
  const addSection = (title: string, rows: string[]) => {
    const contentRows = rows.flatMap((row) => wrapText(row, Math.floor(contentWidth / 14)));
    if (contentRows.length === 0) return;
    nodes.push(addText(title.toUpperCase(), contentX, y, 17, "#286090", 700));
    y += 20;
    nodes.push(`<path d="M${contentX} ${y} H${contentX + contentWidth}" stroke="#d8e1eb" stroke-width="2"/>`);
    y += 27;
    for (const row of contentRows) {
      if (row) nodes.push(addText(row, contentX, y, 19, "#263648"));
      y += 29;
    }
    y += 22;
  };

  addSection("Profile", profile.summary ? [profile.summary] : []);
  addSection("Skills", profile.skills);
  addSection(
    "Experience",
    profile.experience.flatMap((job) => [
      [job.title, job.company, job.dates].filter(Boolean).join("  ·  "),
      ...job.details.map((detail) => `• ${detail}`),
    ]),
  );
  addSection(
    "Education",
    profile.education.flatMap((education) => [
      [education.degree, education.institution, education.dates].filter(Boolean).join("  ·  "),
      ...education.details,
    ]),
  );
  addSection("Certifications", profile.certifications);
  height = Math.max(height, y + 54);
  nodes.push(addText("PROFESSIONAL PROFILE", 64, height - 24, 12, "#738399", 600));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}" viewBox="0 0 1080 ${height}">${nodes.join("")}</svg>`;
}

export function buildCvPosterDataUrl(profile: CvProfile, photoDataUrl?: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderCvPosterSvg(profile, photoDataUrl))}`;
}
