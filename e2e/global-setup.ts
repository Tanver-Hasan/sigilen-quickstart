import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import type { FullConfig } from "@playwright/test";
import { repoRoot, hasEnv, testEnv } from "./lib/env.js";

export const children: ChildProcess[] = [];

// Playwright runs setup and teardown in separate processes, so child pids are
// persisted for the teardown to kill.
export const pidFile = join(repoRoot, "test-results", "e2e-servers.pids");

function run(cmd: string, args: string[], cwd: string): ChildProcess {
  const child = spawn(cmd, args, {
    cwd,
    env: process.env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  children.push(child);
  if (child.pid !== undefined) appendFileSync(pidFile, `${child.pid}\n`);
  return child;
}

async function waitFor(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status > 0) return;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${url}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

export default async function globalSetup(_config: FullConfig): Promise<void> {
  if (!hasEnv) {
    console.log("[e2e] .env missing — specs will be skipped (copy .env.example to .env first).");
    return;
  }
  const env = testEnv();
  const apiUrl = env["API_URL"] ?? "http://localhost:8787";
  const baseUrl = env["APP_BASE_URL"] ?? "http://localhost:3000";
  mkdirSync(join(repoRoot, "test-results"), { recursive: true });
  writeFileSync(pidFile, "");
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  run(npm, ["run", "start:api"], repoRoot);
  run(npm, ["run", "start:web"], repoRoot);
  await waitFor(`${apiUrl}/health`, 30_000);
  await waitFor(`${baseUrl}/`, 30_000);
}
