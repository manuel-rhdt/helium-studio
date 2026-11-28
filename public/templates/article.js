// A scientific article in two columns: the title, the authors and the abstract (a block quote right
// after them) span the page at the top, the text below is set in columns.
(function (root) {
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "article",
    name: "Article (two columns)",
    css: String.raw`/* @settings
name: Layout
id: layout
settings:
  - title: "The title is the first heading; the paragraph after it holds the authors, and a block quote after that the abstract."
    type: info-text
  - id: columns
    title: Columns
    type: variable-select
    default: "2"
    options:
      - label: One
        value: "1"
      - label: Two
        value: "2"
      - label: Three
        value: "3"
  - id: column-gap
    title: Column gap
    type: variable-number
    default: 6
    min: 2
    max: 20
    step: 0.5
    format: mm
  - id: column-rule
    title: Rule between columns
    type: class-toggle
    default: false
  - id: margin
    title: Page margins
    type: variable-number
    default: 18
    min: 10
    max: 40
    format: mm
*/

/* @settings
name: Text
id: text
settings:
  - id: font
    title: Font
    type: variable-select
    default: '"TeX Gyre Termes", serif'
    options:
      - label: TeX Gyre Termes (serif)
        value: '"TeX Gyre Termes", serif'
      - label: TeX Gyre Heros (sans)
        value: '"TeX Gyre Heros", sans-serif'
  - id: size
    title: Font size
    type: variable-number
    default: 10
    min: 8
    max: 12
    step: 0.5
    format: pt
  - id: line-height
    title: Line height
    type: variable-number
    default: 1.25
    min: 1
    max: 2
    step: 0.05
  - id: indent
    title: Paragraph indent
    type: class-toggle
    default: true
  - id: hyphenate
    title: Hyphenation
    type: class-toggle
    default: true
  - id: numbered
    title: Number the sections
    type: class-toggle
    default: true
*/

@page {
  margin: var(--margin);
  @bottom-center { content: counter(page); font-family: var(--font); font-size: 9pt; }
}

body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: var(--line-height);
  color: #000000;
}
body.hyphenate p, body.hyphenate li { hyphens: auto; }

/* the title block (h1, authors, abstract) spans the page; the text in <main> is in columns */
main {
  columns: var(--columns);
  column-gap: var(--column-gap);
}
body.column-rule main { column-rule: 0.4pt solid #999999; }
header { text-align: center; margin-bottom: 7mm; }
header h1 { margin: 0 0 3mm 0; font-size: calc(var(--size) * 1.7); line-height: 1.15; font-weight: bold; }
header p { margin: 0 0 1.5mm 0; font-size: calc(var(--size) * 1.1); text-align: center; }
header blockquote {
  margin: 4mm 12% 0 12%;
  padding: 0;
  border: none;
  font-size: calc(var(--size) * 0.92);
  text-align: justify;
}
header blockquote p { font-size: inherit; text-align: justify; }

p { margin: 0; text-align: justify; }
body.indent main p + p { text-indent: 1.2em; }
body:not(.indent) main p { margin-bottom: 0.6em; }
strong, b { font-weight: bold; }
em, i { font-style: italic; }
a { color: #1a4d8f; text-decoration: none; }

/* headings */
body { counter-reset: section; }
h2 { counter-increment: section; counter-reset: subsection; }
h3 { counter-increment: subsection; }
body.numbered h2::before { content: counter(section) ". "; }
body.numbered h3::before { content: counter(section) "." counter(subsection) " "; }
h2, h3, h4 { font-weight: bold; text-align: left; line-height: 1.2; break-after: avoid; }
h2 { font-size: calc(var(--size) * 1.15); margin: 1.1em 0 0.45em 0; }
h3 { font-size: var(--size); margin: 0.9em 0 0.35em 0; }
h4 { font-size: var(--size); font-style: italic; font-weight: normal; margin: 0.8em 0 0.3em 0; }

ul, ol { margin: 0.4em 0; padding-left: 1.4em; }
blockquote { margin: 0.5em 1em; font-size: calc(var(--size) * 0.95); }
math[display="block"] { margin: 0.6em 0; }

code { font-family: "TeX Gyre Cursor", monospace; font-size: calc(var(--size) * 0.9); }
.codeblock {
  font-family: "TeX Gyre Cursor", monospace;
  font-size: calc(var(--size) * 0.85);
  line-height: 1.3;
  margin: 0.6em 0;
  padding: 2mm;
  background-color: #f2f2f2;
  text-align: left;
}

table { border-collapse: collapse; margin: 0.6em auto; font-size: calc(var(--size) * 0.9); }
th, td { padding: 1pt 5pt; }
th { border-top: 0.8pt solid #000000; border-bottom: 0.5pt solid #000000; }
tr:last-child td { border-bottom: 0.8pt solid #000000; }
img { max-width: 100%; }
`,
    example: String.raw`# On the Gaussian Integral and Its Generalisations

Ada Example¹ and Bert Sample²

> **Abstract.** We revisit the Gaussian integral $\int e^{-x^2}\,dx = \sqrt\pi$ and its
> multivariate form. The title, the authors and this abstract span the page; the rest of the
> article is set in two columns. Change the number of columns, the fonts and the numbering of the
> sections in the **Style** panel.

## Introduction

The integral of $f(x) = e^{-x^2}$ over the real line is one of the most frequently encountered
integrals in analysis, probability and mathematical physics. Its value is famously

$$\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}.$$

It appears as the normalisation of the normal distribution, in the heat kernel and in the path
integral of the free particle. In this note we collect a few of its generalisations.

## Results

### One dimension

For every $a > 0$, substituting $y = \sqrt{a}\,x$ gives

$$\int_{-\infty}^{\infty} e^{-a x^2}\,dx = \sqrt{\frac{\pi}{a}}.$$

Completing the square extends this to a linear term in the exponent, and differentiating with
respect to $a$ yields all even moments of the Gaussian.

### Many dimensions

For a symmetric positive definite matrix $A \in \mathbb{R}^{n\times n}$ the integral factorises
in the eigenbasis of $A$:

$$\int_{\mathbb{R}^n} e^{-x^\top A x}\,d^n x = \frac{\pi^{n/2}}{\sqrt{\det A}}.$$

## Discussion

The proof squares the integral and switches to polar coordinates. The same idea, applied in $n$
dimensions, gives the surface area of the unit sphere, $|S^{n-1}| = 2\pi^{n/2}/\Gamma(n/2)$.

| $n$ | $\lvert S^{n-1}\rvert$ |
|----|----|
| 2 | $2\pi$ |
| 3 | $4\pi$ |
| 4 | $2\pi^2$ |

## Conclusion

Gaussian integrals are the rare integrals that can be done in closed form in any number of
dimensions, which is why so much of physics is built on them.
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
