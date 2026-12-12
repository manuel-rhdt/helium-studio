const test = require("node:test");
const assert = require("node:assert/strict");
const codeMirror = require("codemirror/addon/runmode/runmode.node.js");

for (const mode of ["xml", "javascript", "css", "htmlmixed", "markdown", "yaml", "clike", "php"]) {
  require(`codemirror/mode/${mode}/${mode}.js`);
}
require("codemirror/addon/mode/overlay.js");
require("../public/editor-markdown.js")(codeMirror);

function tokens(source) {
  const result = [];
  codeMirror.runMode(source, "helium-markdown", (text, style, line) => {
    if (line !== undefined) result.push({ text, styles: style?.split(" ") ?? [], line });
  });
  return result;
}

test("closing a Markdown code fence with a trailing tab restores heading and emphasis styles", () => {
  const fence = "```";
  const source = ["# Headers", "", fence, "# Example heading", fence + "\t", "", "## Actual heading", "", "**Strong**"].join("\n");
  const result = tokens(source);
  assert.ok(result.some(({ text, styles }) => text.includes("Example heading") && styles.includes("comment")));
  const heading = result.filter(({ line }) => line === 6);
  assert.equal(heading.map(({ text }) => text).join(""), "## Actual heading");
  assert.ok(heading.every(({ styles }) => styles.includes("header-2")));
  assert.ok(result.some(({ text, styles }) => text.includes("Strong") && styles.includes("strong")));
  assert.equal(result.filter(({ line }) => line === 4).map(({ text }) => text).join(""), fence + "\t");
});

test("the editor uses C#, PHP, and JavaScript modes in tagged Markdown fences", () => {
  const fence = "```";
  const source = [
    fence + "c#", "namespace Example;", fence + " \t",
    fence + "php", "require_once 'sample.php';", fence,
    fence + "js", "const value = 2;", fence,
  ].join("\n");
  const result = tokens(source);
  for (const keyword of ["namespace", "require_once", "const"]) {
    assert.ok(result.some(({ text, styles }) => text === keyword && styles.includes("keyword")), keyword);
  }
});

test("Markdown strikethrough is highlighted outside code fences", () => {
  assert.ok(tokens("~~Dismissed~~").some(({ text, styles }) => text.includes("Dismissed") && styles.includes("strikethrough")));
});

test("front matter and math are highlighted without treating code as math", () => {
  const source = ["---", "title: Example", "---", "", "Inline $x^2$ and \\$5.", "",
    "$$", "\\int_0^1 x dx", "$$", "", "`$x$`", "", "```js", "const price = '$10$';", "```", "", "## After"].join("\n");
  const result = tokens(source);
  assert.ok(result.some(({ text, styles, line }) => line === 1 && text.includes("title") && styles.includes("atom")));
  assert.ok(result.some(({ text, styles, line }) => line === 4 && text.includes("$x^2$") && styles.includes("math")));
  assert.ok(result.some(({ styles, line }) => line === 7 && styles.includes("math")));
  assert.ok(!result.some(({ styles, line }) => [10, 13].includes(line) && styles.includes("math")));
  assert.ok(result.some(({ styles, line }) => line === 16 && styles.includes("header-2")));
});
