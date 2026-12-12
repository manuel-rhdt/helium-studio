// Persistence in localStorage. The document and the view preferences have a key each, so that changing
// the zoom or the layout never writes text. Every write of the document carries a revision and the id of
// the tab: a tab whose copy is older than the stored one is refused instead of overwriting it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumStorage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DOC_KEY = "helium-studio:document";
  const PREFS_KEY = "helium-studio:prefs";
  const LEGACY_KEY = "helium-studio:markdown"; // document and preferences together; only read

  const DOC_FIELDS = ["name", "source", "template", "templateId", "styleValues", "markdownPreprocessing", "completeHtml", "customCss", "githubProject", "assetEntries"];
  const pick = (object, keys) => Object.fromEntries(keys.filter((k) => k in object).map((k) => [k, object[k]]));

  // The unedited built-in templates shipped before this revision. An exact fingerprint lets a saved
  // document receive the new defaults without overwriting a template the user has customized.
  const OLD_TEMPLATES = {
    default: { length: 14541, hash: "ae15ebffc50683ee" },
    letter: { length: 12961, hash: "122804c959d2a85" },
    article: { length: 13001, hash: "11f0d40ec8f75e81" },
    report: { length: 14464, hash: "c5274f87317cb12f" },
  };
  function templateHash(text) {
    let hash = 14695981039346656037n;
    for (let i = 0; i < text.length; i++) {
      hash = BigInt.asUintN(64, (hash ^ BigInt(text.charCodeAt(i))) * 1099511628211n);
    }
    return hash.toString(16);
  }
  function upgradeTemplate(doc, templates, oldTemplates = OLD_TEMPLATES) {
    if (typeof doc.template !== "string") return undefined;
    const old = oldTemplates[doc.templateId];
    const next = templates.find((template) => template.id === doc.templateId);
    if (old && next && doc.template.length === old.length && templateHash(doc.template) === old.hash) return next.css;
    return doc.template;
  }

  // `getStorage` may throw (storage disabled), as may every access
  function create(getStorage, tabId) {
    let revision = 0; // of the copy this tab has
    let written = null; // the document as last read or written, to skip writes that change nothing

    function read(key) {
      try {
        const value = JSON.parse(getStorage().getItem(key));
        return value && typeof value === "object" ? value : null;
      } catch {
        return null;
      }
    }

    function load() {
      const stored = read(DOC_KEY);
      const legacy = read(LEGACY_KEY) || {};
      revision = stored?.rev ?? 0;
      const doc = stored?.doc ?? pick(legacy, DOC_FIELDS);
      const prefs = read(PREFS_KEY) ?? Object.fromEntries(Object.entries(legacy).filter(([k]) => !DOC_FIELDS.includes(k)));
      return { doc, prefs };
    }

    // the document the tab starts with: nothing is written until it differs from this
    function adopt(doc) {
      written = JSON.stringify(pick(doc, DOC_FIELDS));
    }

    const isDirty = (doc) => JSON.stringify(pick(doc, DOC_FIELDS)) !== written;

    function isBehind() {
      const stored = read(DOC_KEY);
      return Boolean(stored) && stored.rev !== revision && stored.tab !== tabId;
    }

    // { ok: true } or { ok: false, reason: "conflict" | "unavailable" }
    function saveDoc(doc, { force = false } = {}) {
      if (!force && !isDirty(doc)) return { ok: true };
      if (!force && isBehind()) return { ok: false, reason: "conflict" };
      const next = Math.max(revision, read(DOC_KEY)?.rev ?? 0) + 1;
      const copy = pick(doc, DOC_FIELDS);
      try {
        getStorage().setItem(DOC_KEY, JSON.stringify({ rev: next, tab: tabId, doc: copy }));
      } catch {
        return { ok: false, reason: "unavailable" };
      }
      revision = next;
      written = JSON.stringify(copy);
      return { ok: true };
    }

    function savePrefs(state) {
      const prefs = Object.fromEntries(Object.entries(state).filter(([k]) => !DOC_FIELDS.includes(k)));
      try {
        getStorage().setItem(PREFS_KEY, JSON.stringify(prefs));
        return true;
      } catch {
        return false;
      }
    }

    return { load, adopt, isDirty, isBehind, saveDoc, savePrefs };
  }

  return { create, upgradeTemplate, templateHash, DOC_KEY, PREFS_KEY, LEGACY_KEY, DOC_FIELDS };
});
