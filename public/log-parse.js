// What the renderer's log says.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumLog = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // The characters of umbruch's report of missing glyphs, which is a block of lines such as
  // `  U+4E2D '中' (2 occurrences), e.g. in "…"` below `warning: 1 character cannot be rendered, ...`
  function missingCharacters(log) {
    const found = [];
    let inReport = false;
    for (const line of String(log || "").split("\n")) {
      if (/^warning: \d+ characters? cannot be rendered/.test(line)) inReport = true;
      else if (inReport && !line.startsWith("  ")) inReport = false;
      else if (inReport) {
        const m = line.match(/^  (U\+[0-9A-F]{4,6}(?: '.+?')?) \(\d+ occurrences?\)/u);
        if (m) found.push(m[1]);
      }
    }
    return found;
  }

  function entries(log) {
    const result = [];
    for (const line of String(log || "").split("\n")) {
      const m = line.match(/^\[[^\]]*\b(ERROR|WARN)\b[^\]]*\]\s*(.*)$/);
      if (m) result.push({ level: m[1] === "ERROR" ? "error" : "warning", text: m[2] });
    }
    const missing = missingCharacters(log);
    if (missing.length) result.push({ level: "warning", text: `No font for: ${missing.join(", ")}` });
    return result;
  }

  return { entries, missingCharacters };
});
