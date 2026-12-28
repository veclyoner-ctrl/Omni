import type { WebsiteCategoryId } from "../types";
import { inferCategoryFromPrompt } from "./websiteBuilder";
import {
  detectVisualArtifactKind,
  isImageCreateIntent,
  isMediaNegationOrExplainOnly,
  isSpecificNatureScenePrompt,
  isUnderspecifiedVisualRequest,
  type VisualArtifactKind,
} from "./imageLimit";

export type OmniIntent =
  | { kind: "image"; cleanPrompt: string; mediaType?: "poster" | "banner" | "image"; aspectRatio?: string }
  | { kind: "clarify_visual"; cleanPrompt: string; mediaType?: VisualArtifactKind }
  | { kind: "website"; category?: WebsiteCategoryId }
  | { kind: "income"; category: "income" }
  | { kind: "unclear" }
  | { kind: "chat" };

const IMAGE_ACTION =
  /\b(create|generate|make|draw|design|designed|edit|paint|render|need|want|banao|bnao|bnana|banana|bnani|banani|bana\s*do|bana\s*de|banado|bnado|banwao|banwana|banwani|karwana|karwani|karwao|karwa|krwana|chahta|chahti|chahiye|chaheye|chahie|chahye)\b|بناؤ|بنائیں|بنا\s*دو|بنانا|بنوانا|چاہیے|چاہیئے|تیار\s*کرو/i;
const IMAGE_OBJECT =
  /\b(image|picture|pic|photo|photograph|poster|banner|flyer|thumbnail|wallpaper|logo|illustration|artwork|tasveer|tasweer)\b|تصویر|پوسٹر|بینر|لوگو|تھمب\s*نیل|تھمبنیل|وال\s*پیپر/i;
const WEBSITE_ACTION = /\b(create|build|make|design|generate|banao|bana[o]?|launch|develop)\b|بناؤ|بنائیں|بنا\s*دو|تیار\s*کرو/i;
const WEBSITE_OBJECT = /\b(website|web\s?site|web\s?page|landing\s?page|online\s?store|e-?commerce\s?site|portfolio\s?site|store\s+site)\b|ویب\s*سائٹ|ویب\s*پیج/i;
const INCOME_OBJECT = /\b(online\s+income|income\s+project|make\s+money\s+online|earning\s+project|digital\s+products?\s+business)\b/i;
const NEGATED_MEDIA = /\b(without|don't|do not|not|explain|how to|what is|meaning of)\b.{0,45}\b(image|photo|poster|banner|thumbnail|logo|website|video)\b/i;

export function detectOmniIntent(input: string, hasImageAttachment = false): OmniIntent {
  const prompt = (input || "").trim();
  if (!prompt || NEGATED_MEDIA.test(prompt) || isMediaNegationOrExplainOnly(prompt)) return { kind: "chat" };
  if (/^(kuch|something|anything)\s+(bana|banao|make|create)|^(banao|bana\s+do)$/i.test(prompt)) return { kind: "unclear" };
  if (INCOME_OBJECT.test(prompt)) return { kind: "income", category: "income" };
  const aspect = prompt.match(/\b(1:1|16:9|9:16|4:5|3:4|4:3|3:2|2:3)\b/)?.[1];
  if (hasImageAttachment && /\b(edit|change|remove|replace|add|fix|enhance|background)\b/i.test(prompt)) {
    return { kind: "image", cleanPrompt: prompt, mediaType: "image", aspectRatio: aspect };
  }
  if (!hasImageAttachment && isUnderspecifiedVisualRequest(prompt, false)) {
    return {
      kind: "clarify_visual",
      cleanPrompt: prompt,
      mediaType: detectVisualArtifactKind(prompt) || undefined,
    };
  }
  if (isSpecificNatureScenePrompt(prompt)) {
    return {
      kind: "image",
      cleanPrompt: prompt,
      mediaType: "image",
      aspectRatio: aspect || "16:9",
    };
  }
  if (
    (IMAGE_OBJECT.test(prompt) && (IMAGE_ACTION.test(prompt) || hasImageAttachment)) ||
    (!hasImageAttachment && isImageCreateIntent(prompt))
  ) {
    const mediaType = /\b(poster|flyer)\b|پوسٹر/i.test(prompt)
      ? "poster"
      : /\b(banner|thumbnail)\b|بینر|تھمب\s*نیل|تھمبنیل/i.test(prompt)
      ? "banner"
      : "image";
    const defaultRatio =
      /\bthumbnail\b|تھمب\s*نیل|تھمبنیل/i.test(prompt)
        ? "16:9"
        : mediaType === "poster"
        ? "3:4"
        : undefined;
    return { kind: "image", cleanPrompt: prompt, mediaType, aspectRatio: aspect || defaultRatio };
  }
  if (WEBSITE_OBJECT.test(prompt) && WEBSITE_ACTION.test(prompt)) {
    return { kind: "website", category: inferCategoryFromPrompt(prompt) };
  }
  if (/^(make|create|build|design|generate|banao|bana[o]?)\s*$/i.test(prompt)) return { kind: "unclear" };
  return { kind: "chat" };
}
