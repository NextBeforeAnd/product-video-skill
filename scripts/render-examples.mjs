#!/usr/bin/env node
// Render the public examples in 16:9, 9:16 and 1:1 to opm-out/examples/. Used to make the release demo videos.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const name of ["tidewren-bottle", "brightquill-lamp", "tidewren-bottle-zh"]) {
  const r = spawnSync(
    process.execPath,
    [path.join(root, "dist/cli.js"), "make", `examples/${name}/product.json`, "--out", `opm-out/examples/${name}`, "--force", "--format", "all", ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
}
