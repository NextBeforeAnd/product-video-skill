#!/usr/bin/env node
// Render the public examples to opm-out/examples/. Used to make the release demo videos.
// Each example in 16:9, 9:16 and 1:1, then the bottle at 15 s and 60 s, and the lamp in every style.
// Extra arguments (for example --quality draft) are passed to every `make`.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const make = (product, out, ...args) => {
  const r = spawnSync(
    process.execPath,
    [path.join(root, "dist/cli.js"), "make", product, "--out", out, "--force", ...args, ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
};
for (const name of ["tidewren-bottle", "brightquill-lamp", "tidewren-bottle-zh", "brightquill-lamp-ar"]) {
  make(`examples/${name}/product.json`, `opm-out/examples/${name}`, "--format", "all");
}
for (const d of ["15", "60"]) {
  make("examples/tidewren-bottle/product.json", `opm-out/examples/tidewren-bottle-${d}s`, "--format", "landscape,portrait", "--duration", d);
}
for (const style of ["minimal", "industrial", "premium"]) {
  make("examples/brightquill-lamp/product.json", `opm-out/examples/brightquill-lamp-${style}`, "--format", "landscape", "--style", style);
}
