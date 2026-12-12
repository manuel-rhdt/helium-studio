// The document shown in a fresh editor. String.raw keeps the TeX backslashes as written.
const FENCE = "`".repeat(3);
const BT = "`";
window.HELIUM_EXAMPLE = String.raw`---
title: A Short Note on the Gaussian Integral
author: Your Name
date: 28 November 2026
abstract: |
  This document is written in Markdown with TeX math and typeset by *Umbruch*, an HTML and CSS
  layout engine written in Rust. Edit the text on the left, change the look in the **Style**
  panel, or pick another template there.
---

## Introduction {#sec-intro}

The integral of $f(x) = e^{-x^2}$ over the real line is one of the most frequently encountered
integrals in analysis, probability and mathematical physics.[^history] Its value is famously

$$
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$ {#eq-gauss}

## Main result

::: {.theorem #thm-scaled}
For every $a > 0$ we have $\int_{-\infty}^{\infty} e^{-a x^2}\,dx = \sqrt{\pi / a}$.
:::

::: proof
Substitute $y = \sqrt{a}\,x$ in @eq-gauss.
:::

@thm-scaled is the reason the normal distribution is normalised as it is; see @sec-intro.

## Things to try

::: tip
The lines between ${BT}---${BT} at the top are the *front matter*: the title, the authors, the date and the
abstract. Templates place them (the Report template makes a title page of them).
:::

- Number an equation with ${BT}$$ ... $$ {#eq-name}${BT} and refer to it as ${BT}@eq-name${BT}.
- Write theorems, lemmas, definitions and proofs as ${BT}::: theorem${BT} blocks.
- Mark text as [small caps]{.smallcaps} or [highlighted]{.mark}.
- Switch the editor to **HTML** to see the generated document, or to **CSS** to edit the style.
- Add code:

${FENCE}python
def gaussian(x):
    return math.exp(-x ** 2)
${FENCE}

Visit [the Umbruch repository](https://github.com/manuel-rhdt/umbruch) for more.

[^history]: It is named after Gauss, though Laplace computed it first.
`;
