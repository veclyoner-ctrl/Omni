import type { WebsiteCategoryId } from "../types";
import { inferCategoryFromPrompt } from "./websiteBuilder";

export type OmniIntent =
  | { kind: "image"; cleanPrompt: string; mediaType?: "poster" | "banner" | "image"; aspectRatio?: string }
  | { kind: "website"; category?: WebsiteCategoryId }
  | { kind: "income"; category: "income" }
  | { kind: "unclear" }
  | { kind: "chat" };

const IMAGE_ACTION = /\b(create|generate|make|draw|design|edit|banao|bana[o]?|tasveer|poster|banner|flyer)\b|بناؤ|بنائیں|بنا\s*دو|تیار\s*کرو/i;
const IMAGE_OBJECT = /\b(image|picture|photo|photograph|poster|banner|flyer|thumbnail|wallpaper|logo|illustration|artwork|tasveer)\b|تصویر|پوسٹر|بینر|لوگو/i;
const WEBSITE_ACTION = /\b(create|build|make|design|generate|banao|bana[o]?|launch|develop)\b|بناؤ|بنائیں|بنا\s*دو|تیار\s*کرو/i;
const WEBSITE_OBJECT = /\b(website|web\s?site|web\s?page|landing\s?page|online\s?store|e-?commerce\s?site|portfolio\s?site|store\s+site)\b|ویب\s*سائٹ|ویب\s*پیج/i;
const INCOME_OBJECT = /\b(online\s+income|income\s+project|make\s+money\s+online|earning\s+project|digital\s+products?\s+business)\b/i;
const NEGATED_MEDIA = /\b(without|don't|do not|not|explain|how to|what is|meaning of)\b.{0,45}\b(image|photo|poster|banner|website|video)\b/i;

export function detectOmniIntent(input: string, hasImageAttachment = false): OmniIntent {
  const prompt = (input || "").trim();
  if (!prompt || NEGATED_MEDIA.test(prompt)) return { kind: "chat" };
  if (/^(kuch|something|anything)\s+(bana|banao|make|create)|^(banao|bana\s+do)$/i.test(prompt)) return { kind: "unclear" };
  if (INCOME_OBJECT.test(prompt)) return { kind: "income", category: "income" };
  const aspect = prompt.match(/\b(1:1|16:9|9:16|4:5|3:4|4:3|3:2|2:3)\b/)?.[1];
  if (hasImageAttachment && /\b(edit|change|remove|replace|add|fix|enhance|background)\b/i.test(prompt)) {
    return { kind: "image", cleanPrompt: prompt, mediaType: "image", aspectRatio: aspect };
  }
  if (IMAGE_OBJECT.test(prompt) && (IMAGE_ACTION.test(prompt) || hasImageAttachment)) {
    const mediaType = /\b(poster|flyer)\b|پوسٹر/i.test(prompt) ? "poster" : /\bbanner\b|بینر/i.test(prompt) ? "banner" : "image";
    return { kind: "image", cleanPrompt: prompt, mediaType, aspectRatio: aspect || (mediaType === "poster" ? "3:4" : undefined) };
  }
  if (WEBSITE_OBJECT.test(prompt) && WEBSITE_ACTION.test(prompt)) {
    return { kind: "website", category: inferCategoryFromPrompt(prompt) };
  }
  if (/^(make|create|build|design|generate|banao|bana[o]?)\s*$/i.test(prompt)) return { kind: "unclear" };
  return { kind: "chat" };
}
