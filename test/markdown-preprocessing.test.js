const test = require("node:test");
const assert = require("node:assert/strict");
const pipeline = require("../public/pipeline.js");
const workspace = require("../public/workspace.js");
const storage = require("../public/storage.js");

test("turning Markdown preprocessing off sends the unchanged source to the renderer", async () => {
  const source = '<!doctype html><html><head><style>@page { size: A5 }</style></head><body><p>*literal*</p></body></html>';
  const document = { source, template: "", styleValues: {} };
  const raw = await pipeline.build({ ...document, markdownPreprocessing: false });
  assert.equal(raw.html, source);
  const markdown = await pipeline.build({ ...document, markdownPreprocessing: true });
  assert.notEqual(markdown.html, source);
  assert.equal(document.source, source);
});

test("workspace settings preserve the toggle and old files enable Markdown", () => {
  const doc = { name: "Example", templateId: "default", styleValues: {}, source: "text", template: "", markdownPreprocessing: false };
  const files = workspace.files(doc);
  assert.equal(workspace.parse([{ name: "settings.json", text: files["settings.json"] }]).markdownPreprocessing, false);
  assert.equal(workspace.parse([{ name: "workspace.json", text: files["workspace.json"] }]).markdownPreprocessing, false);
  assert.equal(workspace.parse([{ name: "settings.json", text: '{"styleValues":{}}' }]).markdownPreprocessing, undefined);
  assert.ok(storage.DOC_FIELDS.includes("markdownPreprocessing"));
});

test("HTML fragments use template and custom CSS; complete documents pass through", async () => {
  const source = '<p class="sample">Hello</p>';
  const template = ".sample { color: red }";
  const customCss = ".sample { color: blue }";
  const document = { source, template, customCss, name: "Example", styleValues: {}, markdownPreprocessing: false };
  const fragment = await pipeline.build({ ...document, completeHtml: false });
  assert.match(fragment.html, /<main>\s*<p class="sample">Hello<\/p>/);
  assert.ok(fragment.css.indexOf(template) < fragment.css.indexOf(customCss));
  const direct = await pipeline.build({ ...document, completeHtml: true });
  assert.equal(direct.html, source);
  assert.equal(direct.css, "");
  const settings = workspace.parse([{ name: "settings.json", text: workspace.files(document)["settings.json"] }]);
  assert.equal(settings.customCss, customCss);
});
