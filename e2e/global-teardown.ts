import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import type { FullConfig } from "@playwright/test";
import { pidFile } from "./global-setup.js";

export default async function globalTeardown(_config: FullConfig): Promise<void> {
  if (!existsSync(pidFile)) return;
  const pids = readFileSync(pidFile, "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => /^\d+$/.test(s));
  for (const pid of pids) {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/PID", pid, "/T", "/F"], { stdio: "ignore" });
    } else {
      try {
        process.kill(Number(pid), "SIGTERM");
      } catch {
        // already gone
      }
    }
  }
}
