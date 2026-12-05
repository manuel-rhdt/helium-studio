---
title: Regression document for $\hbar$ and *emphasis*
subtitle: Every construct the Markdown stage handles
author: Test Author
date: 2026-12-05
keywords: markdown, math
abstract: |
  The abstract is **block** Markdown with $x^2$ math.
---

# Headings and text {#sec-text}

A paragraph with *emphasis*, **strong**, `code`, a [link](https://example.com){target=_blank}, a
span [styled]{.smallcaps}, and an amount of $5 that stays text.[^note]

> A block quote
> over two lines.

1. one
2. two
   - nested

Term
: Definition of the term.

## Math {#sec-math}

Inline $e^{i\pi}+1=0$ and display math:

$$
\begin{aligned}
  a &= b + c \\
  d &= e
\end{aligned}
$$ {#eq-system}

A TeX-style label names an equation too:

$$
E = mc^2 \label{eq:energy}
$$

See @eq-system, @eq:energy, @sec-text and @thm-main; @fig-missing has no target. The link form
[](#thm-main) is the same reference, and [the theorem](#thm-main) is an ordinary link.

::: {.theorem #thm-main title="Main result"}
For all $x$, $f(x) \ge 0$.
:::

## Figures, tables and code {#sec-figures}

::: {.figure #fig-box}
![A box](assets/box.svg)

The caption of the figure.
:::

::: {.table #tbl-values}
Values of $f$.

| $x$ | $f(x)$ |
|----|----|
| 0 | 1 |
| 1 | 2 |
:::

```python
def f(x):
    return x * x  # comment
```

<div class="raw">Raw HTML passes <em>through</em>.</div>

[^note]: A footnote with *emphasis* and $y$ math.
