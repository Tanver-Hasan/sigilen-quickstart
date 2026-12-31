import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { createSigilenServer } from "@sigilen/server";
import { sigilen, requiresAuth, getSigilen } from "@sigilen/server/hono";
import type { SigilenVariables } from "@sigilen/server/hono";
import { loadConfig } from "./config.js";

const config = loadConfig();

const server = createSigilenServer({
  issuer: config.issuer,
  clientId: config.clientId,
  clientAuth:
    config.privateKeyPem !== undefined
      ? { method: "private_key_jwt", privateKey: config.privateKeyPem, kid: config.privateKeyKid }
      : { method: "client_secret_basic", clientSecret: config.clientSecret ?? "" },
  session: { secret: config.sessionSecret },
  baseUrl: config.baseUrl,
  scope: `openid profile email offline_access ${config.readScope} ${config.writeScope} ${config.adminScope}`,
  resources: [config.audience],
});

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function page(title: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title></head><body><h1>${esc(title)}</h1>${body}</body></html>`;
}

const app = new Hono<{ Variables: SigilenVariables }>();
app.use(sigilen(server));
app.onError((err, c) => {
  console.error(`${c.req.method} ${c.req.path}:`, err.message);
  return c.html(page("Error", "<p>Something went wrong.</p>"), 500);
});

app.get("/", (c) => {
  const auth = getSigilen(c);
  if (auth === null || !auth.isAuthenticated) {
    return c.html(
      page("Sigilen Quickstart", `<p><a href="/auth/login">Log in</a> · <a href="/auth/signup">Sign up</a></p>`),
    );
  }
  const user = auth.user ?? {};
  const name = typeof user["email"] === "string" ? user["email"] : (typeof user["name"] === "string" ? user["name"] : String(user["sub"] ?? "?"));
  return c.html(
    page(
      "Sigilen Quickstart",
      `<p>Signed in as ${esc(name)}.</p><p><a href="/profile">Profile</a> · <a href="/orders">Orders</a> · <a href="/admin">Admin</a></p>` +
        `<form method="post" action="/auth/logout"><button type="submit">Log out</button></form>`,
    ),
  );
});

app.get("/profile", requiresAuth(), (c) => {
  const auth = getSigilen(c);
  const claims = JSON.stringify(auth?.user ?? {}, null, 2);
  return c.html(page("Profile", `<pre>${esc(claims)}</pre><p><a href="/">Home</a></p>`));
});

async function callApi(path: string, init: RequestInit, auth: ReturnType<typeof getSigilen>): Promise<Response> {
  // requiresAuth() runs first, so auth is always set here.
  if (auth === null) throw new Error("not signed in");
  const access = await auth.getAccessToken({ resource: config.audience });
  if (access.tokenType !== "Bearer") throw new Error("This loopback example requires a bearer grant");
  const headers = new Headers(init.headers);
  headers.set("authorization", `${access.tokenType} ${access.accessToken}`);
  return fetch(`${config.apiUrl}${path}`, { ...init, headers, redirect: "manual", signal: AbortSignal.timeout(5000) });
}

app.get("/orders", requiresAuth(), async (c) => {
  const auth = getSigilen(c);
  const res = await callApi("/api/orders", {}, auth);
  if (!res.ok) {
    return c.html(page("Orders", `<p>Could not list orders (HTTP ${res.status}).</p><p><a href="/">Home</a></p>`));
  }
  const body = (await res.json()) as { orders?: { id: number; item: string; qty: number }[] };
  const items = (body.orders ?? []).map((o) => `<li>${esc(o.item)} × ${o.qty}</li>`).join("");
  return c.html(
    page(
      "Orders",
      `<ul>${items}</ul>` +
        `<form method="post" action="/orders"><input name="item" required maxlength="80"><input name="qty" type="number" value="1" min="1" max="999"><button type="submit">Create order</button></form>` +
        `<p><a href="/">Home</a></p>`,
    ),
  );
});

app.post("/orders", requiresAuth(), async (c) => {
  const auth = getSigilen(c);
  const form = await c.req.formData();
  const item = String(form.get("item") ?? "");
  const qty = Number(form.get("qty") ?? 1);
  const res = await callApi("/api/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ item, qty }),
  }, auth);
  if (!res.ok) {
    return c.html(page("Orders", `<p>Could not create order (HTTP ${res.status}).</p><p><a href="/orders">Orders</a></p>`));
  }
  return c.redirect("/orders");
});

app.get("/admin", requiresAuth(), async (c) => {
  const auth = getSigilen(c);
  const res = await callApi("/api/admin", {}, auth);
  if (res.status === 403) {
    return c.html(
      page("Admin", `<p>Forbidden — your access token lacks the admin scope (this is expected for the demo user).</p><p><a href="/">Home</a></p>`),
    );
  }
  if (!res.ok) {
    return c.html(page("Admin", `<p>Admin call failed (HTTP ${res.status}).</p><p><a href="/">Home</a></p>`));
  }
  const body = (await res.json()) as { admin?: boolean };
  return c.html(page("Admin", `<p>Admin access granted: ${String(body.admin ?? false)}</p><p><a href="/">Home</a></p>`));
});

serve({ fetch: app.fetch, port: config.webPort }, (info) => {
  console.log(`Web app on http://localhost:${info.port} (issuer ${config.issuer})`);
});
