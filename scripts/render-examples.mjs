#!/usr/bin/env node
// Render both public examples in 16:9 and 9:16 to opm-out/examples/. Used to make the release demo videos.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const name of ["tidewren-bottle", "brightquill-lamp"]) {
  const r = spawnSync(
    process.execPath,
    [path.join(root, "dist/cli.js"), "make", `examples/${name}/product.json`, "--out", `opm-out/examples/${name}`, "--force", ...process.argv.slice(2)],
    { cwd: root, stdio: "inherit" },
  );
  if (r.status !== 0) process.exit(r.status ?? 1);
}
