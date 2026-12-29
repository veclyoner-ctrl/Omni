// Deterministic poster typography.
// Image models truncate / misspell long poster text, so for long exact
// text we generate a text-free background and draw the user's exact
// letters ourselves on a canvas. Text is wrapped and the canvas is
// extended when needed, so no letter is ever cut off.
export const POSTER_BACKGROUND_MARKER = 'POSTER_BACKGROUND_ONLY_NO_TEXT';

export interface PosterTextPlan {
  lines: string[];
  backgroundPrompt: string;
}

const POSTER_WORDS =
  /\b(poster|banner|flyer|thumbnail|certificate|invitation|cover art|book cover)\b|پوسٹر/i;
const LABEL =
  /^\s*(?:title|heading|headline|subheading|subtitle|text|date|time|venue|location|details|contact|phone|likho|likhna(?: hai)?|write)\s*[:\-]\s*(.+)$/i;

function clean(value: string): string {
  return value.trim().replace(/^["“”']+|["“”']+$/g, '').trim();
}

export function extractPosterTextPlan(prompt: string): PosterTextPlan | null {
  const raw = String(prompt || '');
  if (!POSTER_WORDS.test(raw)) return null;
  const lines: string[] = [];
  const push = (value: string) => {
    const line = clean(value);
    if (line.length >= 2 && !lines.includes(line)) lines.push(line);
  };
  for (const match of raw.matchAll(/["“]([^"”\n]{2,})["”]/g)) push(match[1]);
  for (const part of raw.split(/[\n;]+/)) {
    const labelled = part.match(LABEL);
    if (labelled) push(labelled[1]);
  }
  const rawLines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (rawLines.length >= 3) {
    for (const line of rawLines.slice(1)) {
      if (/\b(banao|make|create|generate|design|background|colou?r|style|image)\b/i.test(line)) continue;
      if (!LABEL.test(line)) push(line);
    }
  }
  const totalChars = lines.reduce((sum, line) => sum + line.length, 0);
  if (lines.length === 0 || (totalChars < 48 && lines.length < 3)) return null;
  let background = raw;
  for (const line of lines) background = background.split(line).join('');
  background = background.replace(/["“”]/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    lines,
    backgroundPrompt:
      `${background} ${POSTER_BACKGROUND_MARKER}: background artwork only, ` +
      'absolutely no text, no letters, no words, no numbers, no typography, ' +
      'no watermark. Leave the lower half clean, calm and uncluttered so ' +
      'exact typography can be overlaid afterwards.',
  };
}

function wrapLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const wrapped: string[] = [];
  let current = '';
  const fits = (value: string) => ctx.measureText(value).width <= maxWidth;
  for (const word of text.split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word;
    if (fits(candidate)) {
      current = candidate;
      continue;
    }
    if (current) wrapped.push(current);
    if (fits(word)) {
      current = word;
      continue;
    }
    let chunk = '';
    for (const ch of word) {
      if (chunk && !fits(chunk + ch)) {
        wrapped.push(chunk);
        chunk = ch;
      } else chunk += ch;
    }
    current = chunk;
  }
  if (current) wrapped.push(current);
  return wrapped.length ? wrapped : [text];
}

export async function applyPosterTextOverlay(
  imageUrl: string,
  lines: string[],
): Promise<string> {
  if (typeof document === 'undefined') return imageUrl;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('poster background load failed'));
    img.src = imageUrl;
  });
  const width = img.naturalWidth || 1024;
  const height = Math.floor((img.naturalHeight || 1024) * 0.92);
  const margin = Math.round(width * 0.055);
  const panelWidth = width - margin * 2;
  const innerWidth = panelWidth - margin * 1.1;
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) return imageUrl;
  const fontFor = (index: number, scale: number) => {
    const size = index === 0 ? width * 0.082 * scale : width * 0.042 * scale;
    return { size, font: `${index === 0 ? 800 : 600} ${size}px Arial, Helvetica, sans-serif` };
  };
  let scale = 1;
  let blocks: { text: string; size: number; font: string }[] = [];
  let panelHeight = 0;
  for (;;) {
    blocks = [];
    panelHeight = margin * 1.1;
    lines.forEach((line, index) => {
      const { size, font } = fontFor(index, scale);
      measure.font = font;
      for (const wrapped of wrapLine(measure, line, innerWidth)) {
        blocks.push({ text: wrapped, size, font });
        panelHeight += size * 1.28;
      }
      panelHeight += size * 0.34;
    });
    panelHeight += margin * 0.7;
    if (panelHeight <= height * 0.62 || scale <= 0.55) break;
    scale -= 0.09;
  }
  const overflow = Math.max(0, Math.ceil(panelHeight - height * 0.62));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height + overflow;
  const ctx = canvas.getContext('2d');
  if (!ctx) return imageUrl;
  ctx.fillStyle = '#101828';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, width, height, 0, 0, width, height);
  const panelY = canvas.height - panelHeight - margin;
  ctx.beginPath();
  ctx.roundRect(margin, panelY, panelWidth, panelHeight, Math.round(width * 0.028));
  ctx.fillStyle = 'rgba(8, 12, 24, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 197, 66, 0.95)';
  ctx.lineWidth = Math.max(2, width * 0.0035);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let y = panelY + margin * 0.55;
  blocks.forEach((block, index) => {
    ctx.font = block.font;
    ctx.fillStyle = index === 0 ? '#f5c542' : '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = Math.max(2, width * 0.004);
    ctx.fillText(block.text, width / 2, y);
    y += block.size * 1.28;
    const next = blocks[index + 1];
    if (next && next.size !== block.size) y += block.size * 0.34;
  });
  return canvas.toDataURL('image/png');
}
