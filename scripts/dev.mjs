#!/usr/bin/env node
/** Starts the API and web app together. Ctrl-C tree-kills them both. */
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const scripts = ["start:api", "start:web"];
const children = [];

function shutdown() {
  for (const child of children) {
    if (process.platform === "win32" && child.pid !== undefined) {
      spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
    } else {
      child.kill("SIGTERM");
    }
  }
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

for (const script of scripts) {
  const child = spawn(npm, ["run", script], { cwd: root, stdio: "inherit" });
  children.push(child);
  child.on("exit", (code) => {
    console.error(`[dev] ${script} exited with ${code}`);
    shutdown();
  });
}
