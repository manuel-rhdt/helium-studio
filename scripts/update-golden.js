#!/usr/bin/env node
// Writes the expected output of the golden corpus (test/golden/*.md -> *.html and *.model.json).
// Run it after a change that is meant to alter the output, and review the diff:
//   node scripts/update-golden.js
const fs = require("node:fs");
const path = require("node:path");
const { goldenOutputs, goldenNames, goldenDir } = require("../test/golden-helpers.js");

(async () => {
for (const name of goldenNames()) {
  const { html, model } = await goldenOutputs(name);
  fs.writeFileSync(path.join(goldenDir, `${name}.html`), html);
  fs.writeFileSync(path.join(goldenDir, `${name}.model.json`), `${JSON.stringify(model, null, 2)}\n`);
  console.log(`updated ${name}`);
}
})();
