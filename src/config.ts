import { existsSync, readFileSync } from "node:fs";
import { join, dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Loads `.env` into process.env (values already set in the environment win),
 * validates the configuration and returns it. Exits with a clear message when
 * something required is missing or malformed.
 */
export function loadConfig() {
  const envPath = join(repoRoot, ".env");
  try {
    for (const raw of readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(raw);
      if (m === null) continue;
      let value = m[2] ?? "";
      if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
      const key = m[1];
      if (key !== undefined && process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    // no .env — fall through to the missing-keys report below
  }

  const required = ["SIGILEN_ISSUER", "SIGILEN_CLIENT_ID", "SESSION_SECRET", "API_AUDIENCE"] as const;
  const missing = required.filter((k) => (process.env[k] ?? "") === "");
  if (missing.length > 0) {
    throw new Error(`Missing ${missing.join(", ")} — copy .env.example to .env and fill it in.`);
  }

  const clientSecret = process.env["SIGILEN_CLIENT_SECRET"] || undefined;
  const privateKeyPath = process.env["SIGILEN_PRIVATE_KEY_PATH"] || undefined;
  if (clientSecret !== undefined && privateKeyPath !== undefined) {
    throw new Error("Set exactly one of SIGILEN_CLIENT_SECRET and SIGILEN_PRIVATE_KEY_PATH, not both.");
  }
  if (clientSecret === undefined && privateKeyPath === undefined) {
    throw new Error("Set exactly one of SIGILEN_CLIENT_SECRET and SIGILEN_PRIVATE_KEY_PATH.");
  }

  const sessionSecret = process.env["SESSION_SECRET"] as string;
  if (sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters — generate one with: node -e "console.log(crypto.randomBytes(32).toString(\'base64url\'))"');
  }

  const issuer = (process.env["SIGILEN_ISSUER"] as string).replace(/\/$/, "");
  const apiUrl = process.env["API_URL"] ?? "http://localhost:8787";
  const baseUrl = process.env["APP_BASE_URL"] ?? "http://localhost:3000";

  let privateKeyPem: string | undefined;
  let privateKeyKid: string | undefined;
  if (privateKeyPath !== undefined) {
    const keyFile = isAbsolute(privateKeyPath) ? privateKeyPath : join(repoRoot, privateKeyPath);
    if (!existsSync(keyFile)) {
      throw new Error(`SIGILEN_PRIVATE_KEY_PATH points at a file that does not exist: ${privateKeyPath}`);
    }
    privateKeyPem = readFileSync(keyFile, "utf8");
    privateKeyKid = process.env["SIGILEN_PRIVATE_KEY_KID"] || undefined;
  }

  return {
    issuer,
    clientId: process.env["SIGILEN_CLIENT_ID"] as string,
    clientSecret,
    privateKeyPem,
    privateKeyKid,
    sessionSecret,
    audience: process.env["API_AUDIENCE"] as string,
    apiUrl,
    apiPort: Number(process.env["PORT"] ?? new URL(apiUrl).port),
    baseUrl,
    webPort: Number(process.env["WEB_PORT"] ?? new URL(baseUrl).port),
    readScope: process.env["READ_SCOPE"] ?? "orders:read",
    writeScope: process.env["WRITE_SCOPE"] ?? "orders:write",
    adminScope: process.env["ADMIN_SCOPE"] ?? "orders:admin",
  };
}

export type Config = ReturnType<typeof loadConfig>;
