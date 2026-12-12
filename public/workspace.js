// Export and import of the document: main.md, style.css, settings.json, or all of it in one file.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumWorkspace = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const FORMAT = "helium-studio-workspace";
  const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

  const settings = (doc) => ({ name: doc.name, templateId: doc.templateId, styleValues: doc.styleValues,
    ...(typeof doc.markdownPreprocessing === "boolean" && { markdownPreprocessing: doc.markdownPreprocessing }),
    ...(typeof doc.completeHtml === "boolean" && { completeHtml: doc.completeHtml }),
    ...(typeof doc.customCss === "string" && { customCss: doc.customCss }) });

  function serialize(doc, assets) {
    const attached = assets?.map(({ path, contents }) => ({ path, contents }))
      .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    return JSON.stringify({
      format: FORMAT, version: 1, ...settings(doc), source: doc.source, template: doc.template,
      ...(attached && { assets: attached }),
    }, null, 2);
  }

  const files = (doc) => ({
    "main.md": doc.source,
    "style.css": doc.template,
    "settings.json": JSON.stringify(settings(doc), null, 2),
    "workspace.json": serialize(doc),
  });

  // The changes to the document that importing the files makes; throws on a file that cannot be read.
  function parse(list, { cssAsCustom = false } = {}) {
    const changes = {};
    // Older exports offered style.css and settings.json as separate workspace files.
    const legacyStyle = cssAsCustom && list.some(({ name }) => /^settings\.json$/i.test(name));
    for (const { name, text } of list) {
      if (/\.(md|markdown|qmd|txt)$/i.test(name)) changes.source = text;
      else if (/\.css$/i.test(name)) changes[cssAsCustom && !(legacyStyle && /^style\.css$/i.test(name)) ? "customCss" : "template"] = text;
      else if (/\.json$/i.test(name)) {
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          throw new Error(`${name} is not valid JSON`);
        }
        if (!isObject(data) || !(data.format === FORMAT || isObject(data.styleValues))) {
          throw new Error(`${name} is not a Umbruch Studio workspace or settings file`);
        }
        for (const key of ["name", "templateId", "source", "template"]) if (typeof data[key] === "string") changes[key] = data[key];
        if (isObject(data.styleValues)) changes.styleValues = data.styleValues;
        if (typeof data.markdownPreprocessing === "boolean") changes.markdownPreprocessing = data.markdownPreprocessing;
        if (typeof data.completeHtml === "boolean") changes.completeHtml = data.completeHtml;
        if (typeof data.customCss === "string") changes.customCss = data.customCss;
        if (data.format === FORMAT && data.assets !== undefined) {
          if (!Array.isArray(data.assets) || data.assets.some((file) =>
            !isObject(file) || typeof file.path !== "string" || typeof file.contents !== "string")) {
            throw new Error(`${name} has invalid workspace files`);
          }
          changes.assets = data.assets;
        }
      } else throw new Error(`${name}: only .md, .css and .json files can be imported`);
    }
    return changes;
  }

  return { serialize, files, parse };
});
