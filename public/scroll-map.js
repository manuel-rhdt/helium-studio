// The arithmetic between lines of the source and places in the preview (see the scroll sync in app.js).
// Heights and positions are passed in, so none of this needs a layout.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumScrollMap = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // elements as `GpuViewer.query` gives them -> [{ line, page, y }] by line and position
  function syncPoints(found) {
    const all = [];
    for (const element of found) {
      const first = element.fragments[0];
      const last = element.fragments.at(-1);
      if (!first) continue;
      all.push({ line: Number(element.attributes["data-src-line"]), page: first.page, y: first.y });
      all.push({ line: Number(element.attributes["data-src-end"]), page: last.page, y: last.y + last.height });
    }
    all.sort((a, b) => a.line - b.line || a.page - b.page || a.y - b.y);
    // a point that is above the one before it (something that was put out of order) would turn the
    // interpolation back on itself
    const points = [];
    for (const point of all) {
      const before = points.at(-1);
      if (before && (point.page < before.page || (point.page === before.page && point.y < before.y))) continue;
      points.push(point);
    }
    return points;
  }

  // the place in the preview (as `yOf` gives it) of a line of the source, which may be fractional
  function yOfLine(points, line, yOf) {
    if (!points.length) return null;
    let lo = 0;
    let hi = points.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid].line <= line) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0) {
      // above the first block (front matter): from the top of the preview to it
      const y = yOf(points[0]);
      return y === null ? null : y * Math.max(0, line / (points[0].line || 1));
    }
    const a = points[lo - 1];
    const b = points[lo];
    const ya = yOf(a);
    if (ya === null || !b || b.line === a.line) return ya;
    const yb = yOf(b);
    return yb === null ? ya : ya + ((line - a.line) / (b.line - a.line)) * (yb - ya);
  }

  // the other way round
  function lineAtY(points, y, yOf) {
    if (!points.length) return null;
    let lo = 0;
    let hi = points.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const at = yOf(points[mid]);
      if (at === null) return null;
      if (at <= y) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0) {
      const first = yOf(points[0]);
      return first ? points[0].line * Math.max(0, y / first) : 0;
    }
    const a = points[lo - 1];
    const b = points[lo];
    if (!b) return a.line;
    const ya = yOf(a);
    const yb = yOf(b);
    return yb > ya ? a.line + ((y - ya) / (yb - ya)) * (b.line - a.line) : a.line;
  }

  // the line at a height of the editor, with the part of it above that height as a fraction
  function lineAtEditorHeight(height, lineAtHeight, heightAtLine) {
    const line = lineAtHeight(height);
    const top = heightAtLine(line);
    const bottom = heightAtLine(line + 1);
    return line + (bottom > top ? Math.min(1, Math.max(0, (height - top) / (bottom - top))) : 0);
  }

  return { syncPoints, yOfLine, lineAtY, lineAtEditorHeight };
});
