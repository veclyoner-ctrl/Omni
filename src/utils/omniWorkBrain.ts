// Omni Brain — 8 international work features.
// Har kaam okay: one brain for documents, business email, calendar &
// meetings, websites, research, voice, team work, and analysis.
// Keywords cover English, Roman Urdu, Urdu, Spanish, and French so a
// request is understood in the language the user naturally speaks.

export type OmniWorkFeatureId =
  | 'documents'
  | 'business-email'
  | 'calendar-meeting'
  | 'website'
  | 'research'
  | 'voice'
  | 'team'
  | 'analyze';

export interface OmniWorkFeature {
  id: OmniWorkFeatureId;
  icon: string;
  title: string;
  description: string;
  prompt: string;
  keywords: string[];
}

export const OMNI_WORK_FEATURES: OmniWorkFeature[] = [
  {
    id: 'documents',
    icon: '📄',
    title: 'Documents',
    description: 'Write, summarize, translate, and polish any document.',
    prompt: 'Help me with a document: draft it clearly, keep the tone professional, and give me a short summary at the end. My document request is: ',
    keywords: ['document', 'documents', 'doc', 'pdf', 'report', 'letter', 'resume', 'cv', 'dastaveez', 'دستاویز', 'documento', 'rapport'],
  },
  {
    id: 'business-email',
    icon: '✉️',
    title: 'Business Email',
    description: 'Professional emails for clients, sales, and follow-ups.',
    prompt: 'Write a professional business email for me. Give a clear subject line, a polite opening, the main message, and a strong closing. My email is about: ',
    keywords: ['email', 'mail', 'business', 'client', 'sales', 'invoice', 'proposal', 'karobar', 'ای میل', 'correo', 'courriel', 'entreprise'],
  },
  {
    id: 'calendar-meeting',
    icon: '📅',
    title: 'Calendar & Meeting',
    description: 'Plan meetings, agendas, reminders, and follow-ups.',
    prompt: 'Plan this meeting for me: suggest an agenda, the right duration, talking points, and a follow-up checklist. The meeting is about: ',
    keywords: ['calendar', 'meeting', 'schedule', 'agenda', 'appointment', 'reminder', 'mulaqat', 'اجلاس', 'reunion', 'réunion', 'calendario'],
  },
  {
    id: 'website',
    icon: '🌐',
    title: 'Website',
    description: 'Plan, write, and improve websites and landing pages.',
    prompt: 'Help me with my website: suggest the page structure, headline, sections, and call-to-action copy. My website is about: ',
    keywords: ['website', 'web', 'landing page', 'homepage', 'seo', 'online store', 'ویب سائٹ', 'sitio web', 'site web'],
  },
  {
    id: 'research',
    icon: '🔎',
    title: 'Research',
    description: 'Deep research with clear findings and sources to check.',
    prompt: 'Research this topic for me: give the key facts, different viewpoints, pros and cons, and a clear conclusion. My research topic is: ',
    keywords: ['research', 'investigate', 'find out', 'compare', 'market', 'tehqeeq', 'تحقیق', 'investigación', 'recherche'],
  },
  {
    id: 'voice',
    icon: '🎙️',
    title: 'Voice',
    description: 'Voice notes, scripts, dictation, and spoken replies.',
    prompt: 'Turn this into a clear voice script I can read or record, with natural pauses and a friendly tone. My voice message is: ',
    keywords: ['voice', 'audio', 'speak', 'dictation', 'voice note', 'awaz', 'آواز', 'voz', 'voix'],
  },
  {
    id: 'team',
    icon: '👥',
    title: 'Team',
    description: 'Assign tasks, plan projects, and keep everyone aligned.',
    prompt: 'Make a team plan for me: break the work into tasks, suggest who should do what, set priorities, and add deadlines. Our team goal is: ',
    keywords: ['team', 'project', 'tasks', 'assign', 'collaborate', 'staff', 'ٹیم', 'equipo', 'équipe'],
  },
  {
    id: 'analyze',
    icon: '📊',
    title: 'Analyze',
    description: 'Analyze data, numbers, text, and decisions step by step.',
    prompt: 'Analyze this for me step by step: find the patterns, explain what the numbers or text mean, and give clear recommendations. Analyze this: ',
    keywords: ['analyze', 'analyse', 'analysis', 'data', 'numbers', 'chart', 'tajziya', 'تجزیہ', 'analizar', 'analyser'],
  },
];

/** Detect which of the 8 work features a request belongs to, in any language. */
export function detectOmniWorkFeature(text: string): OmniWorkFeature | null {
  const lower = ` ${text.toLowerCase()} `;
  let best: OmniWorkFeature | null = null;
  let bestScore = 0;
  for (const feature of OMNI_WORK_FEATURES) {
    let score = 0;
    for (const keyword of feature.keywords) {
      if (lower.includes(keyword.toLowerCase())) score += keyword.length;
    }
    if (score > bestScore) {
      bestScore = score;
      best = feature;
    }
  }
  return best;
}

/** Build a ready-to-send Omni prompt for a feature and the user's request. */
export function buildOmniWorkPrompt(feature: OmniWorkFeature, request: string): string {
  const clean = request.trim();
  return clean ? `${feature.prompt}${clean}` : feature.prompt.trim();
}
