// Run once after copying the starter files: adds test commands and ignores local agent output.
import fs from "node:fs";
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
Object.assign(pkg.scripts, {
  test: "node scripts/test.mjs",
  "test:chrome": "node scripts/test.mjs chrome",
  "test:canary": "node scripts/test.mjs canary",
  "test:simulated": "node scripts/test.mjs simulated",
  radar: "node scripts/agent.mjs radar",
  review: "node scripts/agent.mjs review",
});
fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
const ignore = fs.existsSync(".gitignore") ? fs.readFileSync(".gitignore", "utf8") : "";
const missing = ["node_modules/", ".agent/"].filter((line) => !ignore.split(/\r?\n/).includes(line));
if (missing.length) fs.writeFileSync(".gitignore", `${ignore.trimEnd()}\n\n# Local tools\n${missing.join("\n")}\n`);
console.log("Done. Next: npm install --save-dev playwright");
