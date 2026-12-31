// Runs the acceptance tests: node scripts/test.mjs [chrome|canary|simulated]
import { spawnSync } from "node:child_process";
const targets = process.argv[2] ? [process.argv[2]] : ["chrome", "simulated"];
let failed = false;
for (const TARGET of targets) {
  console.log(`\n=== ${TARGET} ===`);
  const run = spawnSync(process.execPath, ["--test", "--test-reporter=spec", "tests/webmcp.test.cjs"], {
    stdio: "inherit",
    env: { ...process.env, TARGET },
  });
  failed ||= run.status !== 0;
}
process.exit(failed ? 1 : 0);
