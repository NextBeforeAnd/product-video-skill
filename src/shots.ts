export const SHOT_IDS = ["intro", "gallery", "detail", "specs", "features", "outro"] as const;
export type ShotId = (typeof SHOT_IDS)[number];

export interface ShotInfo {
  id: ShotId;
  title: string;
  duration: number;
  needs: string;
}

export const SHOTS: Record<ShotId, ShotInfo> = {
  intro: { id: "intro", title: "Product opener", duration: 3.5, needs: "name, images.hero" },
  gallery: { id: "gallery", title: "Multi-angle gallery", duration: 4.5, needs: "images.gallery (2-4)" },
  detail: { id: "detail", title: "Detail close-up", duration: 4, needs: "images.details (1-2)" },
  specs: { id: "specs", title: "Spec card", duration: 4.5, needs: "specs (1-6)" },
  features: { id: "features", title: "Selling-point card", duration: 4.5, needs: "features (1-4)" },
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
