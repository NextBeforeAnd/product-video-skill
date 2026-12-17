// `opm shotlist --theme "..."`: the shots to film or to generate with an AI video tool (Jimeng,
// Kling, Runway, Sora...) for a short video, as a table with a prompt and a file name for each.
// Name the clips as listed and keep prompts.csv next to them: `opm footage` and `opm recap` then
// check each clip shows what its prompt asked for.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { askJson, footageEngine, FootageError } from "./footage.ts";
import { readJson } from "./json.ts";
import type { Language } from "./schema.ts";
import { themeLanguage } from "./recap.ts";

export interface ShotPlan {
  /** File name for the clip, without extension (shot-01-wide). */
  file: string;
  scale: "wide" | "medium" | "close";
  seconds: number;
  /** What the shot is for in the video, in the user's language. */
  purpose: string;
  /** The prompt for the video generator. */
  prompt: string;
}

export interface ShotlistOptions {
  theme?: string;
  /** product.json: its name, tagline and selling points shape the shots. */
  product?: string;
  count?: number;
  /** Language of the purposes and prompts (default: the theme's or the product's). */
  language?: Language;
  /** Where shotlist.md and prompts.csv go (default: the current folder). */
  out?: string;
  engine?: string;
  model?: string;
  url?: string;
}

const NAMES: Partial<Record<Language, string>> = { en: "English", "zh-CN": "Simplified Chinese", "zh-TW": "Traditional Chinese", ja: "Japanese", ko: "Korean", es: "Spanish", fr: "French", de: "German" };

/** A wide-to-close plan without a model: the opener, the place, the subject at work, details, the close. */
export function templateShots(subject: string, features: string[], count: number, lang: Language): ShotPlan[] {
  const zh = lang === "zh-CN" || lang === "zh-TW";
  const t = (zh: string, en: string) => (lang === "zh-CN" || lang === "zh-TW" ? `主题：${subject}。${zh}` : `Theme: ${subject}. ${en}`);
  const base: Omit<ShotPlan, "file">[] = [
    { scale: "medium", seconds: 3, purpose: zh ? "开场：第一秒抓住注意力" : "Hook: stops the scroll in the first second", prompt: t("最吸引人的主体在画面中央，动作明显，镜头缓慢推进，光线明亮，写实风格", "The most striking subject centered with clear motion, slow push-in, bright light, photorealistic") },
    { scale: "wide", seconds: 4, purpose: zh ? "交代环境" : "Where we are", prompt: t("现场全景，镜头平稳横移，自然光，写实风格", "Wide view of the place, steady sideways dolly, natural light, photorealistic") },
    ...features.map((f) => ({ scale: "medium" as const, seconds: 4, purpose: f, prompt: t(`展示：${f}。中景，镜头稳定，写实风格`, `Showing: ${f}. Medium shot, steady camera, photorealistic`) })),
    { scale: "medium", seconds: 4, purpose: zh ? "主体在工作或被使用" : "The subject at work", prompt: t("主体正在运行或被使用，有人在旁操作，中景，镜头稳定，写实风格", "The subject in operation with a person using it, medium shot, steady camera, photorealistic") },
    { scale: "close", seconds: 3, purpose: zh ? "细节特写" : "A detail up close", prompt: t("主体的细节特写，浅景深，缓慢推进，写实风格", "Close-up detail of the subject, shallow depth of field, slow push-in, photorealistic") },
    { scale: "wide", seconds: 3, purpose: zh ? "收尾画面" : "Closing view", prompt: t("收尾全景，镜头缓慢拉远，写实风格", "Closing wide view, slow pull-out, photorealistic") },
  ];
  const picked = base.length > count ? [...base.slice(0, count - 1), base[base.length - 1]!] : base;
  return picked.slice(0, count).map((s, i) => ({ ...s, file: `shot-${String(i + 1).padStart(2, "0")}-${s.scale}` }));
}

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    shots: {
      type: "array",
      items: {
        type: "object",
        properties: { scale: { enum: ["wide", "medium", "close"] }, seconds: { type: "number" }, purpose: { type: "string" }, prompt: { type: "string" } },
        required: ["scale", "seconds", "purpose", "prompt"],
        additionalProperties: false,
      },
    },
  },
  required: ["shots"],
  additionalProperties: false,
};

function planInstructions(subject: string, features: string[], count: number, lang: Language): string {
  return [
    `Plan the shots of a ${count}-shot, 20-35 second B2B social media video (TikTok, Reels, Shorts, LinkedIn).`,
    `What it is about: ${subject}`,
    features.length ? `Points to show, one shot each where possible:\n${features.map((f) => `- ${f}`).join("\n")}` : "",
    "The first shot is the hook: motion and a clear subject in the first second. Then from wide (where) to medium (who and what) to close (details), and a calm closing shot.",
    "Each prompt is for an AI video generator (one 3-5 second clip): the subject, the action, the camera move (slow and steady; no shaky handheld), the light, photorealistic. One subject per shot; no text, logos or numbers in the picture; no close-ups of hands or faces (generators often warp them).",
    `Write "purpose" (a few words) and "prompt" in ${NAMES[lang] ?? "English"}. "seconds" from 3 to 5. Answer with JSON only.`,
    "Do not invent product facts, numbers or brand names that are not given above.",
  ].filter(Boolean).join("\n");
}

export async function shotlist(o: ShotlistOptions): Promise<{ shots: ShotPlan[]; files: string[]; drafted: boolean; notes: string[] }> {
  const raw = o.product ? (readJson(path.resolve(o.product)) as Record<string, unknown>) : undefined;
  const features = Array.isArray(raw?.features) ? (raw!.features as unknown[]).filter((f): f is string => typeof f === "string") : [];
  const subject = o.theme?.trim() || [raw?.name, raw?.tagline].filter((x): x is string => typeof x === "string").join(", ");
  if (!subject) throw new FootageError('--theme is required (one sentence on what the video is about), or --product with a product.json');
  const lang = o.language ?? (typeof raw?.language === "string" ? (raw.language as Language) : themeLanguage(subject));
  const count = Math.max(3, Math.min(12, Math.floor(o.count ?? 6)));
  const notes: string[] = [];
  let shots = templateShots(subject, features, count, lang);
  let drafted = false;
  const engine = footageEngine(o);
  if (engine) {
    try {
      const v = (await askJson(planInstructions(subject, features, count, lang), "Plan the shots.", [], PLAN_SCHEMA, engine)) as { shots?: unknown };
      const list = Array.isArray(v.shots) ? v.shots : [];
      const got = list
        .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
        .filter((x) => typeof x.prompt === "string" && x.prompt.trim())
        .slice(0, count)
        .map((x, i) => {
          const scale = x.scale === "wide" || x.scale === "close" ? x.scale : "medium";
          const sec = typeof x.seconds === "number" && Number.isFinite(x.seconds) ? Math.max(3, Math.min(5, Math.round(x.seconds))) : 4;
          return { file: `shot-${String(i + 1).padStart(2, "0")}-${scale}`, scale, seconds: sec, purpose: String(x.purpose ?? "").trim().slice(0, 80), prompt: String(x.prompt).trim().replace(/\s+/g, " ").slice(0, 600) } as ShotPlan;
        });
      if (got.length >= 3) {
        shots = got;
        drafted = true;
      } else notes.push("the model's plan was too short; used the built-in plan");
    } catch (e) {
      if (!(e instanceof FootageError)) throw e;
      notes.push(`the model could not plan the shots (${e.message}); used the built-in plan`);
    }
  } else notes.push("no model (--local): a built-in plan from the theme and selling points; edit the prompts to your scene");
  const out = path.resolve(o.out ?? ".");
  mkdirSync(out, { recursive: true });
  const md = path.join(out, "shotlist.md");
  const csv = path.join(out, "prompts.csv");
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  writeFileSync(csv, "\uFEFFfile,prompt\n" + shots.map((s) => `${s.file},${q(s.prompt)}`).join("\n") + "\n");
  writeFileSync(
    md,
    [
      `# Shot list: ${subject}`,
      "",
      `${shots.length} shots, about ${shots.reduce((a, s) => a + s.seconds, 0)} s of footage. Make each clip with your video generator (or film it), save it under the file name below (.mp4) in one folder with \`prompts.csv\`, then run \`opm recap <folder> --theme "${subject.replace(/"/g, "'")}"\`: it checks each clip shows what its prompt asked for.`,
      "",
      "| # | File | Shot | Seconds | Purpose | Prompt |",
      "|---|---|---|---|---|---|",
      ...shots.map((s, i) => `| ${i + 1} | ${s.file}.mp4 | ${s.scale} | ${s.seconds} | ${s.purpose.replace(/\|/g, "/")} | ${s.prompt.replace(/\|/g, "/")} |`),
      "",
      drafted ? "The prompts were written by a model: read them before you generate." : "",
      "",
    ].join("\n"),
  );
  return { shots, files: [md, csv], drafted, notes };
}
