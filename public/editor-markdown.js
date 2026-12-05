(function (root, register) {
  if (typeof module === "object" && module.exports) module.exports = register;
  else if (root.CodeMirror) register(root.CodeMirror);
})(typeof self !== "undefined" ? self : this, function (CodeMirror) {
  "use strict";

  CodeMirror.defineMode("helium-markdown", (config) => {
    const markdown = CodeMirror.getMode(config, { name: "markdown", taskLists: true, strikethrough: true });
    const fenceLine = /^[ \t]*(?:>[ \t]*)*(?:`{3,}|~{3,})([ \t]*)$/;

    return {
      ...markdown,
      token(stream, state) {
        const original = stream.string;
        const trailing = original.match(fenceLine)?.[1];
        if (!trailing?.includes("\t")) return markdown.token(stream, state);

        // Markdown permits tabs after a closing fence. CodeMirror 5 matches only spaces there.
        // Substitute one space per tab for tokenization, keeping every editor offset and byte of source.
        stream.string = original.slice(0, original.length - trailing.length) + trailing.replace(/\t/g, " ");
        try {
          return markdown.token(stream, state);
        } finally {
          stream.string = original;
        }
      },
    };
  }, "markdown");
});
