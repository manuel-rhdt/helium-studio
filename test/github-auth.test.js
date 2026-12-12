const test = require("node:test");
const assert = require("node:assert/strict");

const auth = import("../public/github-auth.js");
const server = import("../netlify/functions/github-exchange.mjs");
const origin = "https://studio.example";
const redirectUri = origin + "/auth/callback";
const clientId = "CLIENT_ID_PLACEHOLDER";
const pending = { kind: "commit", owner: "owner", repo: "repo", path: "workspace.json", branch: "main", sha: "blob", message: "Save" };
const text = '{"source":"Grüße € $x_{i}^{2}$"}';
const code = "CODE_PLACEHOLDER";
const accessToken = "ghu_" + "TOKEN_PLACEHOLDER";

function session() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("PKCE challenge matches the RFC 7636 vector", async () => {
  const { codeChallenge } = await auth;
  assert.equal(
    await codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  );
});

test("authorization restores the exact pending commit once and exchanges using its verifier", async (t) => {
  const { authorize, callbackUrl, takeAuthorization, codeChallenge, exchange, tokenRecord } = await auth;
  const storage = session();
  const url = new URL(await authorize({ clientId, origin, storage, search: "?gpu", pending, text }));
  assert.equal(url.origin + url.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(url.searchParams.get("redirect_uri"), redirectUri);
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const callback = new URL(callbackUrl(storage, origin, new URLSearchParams({ code, state: url.searchParams.get("state") })));
  assert.equal(callback.searchParams.has("gpu"), true);
  const params = new URLSearchParams(callback.hash.slice("#github-callback?".length));
  const restored = takeAuthorization(storage, params);
  assert.deepEqual(restored.pending, pending);
  assert.equal(restored.text, text);
  assert.equal(url.searchParams.get("code_challenge"), await codeChallenge(restored.verifier));
  assert.throws(() => takeAuthorization(storage, params), /state did not match/);

  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ access_token: accessToken, expires_in: 28800 }));
  assert.equal(await exchange(storage, restored), accessToken);
  const [endpoint, request] = fetch.mock.calls[0].arguments;
  assert.equal(endpoint, "/.netlify/functions/github-exchange");
  assert.deepEqual(JSON.parse(request.body), { code, verifier: restored.verifier });
  assert.equal(tokenRecord(storage).value, accessToken);
  assert.ok(tokenRecord(storage).expiresAt > Date.now());
});

test("state mismatch or cancellation discards the pending operation without an exchange or commit", async (t) => {
  const { authorize, takeAuthorization, exchange } = await auth;
  const fetch = t.mock.method(globalThis, "fetch");
  for (const error of [undefined, "access_denied"]) {
    const storage = session();
    const url = new URL(await authorize({ clientId, origin, storage, pending, text }));
    const params = new URLSearchParams({ code, state: "mismatch" });
    if (error) params.set("error", error);
    await assert.rejects(async () => exchange(storage, takeAuthorization(storage, params)),
      error ? /cancelled/ : /state did not match/);
    assert.throws(() => takeAuthorization(storage, url.searchParams), /state did not match/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("reconnecting preserves the selected project, its expected head and all three saved files", async () => {
  const { authorize, takeAuthorization } = await auth;
  const storage = session();
  const project = { target: { owner: "owner", repo: "repo", branch: "writing/draft", dir: "paper" }, head: "old-head" };
  const operation = { kind: "save-project", project };
  const files = { "main.md": "# Grüße", "style.css": "p { color: red }", "settings.json": '{"name":"Paper"}' };
  const url = new URL(await authorize({ clientId, origin, storage, pending: operation, text: files }));
  const result = takeAuthorization(storage, new URLSearchParams({ code, state: url.searchParams.get("state") }));
  assert.deepEqual(result.pending, operation);
  assert.deepEqual(result.text, files);
});

test("the server exchanges only from the configured origin and returns only the expiring user token", async (t) => {
  const { exchange: handler } = await server;
  const configuration = {
    GITHUB_CLIENT_ID: clientId,
    GITHUB_CLIENT_SECRET: "CLIENT_SECRET_PLACEHOLDER",
    GITHUB_CALLBACK_URL: redirectUri,
  };
  for (const [key, value] of Object.entries(configuration)) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    process.env[key] = value;
  }
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ access_token: accessToken, expires_in: 28800, refresh_token: "DISCARDED_PLACEHOLDER" }));
  const verifier = "A".repeat(43);
  const makeRequest = (site, body) => new Request(origin + "/.netlify/functions/github-exchange", {
    method: "POST",
    headers: { Origin: site, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal((await handler(makeRequest("https://other.example", { code, verifier }))).status, 403);
  assert.equal((await handler(makeRequest(origin, { code, verifier: "short" }))).status, 400);
  const response = await handler(makeRequest(origin, { code, verifier, redirect_uri: "https://other.example/callback" }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { access_token: accessToken, expires_in: 28800 });
  assert.equal(fetch.mock.callCount(), 1);
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://github.com/login/oauth/access_token");
  assert.equal(request.method, "POST");
  assert.deepEqual(Object.fromEntries(request.body), {
    client_id: clientId, client_secret: configuration.GITHUB_CLIENT_SECRET,
    code, code_verifier: verifier, redirect_uri: redirectUri,
  });
});
