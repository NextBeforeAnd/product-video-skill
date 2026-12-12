import type { BrandColors } from "./schema.ts";

export const STYLE_IDS = ["classic", "minimal", "industrial", "premium"] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export interface StyleDef {
  id: StyleId;
  description: string;
  /** Used for every brand color the product does not set itself. */
  palette: BrandColors;
  /** Multiplies the length of every tween: above 1 is calmer, below 1 is snappier. */
  speed: number;
  /** Multiplies how far elements travel when they enter. */
  distance: number;
  /** GSAP ease substitutions. */
  ease: Record<string, string>;
  /** Extra CSS appended after the layout CSS. */
  css: string;
}

export const STYLES: Record<StyleId, StyleDef> = {
  classic: {
    id: "classic",
    description: "Warm neutral background, soft cards and shadows, lively motion (the default)",
    palette: { primary: "#1F3A5F", accent: "#E07A2E", background: "#F5F3EE", text: "#16181D" },
    speed: 1,
    distance: 1,
    ease: {},
    css: "",
  },
  minimal: {
    id: "minimal",
    description: "Near-white, hairline borders instead of shadows, no pills, slow and quiet motion",
    palette: { primary: "#2B2B2B", accent: "#3D7A68", background: "#FAFAF7", text: "#1A1A1A" },
    speed: 1.25,
    distance: 0.55,
    ease: { "power3.out": "power2.out", "power3.inOut": "power2.inOut", "back.out(2)": "power2.out", "back.out(1.6)": "power2.out" },
    css: `
      /* style: minimal */
      :root { --photo-radius: 10px; }
      .halo { opacity: 0.4; }
      .eyebrow { background: transparent; color: var(--accent-ink); padding: 0; border-radius: 0; letter-spacing: 0.18em; font-size: 26px; }
      .title, .head-name, .outro-name { font-weight: 600; letter-spacing: -0.01em; }
      .detail-card, .feature-card { box-shadow: none; border: 2px solid var(--line); border-radius: 10px; }
      .feature-card { border-inline-start: 4px solid var(--primary); }
      .badge { background: transparent; color: var(--accent-ink); border: 2px solid currentColor; }
      .bar { height: 3px; width: 160px; border-radius: 0; }
      .cta { border-radius: 8px; }
      .outro-logo { border-radius: 8px; }
`,
  },
  industrial: {
    id: "industrial",
    description: "Dark steel with safety yellow, square corners, a blueprint grid, fast and punchy motion",
    palette: { primary: "#F2B705", accent: "#F2B705", background: "#1A1E22", text: "#ECEFF1" },
    speed: 0.8,
    distance: 1.25,
    ease: {
      "power2.out": "power3.out",
      "power3.out": "power4.out",
      "power3.inOut": "power4.inOut",
      "back.out(2)": "power4.out",
      "back.out(1.6)": "power4.out",
    },
    css: `
      /* style: industrial */
      :root { --photo-radius: 3px; }
      .scene { background-image: linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px); background-size: 60px 60px; }
      .halo { border-radius: 6%; }
      .eyebrow { border-radius: 2px; letter-spacing: 0.14em; }
      .title, .head-name, .outro-name { letter-spacing: -0.01em; }
      .detail-card, .feature-card { border-radius: 3px; box-shadow: none; border: 2px solid var(--line); }
      .feature-card { border-inline-start: 10px solid var(--primary); }
      .badge { border-radius: 3px; }
      .bar { height: 12px; width: 200px; border-radius: 0; background: repeating-linear-gradient(-45deg, var(--accent) 0 12px, transparent 12px 24px); }
      .spec-row .rule { height: 3px; }
      .cta { border-radius: 3px; }
      .outro-logo { border-radius: 3px; }
`,
  },
  premium: {
    id: "premium",
    description: "Deep charcoal with a gold accent, outline details, wide letter spacing, slow and smooth motion",
    palette: { primary: "#26221C", accent: "#C9A96E", background: "#0F0F11", text: "#F3EFE7" },
    speed: 1.4,
    distance: 0.7,
    ease: { "power2.out": "power3.out", "power3.out": "expo.out", "power3.inOut": "expo.inOut", "back.out(2)": "expo.out", "back.out(1.6)": "expo.out" },
    css: `
      /* style: premium */
      :root { --photo-radius: 4px; }
      .halo { background: radial-gradient(closest-side, var(--glow), transparent); }
      .eyebrow { background: transparent; color: var(--accent-ink); border: 2px solid var(--accent-ink); letter-spacing: 0.24em; font-weight: 400; }
      .title, .head-name, .outro-name { font-weight: 600; letter-spacing: 0; }
      .detail-card, .feature-card { border-radius: 4px; box-shadow: none; border: 1px solid var(--glow); }
      .feature-card { border-inline-start: 3px solid var(--accent); }
      .badge { background: transparent; color: var(--accent-ink); border: 1px solid var(--accent-ink); font-weight: 600; }
      .bar { height: 2px; width: 220px; }
      .cta { background: transparent; color: var(--accent); border: 2px solid var(--accent); border-radius: 0; }
      .outro-logo { border-radius: 0; }
`,
  },
};

/**
 * Restyle the GSAP calls of a scene: swap eases, scale tween lengths and travel distances.
 * Scene timing (start offsets, the exit at the end) is left alone so scenes never overrun.
 */
export function styleMotion(line: string, s: StyleDef, rtl: boolean): string {
  let out = line;
  for (const [from, to] of Object.entries(s.ease)) out = out.split(`"${from}"`).join(`"${to}"`);
  if (s.speed !== 1 && !out.includes("/*keep-time*/")) out = out.replace(/duration:(\d+(?:\.\d+)?)(?=[,}])/g, (_, n) => `duration:${+(Number(n) * s.speed).toFixed(2)}`);
  out = out.replace(/\b([xy]):(-?\d+(?:\.\d+)?)(?=[,}])/g, (_, axis: string, n: string) => {
    let v = Number(n) * s.distance;
    if (axis === "x" && rtl) v = -v;
    return `${axis}:${Math.round(v) || 0}`;
  });
  return out;
}
