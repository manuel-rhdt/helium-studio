// How different two paintings of a page are (see compare.html).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumPixelDiff = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Grey values of RGBA pixels averaged over blocks of `size`, which takes out most of the difference
  // between two antialiasing methods. Transparent counts as white.
  function reduce({ data, width, height }, size) {
    const w = Math.ceil(width / size);
    const h = Math.ceil(height / size);
    const sum = new Float64Array(w * h);
    const count = new Uint32Array(w * h);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = 4 * (y * width + x);
        const alpha = data[i + 3] / 255;
        const grey = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) * alpha + 255 * (1 - alpha);
        const at = Math.floor(y / size) * w + Math.floor(x / size);
        sum[at] += grey;
        count[at]++;
      }
    }
    return { values: sum.map((s, i) => s / count[i]), width: w, height: h };
  }

  // The fraction of the inked blocks (in either painting) whose grey differs by more than `tolerance`.
  function compare(a, b, { size = 2, tolerance = 32 } = {}) {
    if (a.width !== b.width || a.height !== b.height) return 1;
    const x = reduce(a, size).values;
    const y = reduce(b, size).values;
    let inked = 0;
    let different = 0;
    for (let i = 0; i < x.length; i++) {
      if (x[i] > 250 && y[i] > 250) continue;
      inked++;
      if (Math.abs(x[i] - y[i]) > tolerance) different++;
    }
    return inked ? different / inked : 0;
  }

  return { compare };
});
