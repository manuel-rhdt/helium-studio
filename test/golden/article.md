---
title: On the Gaussian Integral and Its Generalisations
author:
  - name: Ada Example
    affiliation: University of Examples
  - name: Bert Sample
    affiliation: Institute of Samples
abstract: |
  We revisit the Gaussian integral and its multivariate form. The front matter (title, authors,
  abstract) spans the page; the rest of the article is set in columns. Change the number of
  columns, the fonts and the numbering of the sections in the **Style** panel.
---

## Introduction {#sec-intro}

The integral of $f(x) = e^{-x^2}$ over the real line is one of the most frequently encountered
integrals in analysis, probability and mathematical physics.[^laplace] Its value is famously

$$\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}.$$ {#eq-gauss}

It appears as the normalisation of the normal distribution, in the heat kernel and in the path
integral of the free particle. In this note we collect a few of its generalisations.

## Results {#sec-results}

### One dimension

::: {.lemma #lem-scaling}
For every $a > 0$,
$$\int_{-\infty}^{\infty} e^{-a x^2}\,dx = \sqrt{\frac{\pi}{a}}.$$ {#eq-scaled}
:::

::: proof
Substitute $y = \sqrt{a}\,x$ in @eq-gauss.
:::

Completing the square extends @lem-scaling to a linear term in the exponent, and differentiating
@eq-scaled with respect to $a$ yields all even moments of the Gaussian.

### Many dimensions {#sec-many}

::: {.theorem #thm-multi title="Multivariate Gaussian"}
For a symmetric positive definite matrix $A \in \mathbb{R}^{n\times n}$,
$$\int_{\mathbb{R}^n} e^{-x^\top A x}\,d^n x = \frac{\pi^{n/2}}{\sqrt{\det A}}.$$
:::

::: proof
Diagonalise $A$ and apply @lem-scaling to each eigenvalue.
:::

## Discussion

The proof of @eq-gauss squares the integral and switches to polar coordinates. The same idea in $n$
dimensions gives the surface area of the unit sphere, listed in @tbl-spheres.

::: {.table #tbl-spheres}
Surface area of the unit sphere $S^{n-1}$.

| $n$ | $\lvert S^{n-1}\rvert$ |
|----|----|
| 2 | $2\pi$ |
| 3 | $4\pi$ |
| 4 | $2\pi^2$ |
:::

## Conclusion

Gaussian integrals are the rare integrals that can be done in closed form in any number of
dimensions (@thm-multi, @sec-many), which is why so much of physics is built on them.

[^laplace]: Laplace computed it first, in 1774; it is named after Gauss.
