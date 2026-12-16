import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-speech-home-"));
const sp = await import("../../src/speech.ts");
const { speechModelFor, SPEECH_MODELS } = await import("../../src/addons.ts");

test("speech: sound tags, made-up sign-offs and blips are not subtitles", () => {
  const segs = [
    { start: 0, end: 2, text: "  欢迎来到我们的展台 " },
    { start: 2.5, end: 3.5, text: "(笑)" },
    { start: 4, end: 5, text: "[Music]" },
    { start: 5, end: 7, text: "Thank you for watching." },
    { start: 7, end: 7.3, text: "好" },
    { start: 8, end: 9, text: "嗯" },
    { start: 9, end: 11, text: "This arm lifts 20 kg." },
  ];
  assert.deepEqual(
    sp.cleanSpeech(segs).map((s) => s.text),
    ["欢迎来到我们的展台", "This arm lifts 20 kg."],
  );
});

test("speech: a line cut by the end of the scene stays only when most of it is still heard", () => {
  const segs = [
    { start: 0.5, end: 3, text: "a" },
    { start: 3.5, end: 5.5, text: "b" },
    { start: 5, end: 9, text: "c" },
  ];
  assert.deepEqual(sp.within(segs, 6), [
    { start: 0.5, end: 3, text: "a" },
    { start: 3.5, end: 5.5, text: "b" },
  ]);
  assert.deepEqual(sp.within(segs, 5), [
    { start: 0.5, end: 3, text: "a" },
    { start: 3.5, end: 5, text: "b" },
  ]);
});

test("speech: without the add-on the build is told how to install it, and no model is picked", () => {
  const r = sp.speechReady("zh-CN");
  assert.ok("error" in r && /opm setup speech/.test(r.error));
  assert.equal(speechModelFor("zh-CN"), undefined);
  assert.ok("error" in sp.speechReady("en", "nope"));
  assert.deepEqual(SPEECH_MODELS.sensevoice!.languages, ["zh-CN", "en", "ja", "ko"]);
  assert.equal(SPEECH_MODELS["whisper-base"]!.languages, undefined);
});
