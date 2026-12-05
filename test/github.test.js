const test = require("node:test");
const assert = require("node:assert/strict");

const adapter = import("../public/github.js");
const target = { token: "TOKEN_PLACEHOLDER", owner: "owner", repo: "repo", path: "notes/Ü & $.json", branch: "draft/one" };
const text = "Grüße, 10 € and $x_{i}^{2}$";

test("writeFile sends a SHA only for updates and returns the blob and commit SHAs", async (t) => {
  const { writeFile } = await adapter;
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ content: { sha: "new-blob" }, commit: { sha: "new-commit" } }, { status: 201 }));
  const options = { ...target, text, message: "Save workspace" };
  assert.deepEqual(await writeFile({ ...options, sha: "old-blob" }), { sha: "new-blob", commitSha: "new-commit" });
  await writeFile(options);

  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(url.href, "https://api.github.com/repos/owner/repo/contents/notes/%C3%9C%20%26%20%24.json");
  assert.equal(request.method, "PUT");
  assert.deepEqual(request.headers, {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer TOKEN_PLACEHOLDER",
    "X-GitHub-Api-Version": "2026-03-10",
    "Content-Type": "application/json",
  });
  const body = { message: "Save workspace", content: Buffer.from(text).toString("base64"), branch: "draft/one" };
  assert.deepEqual(JSON.parse(request.body), { ...body, sha: "old-blob" });
  assert.deepEqual(JSON.parse(fetch.mock.calls[1].arguments[1].body), body);
});

test("writeFile rejects a stale SHA without retrying", async (t) => {
  const { writeFile } = await adapter;
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ message: "Stale SHA" }, { status: 409 }));
  await assert.rejects(writeFile({ ...target, text, message: "Save workspace", sha: "old-blob" }), {
    status: 409, reason: "conflict",
  });
  assert.equal(fetch.mock.callCount(), 1);
});

test("writeFile reports a create race when GitHub requires an update SHA", async (t) => {
  const { writeFile } = await adapter;
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ message: 'Invalid request.\n\n"sha" wasn\'t supplied.' }, { status: 422 }));
  await assert.rejects(writeFile({ ...target, text, message: "Save workspace" }), { status: 422, reason: "conflict" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("readFile returns the blob SHA and decodes UTF-8 content with line breaks in base64", async (t) => {
  const { readFile } = await adapter;
  const content = Buffer.from(text).toString("base64").replace(/(.{12})/g, "$1\n");
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ content, sha: "blob", encoding: "base64" }));
  assert.deepEqual(await readFile(target), { text, sha: "blob" });
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(request.method, "GET");
  assert.equal(url.searchParams.get("ref"), "draft/one");
});

test("listFiles returns only file names, paths, and SHAs", async (t) => {
  const { listFiles } = await adapter;
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([
    { type: "file", name: "workspace.json", path: "docs/workspace.json", sha: "blob", size: 12 },
    { type: "dir", name: "archive", path: "docs/archive", sha: "tree" },
    { type: "symlink", name: "link", path: "docs/link", sha: "link" },
  ]));
  assert.deepEqual(await listFiles({ ...target, dir: "docs" }), [
    { name: "workspace.json", path: "docs/workspace.json", sha: "blob" },
  ]);
  assert.equal(fetch.mock.calls[0].arguments[0].href, "https://api.github.com/repos/owner/repo/contents/docs?ref=draft%2Fone");
});

test("the adapter distinguishes an invalid token and a missing file from other HTTP errors", async (t) => {
  const { readFile } = await adapter;
  for (const [status, reason] of [[401, "auth"], [404, "notfound"], [403, "http"]]) {
    const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}, { status }));
    await assert.rejects(readFile(target), { status, reason });
    fetch.mock.restore();
  }
});
