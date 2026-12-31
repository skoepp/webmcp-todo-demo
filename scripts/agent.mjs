// Runs a read-only agent and saves its answer:
//   node scripts/agent.mjs radar
//   node scripts/agent.mjs review tasks/001-toolmanager.md
// The agent gets no shell and no edit tool. This script writes the file.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [role, task] = process.argv.slice(2);
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 50e6 });
const today = new Date().toLocaleDateString("sv-SE");
const read = (file) => fs.readFileSync(file, "utf8");
let prompt, output;

if (role === "radar") {
  fs.mkdirSync("radar", { recursive: true });
  const last = fs.readdirSync("radar").filter((f) => f.endsWith(".md") && f !== `${today}.md`).sort().at(-1);
  prompt = `${read("agents/radar.md")}\n\nToday: ${today}\n\n<last_report>\n${last ? read(path.join("radar", last)) : "None yet. Cover the last 14 days."}\n</last_report>\n`;
  output = path.join("radar", `${today}.md`);
} else if (role === "review" && task) {
  const diff = git("diff", "main...HEAD");
  if (!diff.trim()) throw new Error("No committed changes compared with main. Commit on your task branch first.");
  prompt = `${read("agents/reviewer.md")}\n\n<task>\n${read(task)}\n</task>\n\n<diff>\n${diff}\n</diff>\n`;
  output = path.join(".agent", `review-${path.basename(task)}`);
} else {
  console.error("Usage: node scripts/agent.mjs radar | review <task file>");
  process.exit(1);
}

fs.mkdirSync(".agent", { recursive: true });
const promptFile = path.join(".agent", `${role}-prompt.md`);
fs.writeFileSync(promptFile, prompt);
const before = git("status", "--porcelain");
console.log(`Running ${role}. This can take a few minutes...`);
const run = spawnSync(
  process.env.GROK_BIN || "grok",
  ["--prompt-file", promptFile, "--output-format", "plain", "--max-turns", "30",
   "--disallowed-tools", "run_terminal_cmd,search_replace"],
  { encoding: "utf8", maxBuffer: 50e6, stdio: ["ignore", "pipe", "inherit"] },
);
if (run.error) throw run.error;
if (git("status", "--porcelain") !== before) console.warn("WARNING: the agent changed files. Check `git status` before you continue.");
if (run.status !== 0 || !run.stdout.trim()) {
  console.error(`The agent failed (exit code ${run.status}). Nothing was saved.`);
  process.exit(1);
}
fs.writeFileSync(output, run.stdout.trim() + "\n");
console.log(`\n${run.stdout.trim()}\n\nSaved to ${output}`);
