import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { protectedResourceMetadataUrl } from "@sigilen/api";
import { sigilenAuth, requireScopes, getAuth, protectedResourceMetadata } from "@sigilen/api/hono";
import type { SigilenVariables } from "@sigilen/api/hono";
import { loadConfig } from "./config.js";

const config = loadConfig();

// The RFC 9728 document lives on the resource's own origin, so it can only be
// advertised and served when the audience is this API's URL. With an
// identifier audience (e.g. https://orders-api.quickstart.example) discovery
// is off and nothing is advertised.
let metadataUrl: string | null = null;
try {
  const derived = protectedResourceMetadataUrl(config.audience);
  if (new URL(derived).origin === new URL(config.apiUrl).origin) metadataUrl = derived;
} catch (e) {
  if (!(e instanceof TypeError)) throw e;
}

const authOptions = {
  issuer: config.issuer,
  audience: config.audience,
  // RFC 9728: 401 challenges advertise the metadata document for this audience.
  ...(metadataUrl !== null ? { resourceMetadataUrl: metadataUrl } : {}),
};

interface Order {
  readonly id: number;
  readonly item: string;
  readonly qty: number;
}
const orders: Order[] = [
  { id: 1, item: "book", qty: 2 },
  { id: 2, item: "pen", qty: 10 },
];
let nextId = 3;

const app = new Hono<{ Variables: SigilenVariables }>();
const auth = sigilenAuth(authOptions);

app.get("/health", (c) => c.json({ ok: true }));

if (metadataUrl !== null) {
  // Shares the authOptions SigilenApi instance; serves the document only when
  // the request's path and query match the derived metadata URL, else 404.
  const metadata = protectedResourceMetadata(authOptions, {
    scopesSupported: [config.readScope, config.writeScope, config.adminScope],
    resourceName: "Orders Quickstart API",
  });
  app.get("/.well-known/oauth-protected-resource", metadata);
  app.get("/.well-known/oauth-protected-resource/*", metadata);
}

app.get("/api/me", auth, (c) => {
  const a = getAuth(c);
  return c.json({
    sub: a?.subject,
    client_id: a?.clientId,
    scopes: [...(a?.scopes ?? [])],
    organization: a?.organization ?? null,
    binding: a?.binding,
  });
});

app.get("/api/orders", auth, requireScopes(config.readScope), (c) => c.json({ orders }));

app.post("/api/orders", auth, requireScopes(config.writeScope), async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  const item = typeof body === "object" && body !== null ? String((body as Record<string, unknown>)["item"] ?? "") : "";
  const qtyRaw = typeof body === "object" && body !== null ? Number((body as Record<string, unknown>)["qty"] ?? 1) : 1;
  if (item === "" || item.length > 80 || !Number.isFinite(qtyRaw) || qtyRaw < 1 || qtyRaw > 999) {
    return c.json({ error: "invalid_order" }, 400);
  }
  const order: Order = { id: nextId++, item, qty: Math.floor(qtyRaw) };
  orders.push(order);
  return c.json({ order }, 201);
});

app.get("/api/admin", auth, requireScopes(config.adminScope), (c) => c.json({ admin: true }));

serve({ fetch: app.fetch, port: config.apiPort }, (info) => {
  console.log(`Orders API on http://localhost:${info.port} (audience ${config.audience})`);
});
