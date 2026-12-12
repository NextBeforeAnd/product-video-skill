#!/usr/bin/env node
// The cut-out example's "photo on a busy background": the bottle drawing placed on the desk scene
// (examples/tidewren-bottle-voice/assets/desk.png, from art/desk.svg by rasterize-art.mjs) with a
// contact shadow, saved as a JPEG like a phone photo. Needs FFmpeg.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ex = path.join(root, "examples/tidewren-bottle-voice/assets");
const hero = path.join(root, "examples/tidewren-bottle/assets/hero.png");
execFileSync("ffmpeg", [
  "-v", "error", "-y",
  "-i", path.join(ex, "desk.png"),
  "-i", hero,
  "-filter_complex",
  [
    "[1:v]scale=-1:860,split[b][s]",
    "[s]colorchannelmixer=rr=0:gg=0:bb=0:aa=0.45,scale=iw:ih/9,boxblur=18:2[sh]",
    "[0:v][sh]overlay=x=640+24:y=1010-50[t]",
    "[t][b]overlay=x=640:y=1010-860+67,noise=alls=6:allf=t,format=yuv444p",
  ].join(";"),
  "-frames:v", "1", "-q:v", "3",
  path.join(ex, "bottle-on-desk.jpg"),
]);
console.log("wrote examples/tidewren-bottle-voice/assets/bottle-on-desk.jpg");
