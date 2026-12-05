// Shared by test/golden.test.js and scripts/update-golden.js: renders each document of the golden
// corpus (test/golden/*.md) with the Markdown stage.
const fs = require("node:fs");
const path = require("node:path");
const markdown = require("../public/markdown.js");

const goldenDir = path.join(__dirname, "golden");
const goldenNames = () =>
  fs.readdirSync(goldenDir).filter((file) => file.endsWith(".md")).map((file) => file.slice(0, -3)).sort();

function goldenOutputs(name) {
  const source = fs.readFileSync(path.join(goldenDir, `${name}.md`), "utf8");
  const { body_html, model, errors } = markdown.renderBody(source, {});
  return { html: markdown.assemble({ body_html, model }), body_html, model: { ...model, errors } };
}

module.exports = { goldenDir, goldenNames, goldenOutputs };
