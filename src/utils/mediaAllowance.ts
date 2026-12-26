export type ImageAllowancePool = "images" | "posters" | "banners";

/** Routes visual requests into independent user-facing allowance pools. */
export function getImageAllowancePool(prompt: string): ImageAllowancePool {
  const value = (prompt || "").toLocaleLowerCase();
  if (/(poster|posters|پوستر|پوسٹر|पोस्टर)/i.test(value)) return "posters";
  if (/(banner|banners|thumbnail|thumbnails|بینر|تھمب.?نیل|बैनर|थंब.?नेल|थम्ब.?नेल)/i.test(value)) return "banners";
  return "images";
}
