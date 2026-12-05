// The whole pipeline from a workspace to the HTML document that umbruch renders, the same function in the
// page and in the command line (scripts/helium.js):
//
//   { source, template, styleValues, files }  ->  { html, css, errors }
//
//   source        the Markdown of main.md, with its front matter
//   template      the style sheet (style.css) with its @settings
//   styleValues   the values chosen for those settings
//   files         the workspace files as a Map from path (`assets/refs.bib`) to { contents }, the file
//                 as base64 (the form the page keeps them in, see workspace-assets.js)
//
// The stages are those of the README: the Markdown stage (markdown.js: { body_html, model }), the citations
// (citations.js), and the document and its style sheet (styles.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./markdown.js"), require("./citations.js"), require("./workspace-assets.js"), require("./styles.js"));
  } else {
    root.HeliumPipeline = factory(root.HeliumMarkdown, root.HeliumCitations, root.HeliumAssets, root.HeliumStyles);
  }
})(typeof self !== "undefined" ? self : this, function (markdown, citationsModule, assets, styles) {
  "use strict";

  // the title of the PDF: the front matter's, else the first heading, else the project name
  function documentTitle(meta, source, name) {
    const title = typeof meta?.title === "string" ? meta.title.replace(/[*_`$]/g, "") : "";
    return title || markdown.headings(source)[0]?.text || name;
  }

  // the text of a workspace file, for citations.js
  const textReader = (files) => (path) => {
    const file = files.get(path);
    if (file) return new TextDecoder("utf-8", { fatal: true }).decode(assets.decode(file.contents));
  };

  // `options.stylesheetHref` links the style sheet instead of embedding it (the HTML export),
  // `options.sourceLines` marks the blocks with their source lines (the GPU preview), and
  // `options.citationLoaders` replaces how citeproc-js, BibTeX and the CSL files are loaded (Node).
  // The problems of the document (front matter that is not valid YAML, citations) are returned as `errors`.
  async function build({ source, name, template, styleValues, files = new Map() }, options = {}) {
    const frontMatter = markdown.splitFrontMatter(source);
    let citations;
    if (Object.hasOwn(frontMatter.meta, "bibliography")) {
      try {
        citations = await citationsModule.prepare(frontMatter.meta, textReader(files), options.citationLoaders);
      } catch (error) {
        frontMatter.errors.push(`citations: ${error.message}`);
      }
    }
    const { html, meta, errors } = markdown.renderDocument(source, {
      frontMatter,
      citations,
      sourceLines: Boolean(options.sourceLines),
      resolveImage: (src) => assets.imageUrl(src, files),
    });
    const lang = typeof meta.lang === "string" && /^[A-Za-z]{2,3}(-[A-Za-z0-9]+)*$/.test(meta.lang) ? meta.lang : "en";
    const output = styles.documentParts(html, template, { ...styleValues }, documentTitle(meta, source, name), lang, options.stylesheetHref);
    return { ...output, errors };
  }

  return { build, documentTitle };
});
