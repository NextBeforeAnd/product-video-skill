import type { Format } from "./template.ts";

/** Formats per destination. Sizes follow each platform's published recommendations (see README). */
export const PRESETS: Record<string, { formats: Format[]; note: string }> = {
  listing: { formats: ["landscape", "square"], note: "product pages: Amazon, Alibaba.com, your own shop" },
  amazon: { formats: ["landscape", "square"], note: "Amazon listing video (MP4, up to 1080p)" },
  alibaba: { formats: ["landscape", "square"], note: "Alibaba.com product video" },
  tiktok: { formats: ["portrait"], note: "TikTok and TikTok Shop (9:16)" },
  reels: { formats: ["portrait"], note: "Instagram and Facebook Reels (9:16)" },
  shorts: { formats: ["portrait"], note: "YouTube Shorts (9:16)" },
  instagram: { formats: ["portrait", "feed"], note: "Instagram Reels (9:16) and feed posts (4:5)" },
  facebook: { formats: ["feed", "square"], note: "Facebook feed (4:5 and 1:1)" },
  social: { formats: ["portrait", "feed", "square"], note: "every social format: 9:16, 4:5, 1:1" },
};

