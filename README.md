# Sigilen quickstart: server-side login + protected API

A minimal end-to-end example: a server-rendered web app signs users in with
[`@sigilen/server`](https://github.com/Tanver-Hasan/sigilen-server-nodejs), then
calls an Orders API on their behalf; the API verifies access tokens and enforces
scopes with [`@sigilen/api`](https://github.com/Tanver-Hasan/sigilen-api-nodejs).

```
browser ──► web app :3000 (@sigilen/server) ──► Orders API :8787 (@sigilen/api)
                │                                    │
                └────── Sigilen tenant (OIDC + JWKS) ◄┘
```

- `/` — sign-in/out links, or the signed-in user's email.
- `/profile` — user claims (no tokens are ever rendered or logged).
- `/orders` — lists `GET /api/orders` (`orders:read`) and creates an order with
  `POST /api/orders` (`orders:write`) using `getAccessToken({ resource })`.
- `/admin` — calls `GET /api/admin` (`orders:admin`); the demo user gets a 403,
  which is the point.

## Requirements

- Node.js 22 or later.
- A Sigilen tenant (see [Registering in the console](#registering-in-the-sigilen-console)).

## Install

```sh
npm install
```

The lockfile pins the built GitHub releases of
[`@sigilen/server` alpha.1](https://github.com/Tanver-Hasan/sigilen-server-nodejs/releases/tag/v0.1.0-alpha.1)
and [`@sigilen/api` alpha.0](https://github.com/Tanver-Hasan/sigilen-api-nodejs/releases/tag/v0.1.0-alpha.0).
No SDK checkout or local linking is needed. This loopback demo uses bearer
grants and a separate audience identifier. For DPoP use an HTTPS API at
the resource origin and call `grant.fetch()` instead of setting a header.

## Registering in the Sigilen console

Three objects are needed:

1. **An API** with audience (resource identifier)
   `https://orders-api.quickstart.example` — any stable identifier works — and
   three scopes: `orders:read`, `orders:write`, `orders:admin`.
2. **A regular web application** (confidential):
   - redirect URI `http://localhost:3000/auth/callback`,
   - post-logout URI `http://localhost:3000/`,
   - client authentication `private_key_jwt` (upload the public JWK — see
     below) or `client_secret_basic`,
   - allowed to request the API's three scopes.
3. **A role** granting `orders:read` and `orders:write` but **not**
   `orders:admin`, assigned to your test user — so `/admin` shows the 403 path.

### Generating a key pair for `private_key_jwt`

This snippet needs no dependencies (Node ≥ 22 WebCrypto) — it writes `key.pem`
and prints the public JWK to paste into the console:

```sh
node --input-type=module -e "
const { generateKeyPair, exportPKCS8, exportJWK } = await import('jose');
const { writeFileSync } = await import('node:fs');
const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
writeFileSync('key.pem', await exportPKCS8(privateKey));
const jwk = await exportJWK(publicKey);
jwk.kid = 'quickstart-1'; jwk.alg = 'ES256'; jwk.use = 'sig';
console.log(JSON.stringify(jwk, null, 2));
"
```

(`jose` is already installed as a transitive dependency of the SDKs.) Save the
printed JWK as the client's public key, keep `key.pem` next to `.env`, and set
`SIGILEN_PRIVATE_KEY_PATH=key.pem` and `SIGILEN_PRIVATE_KEY_KID=quickstart-1`.
`key.pem` is git-ignored via `*.pem`.

## Configure

```sh
cp .env.example .env
node -e "console.log(crypto.randomBytes(32).toString('base64url'))"  # SESSION_SECRET
```

Fill in `.env` — every key is documented in `.env.example`. Exactly one of
`SIGILEN_CLIENT_SECRET` / `SIGILEN_PRIVATE_KEY_PATH` must be set.

## Run

```sh
npm run dev        # both servers; Ctrl-C stops them
# or individually:
npm run start:api  # Orders API on :8787
npm run start:web  # web app on :3000
```

Open http://localhost:3000, log in, then visit Orders and Admin.

### About the RFC 9728 metadata document

The API serves `/.well-known/oauth-protected-resource` — and advertises it in
401 challenges — only when `API_AUDIENCE` is the API's own URL (for example
`http://localhost:8787`). The default audience is just an identifier, so
discovery is off and the route returns 404. This is normal.

## End-to-end tests

```sh
npx playwright install chromium   # once
npm run test:e2e
```

The suite signs a real user in through the hosted login page, exercises the
orders flow and the 403, then signs out. It needs `E2E_USERNAME`/`E2E_PASSWORD`
in `.env`; without them (or without `.env`) it skips with a clear message. An
API-only check (`/api/orders` without a token → 401 `Bearer` challenge) runs
whenever the servers are up.

## Troubleshooting

- **Redirect URI mismatch / `invalid_request` after login** — the client's
  redirect URI must be exactly `http://localhost:3000/auth/callback`.
- **`invalid_client` at the callback** — wrong client secret, or the uploaded
  public JWK doesn't match `SIGILEN_PRIVATE_KEY_PATH` (check the `kid` too).
- **401 from the API** — the client isn't allowed to request the API's scopes,
  or `API_AUDIENCE` doesn't match the registered audience.
- **403 on /admin** — expected: the demo role deliberately lacks `orders:admin`.
