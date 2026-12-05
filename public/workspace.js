// Export and import of the document: main.md, style.css, settings.json, or all of it in one file.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumWorkspace = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const FORMAT = "helium-studio-workspace";
  const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

  const settings = (doc) => ({ name: doc.name, templateId: doc.templateId, styleValues: doc.styleValues });

  function serialize(doc) {
    return JSON.stringify({ format: FORMAT, version: 1, ...settings(doc), source: doc.source, template: doc.template }, null, 2);
  }

  const files = (doc) => ({
    "main.md": doc.source,
    "style.css": doc.template,
    "settings.json": JSON.stringify(settings(doc), null, 2),
    "workspace.json": serialize(doc),
  });

  // The changes to the document that importing the files makes; throws on a file that cannot be read.
  function parse(list) {
    const changes = {};
    for (const { name, text } of list) {
      if (/\.(md|markdown|qmd|txt)$/i.test(name)) changes.source = text;
      else if (/\.css$/i.test(name)) changes.template = text;
      else if (/\.json$/i.test(name)) {
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          throw new Error(`${name} is not valid JSON`);
        }
        if (!isObject(data) || !(data.format === FORMAT || isObject(data.styleValues))) {
          throw new Error(`${name} is not a Helium Studio workspace or settings file`);
        }
        for (const key of ["name", "templateId", "source", "template"]) if (typeof data[key] === "string") changes[key] = data[key];
        if (isObject(data.styleValues)) changes.styleValues = data.styleValues;
      } else throw new Error(`${name}: only .md, .css and .json files can be imported`);
    }
    return changes;
  }

  return { serialize, files, parse };
});
