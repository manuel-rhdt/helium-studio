// The style sheet that new documents start with. It is a template: the `@settings` comments
// (the format of Obsidian's Style Settings plugin, see the README) declare the settings that the
// Style sidebar shows, and the CSS uses them as custom properties (`var(--body-size)`) or, for
// `class-select` and `class-toggle` settings, as classes on <body>.
(function (root) {
  // the shared rules for environments, figures, references, ... (loaded first in the page)
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./templates/blocks.js");
  root.HELIUM_DEFAULT_TEMPLATE = `/* @settings
name: Page
id: page
settings:
  - id: page-margin-top
    title: Top margin
    type: variable-number
    default: 25
    min: 0
    max: 100
    format: mm
  - id: page-margin-bottom
    title: Bottom margin
    type: variable-number
    default: 25
    min: 0
    max: 100
    format: mm
  - id: page-margin-left
    title: Left margin
    type: variable-number
    default: 25
    min: 0
    max: 100
    format: mm
  - id: page-margin-right
    title: Right margin
    type: variable-number
    default: 25
    min: 0
    max: 100
    format: mm
  - id: page-numbers
    title: Page numbers
    type: class-select
    allowEmpty: false
    default: page-numbers-center
    options:
      - label: None
        value: page-numbers-none
      - label: Bottom left
        value: page-numbers-left
      - label: Bottom center
        value: page-numbers-center
      - label: Bottom right
        value: page-numbers-right
*/

/* @settings
name: Body text
id: body
use: text-style
selector: body
except: [space-before, space-after]
defaults:
  font: '"TeX Gyre Termes", serif'
  size: 11
  line-height: 1.45
  color: '#111111'
  align: left
settings:
  - id: paragraph-spacing
    title: Paragraph spacing
    type: variable-number
    default: 8
    min: 0
    max: 40
    format: pt
*/

/* @settings
name: Headings
id: headings
collapsed: true
use: text-style
selector: h1, h2, h3, h4, h5, h6
prefix: heading
except: [size, align, indent, widows, orphans]
defaults:
  weight: bold
  color: '#111111'
  line-height: 1.2
  space-before: 16
settings:
  - id: h1-size
    title: Heading 1 size
    type: variable-number
    default: 22
    min: 8
    max: 60
    step: 0.5
    format: pt
  - id: h2-size
    title: Heading 2 size
    type: variable-number
    default: 16
    min: 8
    max: 48
    step: 0.5
    format: pt
  - id: h3-size
    title: Heading 3 size
    type: variable-number
    default: 13
    min: 8
    max: 36
    step: 0.5
    format: pt
*/

/* @settings
name: Code
id: code
collapsed: true
use: text-style
selector: code, .codeblock
only: [font, size, color, weight, letter-spacing]
defaults:
  font: '"TeX Gyre Cursor", monospace'
  size: 9.5
settings:
  - id: code-background
    title: Block background
    type: variable-color
    default: '#f3f4f6'
*/

/* @settings
name: Block quotes
id: quote
collapsed: true
use: text-style
selector: blockquote
except: [indent]
defaults:
  color: '#555555'
settings:
  - id: quote-bar
    title: Bar color
    type: variable-color
    default: '#c8ccd4'
  - id: quote-indent
    title: Indent
    type: variable-number
    default: 14
    min: 0
    max: 80
    format: pt
*/

/* @settings
name: Theorems and other environments
id: env
collapsed: true
use: text-style
selector: :is(.theorem, .lemma, .corollary, .proposition, .conjecture, .definition, .example, .exercise, .remark), :is(.theorem, .lemma, .corollary, .proposition, .conjecture, .definition, .example, .exercise, .remark) :is(p, li)
except: [space-before, space-after, indent, align]
*/

/* @settings
name: Links
id: links
collapsed: true
settings:
  - id: link-color
    title: Color
    type: variable-color
    default: '#0645ad'
  - id: link-underline
    title: Underline
    type: class-toggle
    default: true
*/

/* umbruch does not resolve var() in @page rules; Helium Studio fills in the values of the settings
   there before rendering. */
@page {
  margin: var(--page-margin-top) var(--page-margin-right) var(--page-margin-bottom) var(--page-margin-left);
}

/* The page numbers are named pages: a page takes the name of the body's \`page\`. */
body.page-numbers-left { page: numbered-left; }
body.page-numbers-center { page: numbered-center; }
body.page-numbers-right { page: numbered-right; }
@page numbered-left { @bottom-left { content: counter(page); font-size: 9pt; color: #555555; } }
@page numbered-center { @bottom-center { content: counter(page); font-size: 9pt; color: #555555; } }
@page numbered-right { @bottom-right { content: counter(page); font-size: 9pt; color: #555555; } }

body {
  margin: 0;
}
/* the fonts, sizes, colours, ... of body, headings, code, quotes and environments are the settings above:
   a "use: text-style" block adds a rule with them after this style sheet */
p { margin-top: 0; margin-bottom: var(--paragraph-spacing); }
strong, b { font-weight: bold; }
em, i { font-style: italic; }

h1, h2, h3, h4, h5, h6 {
  text-align: left;
  margin-bottom: 0.4em;
}
h1 { font-size: var(--h1-size); }
h2 { font-size: var(--h2-size); }
h3 { font-size: var(--h3-size); }
h4 { font-size: calc(var(--body-size) * 1.15); }
h5 { font-size: var(--body-size); }
h6 { font-size: calc(var(--body-size) * 0.9); }

ul, ol { margin-top: 0; margin-bottom: var(--paragraph-spacing); }

a { color: var(--link-color); text-decoration: none; }
a.xref, sup.footnote-ref a { color: inherit; }
body.link-underline a:not(.xref) { text-decoration: underline; }
body.link-underline sup.footnote-ref a { text-decoration: none; }

blockquote {
  margin: 0 0 var(--paragraph-spacing) 0;
  padding-left: var(--quote-indent);
  border-left: 3pt solid var(--quote-bar);
}

.codeblock {
  line-height: 1.35;
  background-color: var(--code-background);
  padding: 8pt;
  margin: 0 0 var(--paragraph-spacing) 0;
  text-align: left;
}
math[display="block"] { margin-top: var(--paragraph-spacing); margin-bottom: var(--paragraph-spacing); }

/* the front matter: title, subtitle, authors, date, abstract */
header { margin-bottom: 1.5em; }
header .title { margin-top: 0; }
header .subtitle { margin: 0 0 0.6em 0; font-size: calc(var(--body-size) * 1.2); }
header .author { margin: 0 1.2em 0 0; }
header .date { margin: 0.3em 0 0 0; color: #555555; }
header .abstract {
  margin: 1em 0 0 0;
  padding-left: var(--quote-indent);
  border-left: 3pt solid var(--quote-bar);
}
` + (root.HELIUM_BLOCKS_CSS ?? "");
  // first in the list of templates (public/templates/*.js add the others)
  (root.HELIUM_TEMPLATES ??= []).unshift({ id: "default", name: "Default", css: root.HELIUM_DEFAULT_TEMPLATE });
})(typeof self !== "undefined" ? self : globalThis);
