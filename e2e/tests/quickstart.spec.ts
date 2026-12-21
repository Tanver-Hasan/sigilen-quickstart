import { test, expect } from "@playwright/test";
import { hasEnv, testEnv } from "../lib/env.js";
import { loginOnHostedPage } from "../lib/hosted-login.js";

const env = testEnv();
const baseUrl = env["APP_BASE_URL"] ?? "http://localhost:3000";
const apiUrl = env["API_URL"] ?? "http://localhost:8787";
const username = env["E2E_USERNAME"] ?? "";
const password = env["E2E_PASSWORD"] ?? "";

test.describe.configure({ mode: "serial" });

test("API: GET /api/orders without a token is a Bearer-challenge 401", async ({ request }) => {
  test.skip(!hasEnv, ".env missing — copy .env.example to .env and fill it in");
  const res = await request.get(`${apiUrl}/api/orders`);
  expect(res.status()).toBe(401);
  const challenge = res.headers()["www-authenticate"] ?? "";
  expect(challenge.startsWith("Bearer")).toBeTruthy();
});

test("sign in, use the API through the web app, sign out", async ({ page }) => {
  test.skip(!hasEnv || username === "", ".env or E2E_USERNAME missing — e2e needs a test user");
  test.skip(password === "", "E2E_PASSWORD missing");

  // Home → Log in → hosted login → back home signed in.
  await page.goto(baseUrl + "/");
  await page.getByRole("link", { name: "Log in" }).click();
  await loginOnHostedPage(page, username, password);
  await page.waitForURL(`${baseUrl}/**`, { timeout: 30_000 });
  await expect(page.getByText(username)).toBeVisible();

  // Orders page lists orders and creates one.
  await page.getByRole("link", { name: "Orders" }).click();
  await expect(page.getByRole("listitem").first()).toBeVisible();
  const item = `e2e-item-${Date.now()}`;
  await page.locator("input[name=item]").fill(item);
  await page.getByRole("button", { name: "Create order" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: item })).toBeVisible();

  // Admin shows the expected 403 for a user without the admin scope.
  await page.goto(baseUrl + "/");
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page.getByText(/forbidden|403/i)).toBeVisible();

  // Reload keeps the cookie session.
  await page.goto(baseUrl + "/");
  await expect(page.getByText(username)).toBeVisible();
  await page.reload();
  await expect(page.getByText(username)).toBeVisible();

  // Sign out; the registered post-logout URI returns to the signed-out home.
  await page.getByRole("button", { name: "Log out" }).click();
  await page.waitForURL(/localhost:\d+/, { timeout: 60_000 });
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible({ timeout: 60_000 });
});
