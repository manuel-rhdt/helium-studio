const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const assets = require("../public/workspace-assets.js");
const workspace = require("../public/workspace.js");
const markdown = require("../public/markdown.js");

test("a workspace attachment keeps binary bytes and its Git blob identity", async () => {
  const bytes = Buffer.from([255, 128, 10, 0]);
  const file = await assets.asset("assets/Figure (1) #a.png", bytes);
  const expected = crypto.createHash("sha1").update("blob 4\0").update(bytes).digest("hex");
  assert.equal(file.sha, expected);
  assert.equal(file.contents, bytes.toString("base64"));
  assert.deepEqual(assets.decode(file.contents), new Uint8Array(bytes));
  assert.equal(assets.href(file.path), "assets/Figure%20%281%29%20%23a.png");
  await assert.rejects(assets.asset("assets/../file.png", bytes), /Invalid workspace file path/);
});

test("Markdown resolves an attached image without changing its alt text or external image URLs", () => {
  const path = "assets/Nürnberg #1.png";
  const contents = "AAAA";
  const files = new Map([[path, { contents }]]);
  const source = `![A figure](${assets.href(path)}) ![Remote](https://example.test/remote.png)`;
  const { html } = markdown.renderDocument(source, { resolveImage: (src) => assets.imageUrl(src, files) });
  assert.match(html, /src="data:image\/png;base64,AAAA" alt="A figure"/);
  assert.match(html, /src="https:\/\/example.test\/remote.png" alt="Remote"/);
  assert.equal(assets.imageUrl("/" + assets.href(path), files), undefined);
  assert.equal(assets.imageUrl("assets/%ZZ.png", files), undefined);
});

test("workspace backups round-trip attachments, including an explicit empty file list", () => {
  const doc = { name: "Paper", templateId: "default", styleValues: {}, source: "Text", template: "" };
  const files = [{ path: "assets/file.bin", contents: "AP8=", id: "local-cache-id" }];
  const parse = (text) => workspace.parse([{ name: "workspace.json", text }]);
  assert.deepEqual(parse(workspace.serialize(doc, files)), { ...doc, assets: [{ path: "assets/file.bin", contents: "AP8=" }] });
  assert.deepEqual(parse(workspace.serialize(doc, [])), { ...doc, assets: [] });
  assert.deepEqual(parse(workspace.serialize(doc)), doc);
});
