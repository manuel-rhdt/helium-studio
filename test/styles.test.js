const test = require("node:test");
const assert = require("node:assert/strict");
const styles = require("../public/styles.js");
require("../public/default-template.js");
const TEMPLATE = globalThis.HELIUM_DEFAULT_TEMPLATE;

const settingsBlock = (yaml) => `/* @settings\n${yaml}\n*/\n`;

test("the default template parses without errors", () => {
  const { sections, errors } = styles.parseTemplate(TEMPLATE);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    sections.map((s) => s.name),
    ["Page", "Body text", "Headings", "Code", "Block quotes", "Links"],
  );
  const ids = sections.flatMap((s) => s.settings.map((x) => x.id));
  assert.equal(new Set(ids).size, ids.length);
});

test("every variable the default template uses is a setting", () => {
  const { sections } = styles.parseTemplate(TEMPLATE);
  const ids = new Set(sections.flatMap((s) => s.settings.map((x) => x.id)));
  const css = TEMPLATE.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, name] of css.matchAll(/var\(--([\w-]+)/g)) assert.ok(ids.has(name), name);
});

test("setting types and their values", () => {
  const template = settingsBlock(`name: S
id: s
settings:
  - { id: n, title: N, type: variable-number, default: 5, min: 0, max: 10, format: pt }
  - { id: sl, title: Sl, type: variable-number-slider, default: 0.5, min: 0, max: 1, step: 0.1 }
  - { id: sel, title: Sel, type: variable-select, default: b, options: [a, b] }
  - { id: col, title: Col, type: variable-color, default: "#AABBCC" }
  - { id: txt, title: Txt, type: variable-text, default: 'say "hi"', quotes: true }
  - { id: tog, title: Tog, type: class-toggle, default: true }
  - { id: cls, title: Cls, type: class-select, default: x, allowEmpty: true, options: [{ label: X, value: x }] }
  - { title: Head, type: heading, level: 2 }
  - { title: Note, description: Some text, type: info-text }`);
  const { sections, errors } = styles.parseTemplate(template);
  assert.deepEqual(errors, []);
  assert.equal(sections[0].settings.length, 9);
  assert.deepEqual(styles.defaults(sections), { n: 5, sl: 0.5, sel: "b", col: "#aabbcc", txt: 'say "hi"', tog: true, cls: "x" });

  const { css, classes } = styles.build(template, { n: 7, tog: false, cls: "" });
  assert.match(css, /--n: 7pt;/);
  assert.match(css, /--sl: 0.5;/);
  assert.match(css, /--sel: b;/);
  assert.match(css, /--col: #aabbcc;/);
  assert.match(css, /--txt: "say \\"hi\\"";/);
  assert.doesNotMatch(css, /--tog|--cls/);
  assert.deepEqual(classes, []);
  assert.deepEqual(styles.build(template, {}).classes, ["tog", "x"]);
});

test("saved values are checked against the settings", () => {
  const { sections } = styles.parseTemplate(TEMPLATE);
  const values = styles.resolve(sections, {
    "page-margin-top": 40,
    "page-margin-left": "wide",
    "body-size": 999,
    "body-color": "red",
    "body-align": "center",
    "page-numbers": "page-numbers-right",
    unknown: 1,
  });
  const defaults = styles.defaults(sections);
  assert.equal(values["page-margin-top"], 40);
  assert.equal(values["page-margin-left"], defaults["page-margin-left"]);
  assert.equal(values["body-size"], 30, "clamped to the maximum");
  assert.equal(values["body-color"], defaults["body-color"]);
  assert.equal(values["body-align"], defaults["body-align"]);
  assert.equal(values["page-numbers"], "page-numbers-right");
  assert.equal(values.unknown, undefined);
  assert.deepEqual(styles.resolve(sections, null), defaults);
});

test("broken settings are reported and the rest is kept", () => {
  const template =
    settingsBlock("name: A\nid: a\nsettings:\n  - { id: ok, title: Ok, type: variable-color, default: '#000000' }\n  - { id: bad, type: color-gradient }\n  - { id: ok, title: Twice, type: class-toggle }") +
    settingsBlock("name: [unclosed") +
    settingsBlock("name: B\nid: b\nsettings:\n  - { id: n, title: N, type: variable-number }");
  const { sections, errors } = styles.parseTemplate(template);
  assert.equal(errors.length, 4, errors.join("\n"));
  assert.deepEqual(sections.map((s) => s.settings.map((x) => x.id)), [["ok"], []]);
});

test("var() is filled in only inside @page rules", () => {
  const css = `@page { margin: var(--m) var(--x, 3mm); @bottom-center { color: var(--c); } }
p { margin: var(--m); }
@page named { margin: var(--m); }`;
  const out = styles.fillPageRules(css, { m: "1cm", c: "#123456" });
  assert.equal(
    out,
    `@page { margin: 1cm 3mm; @bottom-center { color: #123456; } }
p { margin: var(--m); }
@page named { margin: 1cm; }`,
  );
});

test("the default template reflects the settings", () => {
  const { css, classes } = styles.build(TEMPLATE, {
    "page-margin-top": 30,
    "page-numbers": "page-numbers-right",
    "body-font": '"TeX Gyre Heros", sans-serif',
    "link-underline": false,
  });
  assert.match(css, /@page \{\n  margin: 30mm 25mm 25mm 25mm;/);
  assert.match(css, /--body-font: "TeX Gyre Heros", sans-serif;/);
  assert.match(css, /--heading-font: var\(--body-font\);/);
  assert.deepEqual(classes, ["page-numbers-right"]);
});

test("document wraps the body, sets the classes and escapes the title", () => {
  const html = styles.buildDocument("<p>x</p>\n", TEMPLATE, {}, "A & <B>");
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<title>A &amp; &lt;B&gt;<\/title>/);
  assert.match(html, /<body class="page-numbers-center link-underline">\n<p>x<\/p>\n<\/body>/);
});

test("every font option of the default template ends with a generic family", () => {
  const { sections } = styles.parseTemplate(TEMPLATE);
  const fonts = sections.flatMap((s) => s.settings).filter((x) => /font/.test(x.id));
  for (const setting of fonts) {
    for (const { value } of setting.options) {
      if (value.startsWith("var(")) continue;
      assert.match(value, /, (serif|sans-serif|monospace)$/, value);
    }
  }
});

test("every template parses, and every variable it uses is one of its settings", () => {
  for (const file of ["letter", "article", "report"]) require(`../public/templates/${file}.js`);
  const templates = globalThis.HELIUM_TEMPLATES;
  assert.deepEqual(templates.map((t) => t.id), ["default", "letter", "article", "report"]);
  for (const template of templates) {
    const { sections, errors } = styles.parseTemplate(template.css);
    assert.deepEqual(errors, [], template.id);
    const ids = new Set(sections.flatMap((s) => s.settings.map((x) => x.id)));
    const css = template.css.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, name] of css.matchAll(/var\(--([\w-]+)/g)) assert.ok(ids.has(name), `${template.id}: --${name}`);
  }
});
