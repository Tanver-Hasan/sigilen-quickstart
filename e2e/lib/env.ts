import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const envPath = join(repoRoot, ".env");

export const hasEnv = existsSync(envPath);

export function testEnv(): Record<string, string> {
  const vars: Record<string, string> = {};
  if (!hasEnv) return vars;
  for (const raw of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(raw);
    if (m !== null && m[1] !== undefined) vars[m[1]] = (m[2] ?? "").replace(/^"|"$/g, "");
  }
  return vars;
}
