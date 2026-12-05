const test = require("node:test");
const assert = require("node:assert/strict");
const { render, TemplateError } = require("../public/template.js");

test("variables, dotted paths and braces", () => {
  assert.equal(render("a $x$ ${y} $m.k$", { x: "1", y: 2, m: { k: "<b>" } }), "a 1 2 <b>");
  assert.equal(render("[$nope$]", {}), "[]");
});

test("dollar escape and comments", () => {
  assert.equal(render("cost $$5", {}), "cost $5");
  assert.equal(render("a$-- hidden\nb", {}), "a\nb");
  assert.equal(render("  $-- whole line\nb", {}), "b");
});

test("if, elseif, else", () => {
  const t = "$if(a)$A$elseif(b)$B$else$C$endif$";
  assert.equal(render(t, { a: "x" }), "A");
  assert.equal(render(t, { b: "x" }), "B");
  assert.equal(render(t, {}), "C");
  assert.equal(render(t, { a: [], b: false }), "C");
});

test("for with separator, lists, single values and maps", () => {
  assert.equal(render("$for(a)$$a$$sep$, $endfor$", { a: ["x", "y", "z"] }), "x, y, z");
  assert.equal(render("$for(a)$$a$$endfor$", { a: "one" }), "one");
  assert.equal(render("$for(p)$$p.n$/$it.n$;$endfor$", { p: [{ n: 1 }, { n: 2 }] }), "1/1;2/2;");
  assert.equal(render("$for(a)$x$endfor$", {}), "");
});

test("control directives alone on a line take the line", () => {
  const t = "<div>\n$if(a)$\n  <p>$a$</p>\n$endif$\n</div>\n";
  assert.equal(render(t, { a: "hi" }), "<div>\n  <p>hi</p>\n</div>\n");
  assert.equal(render(t, {}), "<div>\n</div>\n");
});

test("partials: templates share the variables, html is inserted as it is", () => {
  const partial = (name) => (name === "p" ? { text: "[$x$]" } : name === "h" ? { html: "<i>$x$</i>" } : undefined);
  assert.equal(render("$p()$ $h()$", { x: "1" }, { partial }), "[1] <i>$x$</i>");
  assert.throws(() => render("$q()$", {}, { partial, name: "t.html" }), /t\.html, line 1: no partial `q\(\)`/);
  assert.throws(() => render("$r()$", {}, { partial: () => ({ text: "$r()$" }) }), /includes itself/);
});

test("errors name the line", () => {
  assert.throws(() => render("a\n$if(x)$\nb", {}, { name: "t.html" }), (e) => e instanceof TemplateError && /t\.html, line 2: `if` is never closed/.test(e.message));
  assert.throws(() => render("$endif$", {}), /line 1: `endif` without/);
  assert.throws(() => render("a\nb $ c", {}), /line 2: a `\$` that does not start/);
  assert.throws(() => render("$x/uppercase$", {}), /unknown directive/);
  assert.throws(() => render("$sep$", {}), /`sep` outside/);
});

test("prototype keys are not variables", () => {
  assert.equal(render("$constructor$$toString.x$", {}), "");
});

const markdown = require("../public/markdown.js");
const pipeline = require("../public/pipeline.js");

const file = (text) => ({ contents: Buffer.from(text).toString("base64") });
const run = (source, files = {}) =>
  pipeline.build({ source, name: "t", template: "", styleValues: {}, files: new Map(Object.entries(files).map(([k, v]) => [k, file(v)])) });

test("the default shell through the engine is assemble()", () => {
  const parts = markdown.renderBody("---\ntitle: T\nauthor: [A, {name: B, affiliation: C}]\nabstract: Hello\nx: y\n---\n\nText $a$.\n");
  const out = require("../public/template.js").render(markdown.DEFAULT_SHELL, markdown.templateVariables(parts), {
    partial: (name) => (name === "header" ? { html: markdown.headerHtml(parts) } : undefined),
  });
  assert.equal(out, markdown.assemble(parts));
});

test("template variables are prepared HTML", () => {
  const v = markdown.templateVariables(markdown.renderBody("---\ntitle: 'On $x<y$ & *more*'\nauthor: [A, {name: B, affiliation: C}]\ndraft: true\nnote: 'a <b>'\n---\nbody\n"));
  assert.equal(v.pagetitle, "On x&lt;y &amp; more");
  assert.match(v.title, /<em>more<\/em>/);
  assert.deepEqual(v.author.map((a) => a.name), ["A", "B"]);
  assert.equal(v.author[1].affiliation, "C");
  assert.equal(v.draft, true);
  assert.deepEqual(v.fields.map((f) => f.key), ["draft", "note"]);
  assert.match(v.body, /<p>body<\/p>/);
});

test("template: in the front matter, with a partial next to it", async () => {
  const files = {
    "assets/shell.html": "<article class=\"$lang$\">\n$if(title)$\n<h1>$title$</h1>\n$endif$\n$for(author)$$author.name$$sep$ & $endfor$\n$footer()$\n$body$</article>\n",
    "assets/footer.html": "<footer>$pagetitle$</footer>",
  };
  const { html, errors } = await run("---\ntemplate: assets/shell.html\ntitle: Hi\nauthor: [A, B]\nlang: de\n---\nText\n", files);
  assert.deepEqual(errors, []);
  assert.match(html, /<body>\n<article class="de">\n<h1>Hi<\/h1>\nA & B\n<footer>Hi<\/footer>\n<p>Text<\/p>\n<\/article>\n<\/body>/);
});

test("a template that cannot be used falls back to the default shell and says so", async () => {
  let r = await run("---\ntemplate: assets/none.html\n---\nText\n");
  assert.match(r.errors[0], /template: assets\/none\.html not found/);
  assert.match(r.html, /<main>\n<p>Text<\/p>/);
  r = await run("---\ntemplate: assets/s.html\n---\nText\n", { "assets/s.html": "a\n$if(x)$\n" });
  assert.match(r.errors[0], /assets\/s\.html, line 2: `if` is never closed.*default shell/);
  assert.match(r.html, /<main>/);
  assert.doesNotMatch(r.html, /class="template"/);
});

test("defaults: files stand beneath the front matter", async () => {
  const files = {
    "assets/a.yaml": "lang: fr\ntemplate: assets/s.html\ntitle: From defaults\n",
    "assets/b.yaml": "lang: de\nextra: b\n",
    "assets/s.html": "<p>$lang$ $title$ $extra$</p>$body$",
  };
  const { html, errors } = await run("---\ndefaults: [assets/a.yaml, assets/b.yaml]\ntitle: Mine\n---\nText\n", files);
  assert.deepEqual(errors, []);
  assert.match(html, /<p>fr Mine b<\/p>/);
  const missing = await run("---\ndefaults: assets/none.yaml\n---\nText\n");
  assert.match(missing.errors[0], /defaults: assets\/none\.yaml not found/);
  const bad = await run("---\ndefaults: assets/bad.yaml\n---\nText\n", { "assets/bad.yaml": "a: [\n" });
  assert.match(bad.errors[0], /^assets\/bad\.yaml: /);
  assert.doesNotMatch(missing.html, /class="defaults"/);
});

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
test("css: entries come after the base style, urls are embedded, references are reported", async () => {
  const files = new Map([
    ["assets/print/print.css", { contents: Buffer.from("body { background: url(../bg.png); }\n.x { background: url('missing.png'); }\n.y { background: url(https://e.org/a.png); }").toString("base64") }],
    ["assets/bg.png", { contents: PNG }],
  ]);
  const r = await pipeline.build({
    source: "---\ncss: [assets/print/print.css, assets/gone.css]\nbibliography: assets/refs.bib\n---\n![a](assets/bg.png) ![b](assets/nope.png) ![c](https://e.org/x.png)\n",
    name: "t", template: "", styleValues: {}, files,
  });
  assert.match(r.css, /\/\* assets\/print\/print\.css \*\/\nbody \{ background: url\("data:image\/png;base64,/);
  assert.match(r.css, /url\('missing\.png'\)/);
  assert.match(r.css, /https:\/\/e\.org\/a\.png/);
  assert.ok(r.errors.some((e) => /assets\/print\/print\.css: missing\.png not found/.test(e)));
  assert.ok(r.errors.some((e) => /css: assets\/gone\.css not found/.test(e)));
  const got = Object.fromEntries(r.references.map((x) => [`${x.kind} ${x.path}`, x.found]));
  assert.deepEqual(got, {
    "image assets/bg.png": true,
    "image assets/nope.png": false,
    "css assets/print/print.css": true,
    "css url assets/print/missing.png": false,
    "css url assets/bg.png": true,
    "css assets/gone.css": false,
    "bibliography assets/refs.bib": false,
  });
});
