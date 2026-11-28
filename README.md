# Helium Studio

An Overleaf-style editor: write Markdown with TeX math on the left, get a PDF on the right. Everything runs in
the browser: the PDF is made by [umbruch](https://github.com/manuel-rhdt/umbruch) (Helium) compiled to
WebAssembly, so there is no server-side code and no document leaves the machine.

- `public/` – the static site, no build step:
  - `markdown.js` – Markdown ([markdown-it](https://github.com/markdown-it/markdown-it)) with `$…$` and
    `$$…$$` math converted to MathML by [Temml](https://temml.org)
  - `styles.js` – style templates: reads the `@settings` of a style sheet and builds the document's CSS
  - `default-template.js`, `templates/*.js` – the style templates (default, letter, two-column article,
    report), each with an example document
  - `app.js`, `index.html`, `style.css` – CodeMirror editor, **Style**/**Outline** sidebar, pdf.js viewer
  - `render-worker.js` – a module worker that loads umbruch and turns `{ html }` into `{ pdf, log, ms }`
  - `umbruch/` – the WebAssembly package (`umbruch_wasm.js`, `umbruch_wasm_bg.wasm`); not in git,
    `scripts/fetch-umbruch.sh` puts it there
- `scripts/fetch-umbruch.sh` – downloads the umbruch release that the site ships

The page turns the Markdown and the style settings into one HTML document and hands it to the worker. The
**HTML** switch above the editor shows that generated document (read-only). Raw HTML inside the Markdown
passes through.

## How umbruch runs

`umbruch_wasm` (in the umbruch repository) wraps the layout engine and PDF writer: `render(html)` returns the PDF
bytes and the warnings. The fonts are built into the module, and the browser build has no file system and no
system fonts, so the output is the same on every machine and only `data:` URIs load (images, `@font-face`).
A render runs in a Web Worker so that typing is never blocked. The worker is started on the first compile,
which downloads and compiles the module (about 16 MB, 6 MB compressed; the browser caches it), and is replaced
if the engine crashes or a render takes longer than 60 s.

`scripts/fetch-umbruch.sh` downloads the newest [release](https://github.com/manuel-rhdt/umbruch/releases)
(`umbruch-wasm-<tag>.tar.gz`) and checks its SHA-256 against the `.sha256` file published with it. To pin a
release, run `UMBRUCH_VERSION=v0.5.4 scripts/fetch-umbruch.sh`. To try a build from a checkout of umbruch, run
`umbruch_wasm/build.sh` there and then `UMBRUCH_PKG=/path/to/umbruch/umbruch_wasm/pkg scripts/fetch-umbruch.sh`.

## Scripts without a built-in font

The module does not contain the large Noto fallback fonts, so CJK, emoji and the less common scripts (Arabic,
Indic, ...) are not drawn: the log lists the characters that had no font. Latin, Greek, Cyrillic and math are
covered. A build with those fonts is 32 MB (`umbruch_wasm/build.sh --features embedded-fonts` in umbruch;
use it with `UMBRUCH_PKG`). Loading them on demand is not implemented yet.

## Style templates

The look of a document comes from one style sheet, which the **CSS** switch above the editor shows and edits.
Its `/* @settings ... */` comments declare the settings that the **Style** sidebar shows, in the format of
Obsidian's [Style Settings](https://github.com/mgmeyers/obsidian-style-settings) plugin: each comment is a YAML
document with a `name`, an `id`, optionally `collapsed: true`, and a list of `settings`.

```css
/* @settings
name: Body text
id: body
settings:
  - id: body-size
    title: Font size
    type: variable-number
    default: 11
    min: 6
    max: 30
    step: 0.5
    format: pt
  - id: link-underline
    title: Underline links
    type: class-toggle
    default: true
*/
body { font-size: var(--body-size); }
body.link-underline a { text-decoration: underline; }
```

The setting types are `variable-number`, `variable-number-slider`, `variable-select`, `variable-color` and
`variable-text`, which become the custom property `--<id>` (with `format` as the unit), `class-toggle` and
`class-select`, which put a class on `<body>`, and `heading` and `info-text`, which only add text to the sidebar.
Compared with Style Settings, numbers may have `min`, `max` and `step`, colours are `#rrggbb` only, and the
other types (`color-gradient`, colour formats, `variable-themed-color`) are not supported. A block or setting
that cannot be read is listed in the sidebar and left out.

The values are added after the style sheet as one `:root` block. umbruch does not resolve `var()` in `@page`
rules, so there the studio fills in the values of the settings itself (other custom properties are not
available in `@page`). To change the pages with a class, use named pages, as the default style sheet does for
the page numbers: `body.page-numbers-right { page: numbered-right; }` with `@page numbered-right { ... }`.

### The templates

The **Template** menu in the Style sidebar replaces the style sheet with one of the built-in templates (it asks
first if the style sheet was edited), and the document too while it is still the example of a template; the
**Example** button loads the example of the current template.

- **Default**: the plain style the studio started with.
- **Letter (DIN 5008)**: the sender (name, address, contact) is set in the sidebar; the first paragraph of
  the Markdown is the recipient's address, placed in the window of a DL envelope, and the second the place and
  date. Fold and punch marks, a return address line.
- **Article (two columns)**: the title block spans the page, the text is set in one to three columns.
- **Report**: the title block becomes a title page, the sections are numbered (optionally each on a new page),
  with a running header from the sidebar.

To write one, add a file to `public/templates/` that pushes `{ id, name, css, example }` onto
`HELIUM_TEMPLATES`, and a `<script>` for it to `index.html`.

### Document structure

The Markdown becomes `<header>` and `<main>` in the `<body>`, so that a template can treat the title block
on its own (a title page, a title above the columns). The header is a leading `#` heading with the
paragraphs right after it (subtitle, authors, date) and at most one block quote (the abstract or summary);
it ends at any other block, or at a line `---`, which is then left out. A document that does not begin with
a `#` heading has only `<main>`. umbruch does not support `column-span: all`, which is why the article
template needs `<main>` for its columns.

## Fonts

The style sidebar offers the fonts built into umbruch: TeX Gyre Termes (Times-like serif), TeX Gyre Heros
(Helvetica-like sans) and TeX Gyre Cursor (Courier-like mono). Math uses STIX Two Math. To offer more fonts,
the engine would have to be given font data (the WebAssembly build cannot read installed fonts); add them to
the font options of `public/default-template.js` once it can.

## Helium's limits

Helium does not implement all of HTML and CSS, so some things do not render as they would in a browser:
Markdown tables are not laid out as tables (each row becomes a line of text), the page is always A4, and there
is no letter spacing or `text-transform`.

## Running locally

```bash
scripts/fetch-umbruch.sh           # once
scripts/dev.py                     # http://localhost:8888
```

`dev.py` only serves `public/` with the right types for `.wasm` and JavaScript modules. Any static server that
does the same works; opening `index.html` from `file://` does not, because module workers need http(s).

## Tests

```bash
npm ci && npm test                 # Node 22; needs public/umbruch for the render tests, which are skipped without it
```

## Deploying

`.github/workflows/deploy.yml` runs on every push to `main` (or manually from the Actions tab): it fetches
umbruch, runs the tests and deploys `public/` with the Netlify CLI. It also runs once a day to follow umbruch:
when the newest release is newer than the one the live site was built with — the deploy message records it —
the tests run and the site is deployed again, otherwise the run stops after fetching. To roll back to an older
umbruch, set `UMBRUCH_VERSION` in the workflow. Set these repository secrets (Settings → Secrets and variables →
Actions):

| Secret | Value |
| --- | --- |
| `NETLIFY_AUTH_TOKEN` | Netlify personal access token |
| `NETLIFY_SITE_ID` | the site's ID (Site configuration → Site ID) |

Create the Netlify site without linking the repo (or turn off its automatic builds), since the workflow does
the deploying. The site is purely static, so there are no function limits (timeout, response size) and no
server cost per render; Netlify compresses the `.wasm` file with Brotli.
