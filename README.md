# Helium Studio

An Overleaf-style editor: write Markdown with TeX math on the left, get a PDF on the right.
[umbruch](https://github.com/manuel-rhdt/umbruch) (Helium) runs in the browser as WebAssembly to make the PDF.
By default, no document leaves the machine.

- `public/` – the static site, no build step:
  - `markdown.js` – Markdown ([markdown-it](https://github.com/markdown-it/markdown-it)) with `$…$` and
    `$$…$$` math converted to MathML by [Temml](https://temml.org), YAML front matter and the Pandoc
    extensions listed below
  - `templates/blocks.js` – the CSS shared by all templates for those extensions (theorems, figures, numbered
    equations, cross-references, footnotes)
  - `styles.js` – style templates: reads the `@settings` of a style sheet and builds the document's CSS
  - `default-template.js`, `templates/*.js` – the style templates (default, letter, two-column article,
    report), each with an example document
  - `app.js`, `index.html`, `style.css` – CodeMirror editor, **Style**/**Outline** sidebar, pdf.js viewer
  - `render-worker.js` – a module worker that loads umbruch and turns `{ html }` into `{ pdf, log, ms }`
  - `umbruch/` – the WebAssembly package (`umbruch_wasm.js`, `umbruch_wasm_bg.wasm`); not in git,
    `scripts/fetch-umbruch.sh` puts it there
- `umbruch.ref` – the branch, tag or commit of umbruch that the deployed site is built from
- `scripts/fetch-umbruch.sh` – puts the WebAssembly package into `public/umbruch/`: the newest umbruch release,
  or a build of your own (`UMBRUCH_PKG`). The deploy workflow builds umbruch itself, see below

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

## Experimental: GPU preview (`?gpu`)

Open the site with `?gpu` to paint the pages with Vello GPU through WebGL2 straight from umbruch's layout, with
no PDF in between (`GpuViewer` in `umbruch_wasm`, built with `--features gpu-output`). The deployed site has it,
because the deploy workflow builds umbruch from the ref in `umbruch.ref` with that feature (`png-output,gpu-output`;
a push, a manual run, or the daily run when that ref has moved, deploys). Umbruch's release packages do not have
it, so with `scripts/fetch-umbruch.sh` alone `?gpu` reports that the build has no `GpuViewer`; build umbruch
yourself and use `UMBRUCH_PKG` as above. The renderer needs a canvas, so umbruch runs on the main thread in
this mode and typing stalls while a document is laid out. The PDF is written only when you click Download, from
the layout on screen. The preview is then not the PDF, so differences between the two painters show up here.

The preview scrolls with the editor: every block of the Markdown carries `data-src-line` and `data-src-end` (the
lines it came from), `GpuViewer.query` says where the layout put each one, and the line at the top of the editor
is found in the preview by interpolating between the blocks around it. Scrolling the preview yourself stops it
following until the editor scrolls again. The link button in the preview toolbar turns the sync off and on (it is
remembered). The attributes are only added in this mode (they are `data-` attributes,
so they make no PDF destinations the way ids would).

## Phones and other narrow screens

Below 760 px one pane is shown at a time (the Split layout shows the editor), and the Style/Outline sidebar is a
drawer that the menu button slides in. The preview toolbar drops the labels and the zoom buttons. With `?gpu`, a
pinch with two fingers zooms the preview: while the fingers are down the browser pans natively and the page only
scales the pages around the point between the fingers (drawn by the compositor; the pages are laid out and painted
sharp once when the fingers lift). Safari limits what a page's own code can do to 60 updates a second and the
compositor is not limited, which is why the panning is left to it. Switching between
the Editor and PDF panes opens the new one at the place the other was at. A browser may take the WebGL context
from a page in the background; the viewer then makes a new one and loads the document into it on the next paint.
On touch screens the buttons are larger and inputs use 16 px text, which keeps iOS from zooming into them.
Touch screens also get a plain `<textarea>` as the editor (`plain-editor.js`, without highlighting) instead of
CodeMirror, whose own selection and rendering do not work with the touch handles, "Select all" and the keyboard.
The page itself is never pinch-zoomed. `?latency` shows the 95th percentile of the time from input to
screen, apart for keystrokes that waited for a layout and those that did not. `compare.html` compares the GPU
preview with the PDF on the template examples.

## Scripts without a built-in font

The module does not contain the large Noto fallback fonts, so CJK, emoji and the less common scripts (Arabic,
Indic, ...) are not drawn: the log lists the characters that had no font. Latin, Greek, Cyrillic and math are
covered. A build with those fonts is 32 MB (`umbruch_wasm/build.sh --features embedded-fonts` in umbruch;
use it with `UMBRUCH_PKG`). Loading them on demand is not implemented yet.

## Saving, export and import

The document is saved in the browser's `localStorage`. A tab does not overwrite a newer version that another
tab saved: it says so and offers to download its copy, reload or overwrite. **Export** and **Import** below the
sidebar save and read `main.md`, `style.css`, `settings.json` or everything in one `.json` file.

The **HTML** tab shows the generated document with a link to its stylesheet. Choose **HTML (.html)**
and **HTML stylesheet (.css)** from **Export** and keep both downloads in the same folder. The
HTML stylesheet includes the selected style settings and the colors for language-tagged code fences,
and is separate from the editable `style.css`.

### Workspace files

Open the **Files** sidebar tab and choose **Add files…**. Files live under `assets/`. Use **Insert** next
to a file to add its relative path in the editor. For a PNG, JPEG, or SVG, this inserts a Markdown image
such as `![Diagram](assets/diagram.png)`, which appears in the preview and PDF. Other files are inserted
as links and can be downloaded from the Files tab.

Choose **Download web images** to save external Markdown images under `assets/` and update their
references in the editor. It supports PNG, JPEG, and SVG images from hosts that allow the browser
to read them. Helium Studio leaves the original references in place for failed downloads.

Workspace files are cached in the browser alongside the local draft. **Export → Everything** includes
them in the JSON backup. In a linked GitHub project, **Save** commits the files as ordinary binaries
under its `assets/` directory, and **Open project** restores them from the same commit as the document.
A file you remove from the workspace is removed from the GitHub project on the next Save.

### GitHub projects

On deployments configured with a GitHub App, choose **Open from GitHub**, sign in, and select an installed
repository and branch. Use **Open project** to load that project on any device, or **Use current document**
to start a project in an unused location. The project lives in the repository root or the folder you enter.
The branch needs an initial commit, such as a README added when creating the repository.

Click **Save** or press **Ctrl/⌘ + S** to commit changed project files together. The status shows a link to
the commit. Helium Studio uses `main.md` for the Markdown, `style.css` for the stylesheet, and
`settings.json` for the name and style settings. These are ordinary files you can edit outside Studio.
Typing saves a browser draft. If the project files changed on GitHub, compare the two versions before
opening the GitHub copy or saving the local draft over the version you reviewed.

Projects saved by the earlier GitHub feature can still be opened from `workspace.json`. Use **Open an older JSON
backup** for a custom path. The next Save writes the split files alongside the old backup when you select its folder.

1. Register a GitHub App with **Contents: Read and write** repository permission, set the exact callback
   URL (for example `https://helium-studio.netlify.app/auth/callback`), and install it on the repositories
   you want to use.
2. Set `GITHUB_CLIENT_ID` in `public/app.js` to the public client ID. Leaving it empty hides Storage.
3. Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `GITHUB_CALLBACK_URL` in the Netlify site environment
   for Functions, then redeploy. The callback URL must match the registration. The exchange function
   receives the authorization code and PKCE verifier. The document goes directly from the browser to GitHub.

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
- **Letter (DIN 5008)**: the sender (name, address, contact) is set in the sidebar; the front matter holds the
  recipient (`to`, placed in the window of a DL envelope), the place and date (`date`) and the `subject`.
  Fold and punch marks, a return address line.
- **Article (two columns)**: the front matter spans the page, the text is set in one to three columns.
- **Report**: the front matter becomes a title page (the abstract as the summary), the sections are numbered
  (optionally each on a new page), with a running header from the sidebar.

To write one, add a file to `public/templates/` that pushes `{ id, name, css, example }` onto
`HELIUM_TEMPLATES`, and a `<script>` for it to `index.html`. Append `root.HELIUM_BLOCKS_CSS` to the CSS to get
the shared blocks; its rules use `:where()`, so any rule of the template overrides them.

### Document structure

A document may begin with YAML front matter between two lines `---`. It becomes `<header>`, the text
`<main>`, so that a template can treat the title block on its own (a title page, a title above the columns;
umbruch does not support `column-span: all`, which is why the article needs `<main>` for its columns):

```yaml
---
title: On Gaussian integrals        # <h1 class="title">
subtitle: A short note              # <p class="subtitle">
author:                             # <div class="authors"> with <span class="author">
  - name: Ada Example               #   <span class="name">
    affiliation: University of Examples
    email: ada@example.org
date: 28 November 2026              # <p class="date">
abstract: |                         # <div class="abstract">, block Markdown, last in the header
  We compute ...
lang: en                            # <html lang>, for hyphenation; not shown
to: |                               # any other field: <div class="to">, one line per line
  Erika Mustermann
  Musterstraße 12
---
```

A document without front matter has only `<main>`. Errors in the YAML appear in the log.

### Markdown extensions

Besides math, the Markdown follows [Pandoc](https://pandoc.org/MANUAL.html) and
[Quarto](https://quarto.org/docs/authoring/cross-references.html) where they have a syntax for something:

- attributes: `## Intro {#sec-intro .unnumbered}`, `[link](url){target=_blank}`, and spans `[text]{.smallcaps}`
- fenced divs: `::: {.theorem #thm-main title="Gauss"}` … `:::` become `<div>` with that id, class and
  attributes; the first paragraph starts with an empty `<span class="head">` (carrying the title) for the
  template to put the label on
- labelled equations: `$$ … $$ {#eq-gauss}` becomes `<div class="equation" id="eq-gauss">`
- cross-references: `@sec-intro`, `@eq-gauss`, `@fig-…`, `@tbl-…`, `@thm-…`, `@lem-…`, `@cor-…`, `@prp-…`,
  `@cnj-…`, `@def-…`, `@exm-…`, `@exr-…` become `<a class="xref xref-sec" href="#sec-intro">`; the text
  ("Section 2.1", "(3)", "Theorem 1") is generated by the style sheet with `target-counter()`, and a missing
  target gets `xref-missing` (shown as ??)
- footnotes `[^1]` float to the page's footnote area in ordinary text flow. The stylesheet can customize
  `.footnote`, `::footnote-call`, `::footnote-marker`, and the `@footnote` rule inside `@page`.
- fenced code uses its language tag for syntax coloring in the generated HTML and PDF. Examples include
  `js`, `ts`, `json`, `python`, `sh`, `html`, `xml`, `css`, `c`, `cpp`, and `java`.
  Unlabeled fences and unsupported languages render as plain code.
- definition lists

The blocks styled by `templates/blocks.js`: `theorem`, `lemma`, `corollary`, `proposition`, `conjecture`,
`definition`, `example`, `exercise` (numbered with one shared counter), `remark`, `proof` (with ∎), `figure`
(the last paragraph is the caption), `table` (the first paragraph is the caption), `note`, `tip`, `warning`,
`important`, and the spans `smallcaps`, `underline`, `mark`. Sections are numbered by `h2`–`h4` in `<main>`;
the templates decide whether to show the numbers.

## Fonts

The style sidebar offers the fonts built into umbruch: TeX Gyre Termes (Times-like serif), TeX Gyre Heros
(Helvetica-like sans) and TeX Gyre Cursor (Courier-like mono). Math uses STIX Two Math. To offer more fonts,
the engine would have to be given font data (the WebAssembly build cannot read installed fonts); add them to
the font options of `public/default-template.js` once it can.

## Helium's limits

Helium does not implement all of HTML and CSS, so some things do not render as they would in a browser:
the page is always A4, and there is no letter spacing, `text-transform`, `:has()`, or `string-set`
(so no running headers taken from the text). Native footnote placement inside tables and columns is
an [umbruch limitation](https://github.com/manuel-rhdt/umbruch/blob/master/docs/pagination.md#footnotes).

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

### Style groups

A `@settings` block with `use: text-style` stands for a whole range of settings and the CSS rule that applies
them (`public/style-groups.js`), so a template declares the controls of an element once:

```css
/* @settings
name: Block quotes
id: quote
use: text-style
selector: blockquote
except: [indent]
defaults:
  color: '#555555'
settings:          # settings of its own may follow
  - id: quote-bar
    ...
*/
```

The group adds `<prefix>-font`, `-size`, `-weight`, `-style`, `-caps`, `-color`, `-line-height`, `-word-spacing`,
`-letter-spacing`, `-align`, `-hyphens`, `-indent`, `-space-before`, `-space-after`, `-widows` and `-orphans`
(`prefix:` defaults to the block's `id`; `only:` and `except:` choose the keys, `defaults:` the starting values, and
`units:` the unit of `size`, `space-before` and `space-after`, `pt` by default or `em`). The document defaults
(the "Document defaults" section: body font, size, line height, colour, alignment, hyphenation, paragraph spacing
and link colour) set the root, in pt; everything inside it is relative to that, so changing the size scales the
headings (`h1-scale`, ... are factors of the body size), code, quotes and environments (em). Note that umbruch
resolves `em` against the size an element has from its built-in style sheet (h1–h6, `small`) instead of the
parent's, so the headings use `calc(var(--body-size) * factor)` and not `em` until that is fixed.
After the template's style sheet the page appends `selector { ... }` with the declarations of the settings that
have a value. A font of "Default" and a number or colour that is unset (empty field, or the × next to a colour;
`optional: true` makes any number or colour setting so) write nothing, so the template's own rule for that
property stays in force. The default template uses it for body text, headings, code, block quotes and the
theorem-like environments; `use` is an extension of the Style Settings format.

### Your own styles

The **Add style** form at the bottom of the Style sidebar makes a style: a CSS class that you apply as
`::: {.note-style}` (a block) or `[text]{.note-style}` (a span). A new style overrides nothing; **+ Add a property…**
picks the properties it sets (font, size, colour, spacing, hyphenation, ...), and everything else is inherited
from where the text is, so from the document defaults. The class is made from the name; if the style sheet
already uses it (the built-in `note`, `theorem`, ...) the class gets a `-style` suffix, and the sidebar shows the
one to use. The properties of a style are `em`-sized, so it follows the document's size.

A style is a `use: text-style` block marked `custom: true` that is appended to the style sheet
(`public/custom-styles.js`; see the CSS view), with `only:` the list of its properties. That is also how a
template declares an environment of its own: write the block by hand without `custom: true`, and the sidebar
shows its controls but never rewrites it. Styles live in the style sheet, so choosing another template
replaces them (after a confirmation, as for any edit of the style sheet).

## Google Fonts

The font selects of the templates (`fonts: true` on a `variable-select`) also list the families of
`public/google-fonts.js`: a curated list of text families that have static `.ttf` files in
[google/fonts](https://github.com/google/fonts) (SIL Open Font License). When a compile finds one of them in the
style sheet, the page fetches its regular, bold, italic and bold italic file from jsDelivr
(`cdn.jsdelivr.net/gh/google/fonts`), keeps them in the browser's Cache API and adds them to the document as
`@font-face` rules with `data:` URIs. Only the font file requests leave the machine, but they tell jsDelivr which
families are used. If a file cannot be loaded (offline), the log says so and the generic family at the end of the
font stack is used. The WOFF/WOFF2 files of the Google Fonts CSS API and variable fonts are not usable, because umbruch reads
neither WOFF nor variation axes (it renders a variable font at its default instance), which is why the list is
curated. To add a family, check which `<Prefix>-Regular|Bold|Italic|BoldItalic.ttf` files exist under
`ofl/<family>/` and add a row. `REF` in the file can pin google/fonts to a commit.
