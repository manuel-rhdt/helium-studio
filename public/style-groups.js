// Style groups: a `@settings` block with `use: <group>` stands for a whole range of settings and for the
// CSS rule that applies them, so a template declares the controls of an element once instead of
// spelling out every setting:
//
//   /* @settings
//   name: Block quotes
//   id: quote
//   use: text-style
//   selector: blockquote
//   defaults: { color: '#555555', style: italic }
//   except: [align]
//   settings:            # more settings of its own may follow
//     - id: quote-indent
//       ...
//   */
//
// `text-style` writes the settings <prefix>-font, -size, -weight, ... (the prefix is `prefix:` or else the id of
// the block) and, after the style sheet of the template, one rule `selector { ... }` with the declarations
// of the settings that are set. Only a setting that has a value writes a declaration: a font of "Default",
// or a number or colour that is unset (empty), leaves the template's own rule for that property alone, so
// a group that nothing was changed in adds no declarations other than its `defaults`.
//
//   selector   the CSS selector of the elements (required)
//   prefix     the start of the ids of the settings, default: the id of the block
//   defaults   the value each setting starts with, by key (below): a unit-less number for the numeric ones
//   only       the keys to offer (default: all)       except     the keys to leave out
//   units      the unit of a key that has a choice (below), by key: `units: { size: em }`. The root of a document
//              sizes things in pt; an element inside it should size them in em, which follows the root. The
//              numbers of `defaults` are in that unit.
//
// The keys with a choice of unit: size (pt, em), space-before and space-after (pt, em).
//
// The keys of `text-style`, in the order that the sidebar shows them:
//   font size weight style caps color line-height word-spacing letter-spacing align hyphens indent
//   space-before space-after widows orphans
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumStyleGroups = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const inherit = { label: "Default", value: "inherit" };
  const select = (title, prop, options, extra) => ({
    prop,
    setting: { title, type: "variable-select", default: "inherit", options: [inherit, ...options], ...extra },
  });
  const number = (title, prop, extra) => ({
    prop,
    setting: { title, type: "variable-number", optional: true, default: null, ...extra },
  });

  const TEXT_STYLE = {
    font: select(
      "Font",
      "font-family",
      [
        { label: "TeX Gyre Termes (serif)", value: '"TeX Gyre Termes", serif' },
        { label: "TeX Gyre Heros (sans)", value: '"TeX Gyre Heros", sans-serif' },
        { label: "TeX Gyre Cursor (mono)", value: '"TeX Gyre Cursor", monospace' },
      ],
      { fonts: true },
    ),
    size: number("Size", "font-size", { min: 4, max: 96, step: 0.5, format: "pt" }),
    weight: select("Weight", "font-weight", [
      { label: "Normal", value: "normal" },
      { label: "Bold", value: "bold" },
    ]),
    style: select("Style", "font-style", [
      { label: "Upright", value: "normal" },
      { label: "Italic", value: "italic" },
    ]),
    caps: select("Capitals", "font-variant-caps", [
      { label: "Normal", value: "normal" },
      { label: "Small caps", value: "small-caps" },
    ]),
    color: { prop: "color", setting: { title: "Color", type: "variable-color", optional: true, default: null } },
    "line-height": number("Line height", "line-height", { min: 0.8, max: 4, step: 0.05 }),
    "word-spacing": number("Word spacing", "word-spacing", { min: -0.3, max: 1, step: 0.01, format: "em" }),
    "letter-spacing": number("Letter spacing", "letter-spacing", { min: -0.1, max: 0.5, step: 0.005, format: "em" }),
    align: select("Alignment", "text-align", [
      { label: "Left", value: "left" },
      { label: "Right", value: "right" },
      { label: "Center", value: "center" },
      { label: "Justified", value: "justify" },
    ]),
    hyphens: select("Hyphenation", "hyphens", [
      { label: "Off", value: "none" },
      { label: "At soft hyphens only", value: "manual" },
      { label: "Automatic", value: "auto" },
    ]),
    indent: number("First-line indent", "text-indent", { min: -5, max: 10, step: 0.1, format: "em" }),
    "space-before": number("Space before", "margin-top", { min: 0, max: 100, step: 1, format: "pt" }),
    "space-after": number("Space after", "margin-bottom", { min: 0, max: 100, step: 1, format: "pt" }),
    widows: number("Widows", "widows", { min: 1, max: 6, step: 1 }),
    orphans: number("Orphans", "orphans", { min: 1, max: 6, step: 1 }),
  };

  const GROUPS = { "text-style": TEXT_STYLE };

  // the range of a key in each unit that it can be in (the first is the default)
  const UNITS = {
    size: { pt: { min: 4, max: 96, step: 0.5 }, em: { min: 0.3, max: 5, step: 0.05 } },
    "space-before": { pt: { min: 0, max: 100, step: 1 }, em: { min: 0, max: 6, step: 0.05 } },
    "space-after": { pt: { min: 0, max: 100, step: 1 }, em: { min: 0, max: 6, step: 0.05 } },
  };

  // What `use: <name>` stands for in a block with the parameters `params` (the mapping of the block):
  // { settings, group: { selector, entries: [{ id, prop }] } }, or a string with the error.
  function expand(name, params, blockId) {
    const keys = GROUPS[name];
    if (!keys) return `unknown group "${name}" (known: ${Object.keys(GROUPS).join(", ")})`;
    const selector = typeof params.selector === "string" ? params.selector.trim() : "";
    if (!selector) return `"${name}" needs a selector`;
    if (/[{};]|\/\*|<\/?style/i.test(selector)) return `the selector "${selector}" is not a selector`;
    const prefix = String(params.prefix ?? blockId);
    const list = (value) => (Array.isArray(value) ? value.map(String) : []);
    const only = params.only === undefined ? Object.keys(keys) : list(params.only);
    const except = list(params.except);
    const defaults = params.defaults && typeof params.defaults === "object" ? params.defaults : {};
    const units = params.units && typeof params.units === "object" ? params.units : {};
    const unknown = [...only, ...except, ...Object.keys(defaults), ...Object.keys(units)].filter((key) => !(key in keys));
    if (unknown.length) return `"${name}" has no setting "${unknown[0]}" (known: ${Object.keys(keys).join(", ")})`;
    const used = Object.keys(keys).filter((key) => only.includes(key) && !except.includes(key));
    for (const key of Object.keys(units)) {
      if (!UNITS[key]) return `"${key}" has no choice of unit`;
      if (!UNITS[key][units[key]]) return `"${key}" is in ${Object.keys(UNITS[key]).join(" or ")}, not ${units[key]}`;
    }
    const settings = used.map((key) => {
      const setting = { ...keys[key].setting, id: `${prefix}-${key}` };
      if (UNITS[key]) Object.assign(setting, UNITS[key][units[key] ?? "pt"], { format: units[key] ?? "pt" });
      if (key in defaults) setting.default = defaults[key];
      return setting;
    });
    return { settings, group: { selector, entries: used.map((key) => ({ id: `${prefix}-${key}`, prop: keys[key].prop })) } };
  }

  return { GROUPS, expand };
});
