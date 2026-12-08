/**
 * Runs `e2e/web/*.test.js`, optionally sharded (`--shard=1/4` or `SHARD=1/4`) so CI can split the suite across
 * parallel runners. When `QUIVER_E2E_DIST=1` isn't set, warms Vite's dependency cache first as before.
 */
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const dir = import.meta.dirname;
const all = readdirSync(dir)
  .filter((name) => name.endsWith(".test.js"))
  .sort()
  .map((name) => join(dir, name));

const arg = process.argv.find((a) => a.startsWith("--shard="))?.slice("--shard=".length) ?? process.env.SHARD;
let files = all;
if (arg) {
  const [index, total] = arg.split("/").map(Number);
  if (!Number.isInteger(index) || !Number.isInteger(total) || index < 1 || index > total) {
    console.error(`Invalid shard "${arg}" (expected i/n with 1 <= i <= n)`);
    process.exit(2);
  }
  files = all.filter((_, i) => i % total === index - 1);
  console.log(`Running web E2E shard ${index}/${total} (${files.length} of ${all.length} files)`);
}

if (process.env.QUIVER_E2E_DIST !== "1") {
  const warm = spawnSync(process.execPath, [join(dir, "warm.js")], { stdio: "inherit" });
  if (warm.status !== 0) process.exit(warm.status ?? 1);
}

const run = spawnSync(process.execPath, ["--test", "--test-force-exit", "--test-concurrency=4", ...files], { stdio: "inherit" });
process.exit(run.status ?? 1);
