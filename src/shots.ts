/** Every shot, in the order they appear in a video. */
export const SHOT_IDS = [
  "brand-in",
  "intro",
  "clips",
  "gallery",
  "beforeafter",
  "variants",
  "detail",
  "dimensions",
  "compare",
  "specs",
  "features",
  "reviews",
  "certs",
  "steps",
  "box",
  "custom",
  "outro",
  "brand-out",
] as const;
export type ShotId = (typeof SHOT_IDS)[number];

export interface ShotInfo {
  id: ShotId;
  title: string;
  duration: number;
  needs: string;
}

export const SHOTS: Record<ShotId, ShotInfo> = {
  intro: { id: "intro", title: "Product opener", duration: 3.5, needs: "name, images.hero" },
  clips: { id: "clips", title: "Your footage", duration: 4.5, needs: "clips (1-3 videos), one scene each" },
  gallery: { id: "gallery", title: "Multi-angle gallery", duration: 4.5, needs: "images.gallery (2-4)" },
  variants: { id: "variants", title: "Colors and models", duration: 4.5, needs: "variants (2-4)" },
  detail: { id: "detail", title: "Detail close-up", duration: 4, needs: "images.details (1-2)" },
  dimensions: { id: "dimensions", title: "Size drawing", duration: 4.5, needs: "dimensions (width and/or height)" },
  specs: { id: "specs", title: "Spec card", duration: 4.5, needs: "specs (1-6)" },
  features: { id: "features", title: "Selling-point card", duration: 4.5, needs: "features (1-4)" },
  steps: { id: "steps", title: "How to use", duration: 5, needs: "steps (2-4)" },
  box: { id: "box", title: "In the box", duration: 4, needs: "box (1-8 items)" },
  "brand-in": { id: "brand-in", title: "Brand sting (opening)", duration: 2, needs: "bumpers.open (your video or image)" },
  beforeafter: { id: "beforeafter", title: "Before and after", duration: 4.5, needs: "beforeAfter (two photos)" },
  compare: { id: "compare", title: "Model comparison", duration: 5, needs: "compare (2-3 of your models)" },
  reviews: { id: "reviews", title: "Customer reviews", duration: 5, needs: "reviews (1-3 real quotes)" },
  certs: { id: "certs", title: "Certifications", duration: 4, needs: "certs (1-6)" },
  custom: { id: "custom", title: "Your own scenes", duration: 4, needs: "customScenes (HTML files), one scene each" },
  "brand-out": { id: "brand-out", title: "Brand sting (closing)", duration: 2, needs: "bumpers.close (your video or image)" },
  outro: { id: "outro", title: "Brand closer", duration: 3.5, needs: "brand.logo or brand.name, cta (optional)" },
};

export interface ShotAvailability {
  id: ShotId;
  available: boolean;
  reason?: string;
}

interface ProductLike {
  gallery: unknown[];
  details: unknown[];
  specs: unknown[];
  features: unknown[];
  clips?: unknown[];
  variants?: unknown[];
  steps?: unknown[];
  box?: unknown;
  dimensions?: unknown;
  reviews?: unknown[];
  certs?: unknown[];
  compare?: unknown;
  beforeAfter?: unknown;
  bumpers?: { open?: unknown; close?: unknown };
  customScenes?: unknown[];
}

export function shotAvailability(p: ProductLike): ShotAvailability[] {
  return SHOT_IDS.map((id) => {
    switch (id) {
      case "gallery":
        return p.gallery.length > 0
          ? { id, available: true }
          : { id, available: false, reason: "no images.gallery" };
      case "detail":
        return p.details.length > 0
          ? { id, available: true }
          : { id, available: false, reason: "no images.details" };
      case "specs":
        return p.specs.length > 0 ? { id, available: true } : { id, available: false, reason: "no specs" };
      case "features":
        return p.features.length > 0
          ? { id, available: true }
          : { id, available: false, reason: "no features" };
      case "clips":
        return p.clips?.length ? { id, available: true } : { id, available: false, reason: "no clips" };
      case "variants":
        return p.variants?.length ? { id, available: true } : { id, available: false, reason: "no variants" };
      case "steps":
        return p.steps?.length ? { id, available: true } : { id, available: false, reason: "no steps" };
      case "box":
        return p.box ? { id, available: true } : { id, available: false, reason: "no box" };
      case "dimensions":
        return p.dimensions ? { id, available: true } : { id, available: false, reason: "no dimensions" };
      case "reviews":
        return p.reviews?.length ? { id, available: true } : { id, available: false, reason: "no reviews" };
      case "certs":
        return p.certs?.length ? { id, available: true } : { id, available: false, reason: "no certs" };
      case "compare":
        return p.compare ? { id, available: true } : { id, available: false, reason: "no compare" };
      case "beforeafter":
        return p.beforeAfter ? { id, available: true } : { id, available: false, reason: "no beforeAfter" };
      case "brand-in":
        return p.bumpers?.open ? { id, available: true } : { id, available: false, reason: "no bumpers.open" };
      case "brand-out":
        return p.bumpers?.close ? { id, available: true } : { id, available: false, reason: "no bumpers.close" };
      case "custom":
        return p.customScenes?.length ? { id, available: true } : { id, available: false, reason: "no customScenes" };
      default:
        return { id, available: true };
    }
  });
}

/**
 * Pick the shots to render. An explicit list must only name shots whose data exists;
 * the default is every shot that has data, in narrative order.
 */
export function selectShots(p: ProductLike, requested?: readonly ShotId[]): { shots: ShotId[]; errors: string[] } {
  const avail = shotAvailability(p);
  if (!requested || requested.length === 0) {
    return { shots: avail.filter((a) => a.available).map((a) => a.id), errors: [] };
  }
  const errors: string[] = [];
  for (const id of requested) {
    const a = avail.find((x) => x.id === id);
    if (!a) errors.push(`unknown shot "${id}"`);
    else if (!a.available) errors.push(`shot "${id}" was requested but the product has ${a.reason}`);
  }
  return { shots: [...requested], errors };
}

export function totalDuration(shots: readonly ShotId[]): number {
  return Math.round(shots.reduce((sum, id) => sum + SHOTS[id].duration, 0) * 10) / 10;
}
