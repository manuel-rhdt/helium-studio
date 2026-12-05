(() => {
  "use strict";

  // Auto-compile starts this long after the last keystroke. It can be short because compiles never pile
  // up: one requested while another is running waits for it, and further requests merge into that one
  // (see compile), so a slow document is recompiled back to back while typing, never once per character.
  const AUTO_COMPILE_DELAY_MS = 30;
  const GITHUB_CLIENT_ID = "Iv23lifEA6NXMB5ggULz";
  const $ = (id) => document.getElementById(id);
  let githubStorage;

  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  // ---------- persisted state ----------

  const tabId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const store = HeliumStorage.create(() => localStorage, tabId);
  const stored = store.load();
  const saved = { ...stored.prefs, ...stored.doc };
  const state = {
    name: saved.name || "Untitled Document",
    source: typeof saved.source === "string" ? saved.source : window.HELIUM_EXAMPLE,
    // the style sheet with its @settings (see styles.js), and the values chosen for those settings
    template: typeof saved.template === "string" ? saved.template : window.HELIUM_DEFAULT_TEMPLATE,
    templateId: window.HELIUM_TEMPLATES.some((t) => t.id === saved.templateId) ? saved.templateId : "default",
    styleValues: saved.styleValues && typeof saved.styleValues === "object" ? saved.styleValues : {},
    autoCompile: saved.autoCompile ?? true,
    layout: saved.layout || "split",
    editorWidth: saved.editorWidth || null,
    showSidebar: saved.showSidebar ?? true,
    sideTab: ["outline", "files"].includes(saved.sideTab) ? saved.sideTab : "style",
    zoom: saved.zoom || "fit-width",
    scrollSync: saved.scrollSync ?? true, // the preview follows the editor (`?gpu` only)
    ...(saved.githubProject && { githubProject: saved.githubProject }),
    ...(Array.isArray(saved.assetEntries) && { assetEntries: saved.assetEntries }),
  };
  store.adopt(state);
  const assetStorage = HeliumAssets.create(window.indexedDB);
  let workspaceAssets = new Map();
  let assetReady;

  let saveTimer;
  let saveProblem = null; // "conflict" | "unavailable"
  let leaving = false; // the user chose to reload and drop this tab's copy
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 300);
  }
  function save() {
    clearTimeout(saveTimer);
    store.savePrefs(state);
    const result = store.saveDoc(state);
    if (result.ok) showSaveProblem(store.isBehind() ? "conflict" : null);
    else {
      showSaveProblem(result.reason);
      if (result.reason === "unavailable") saveTimer = setTimeout(save, 5000);
    }
  }
  function showSaveProblem(problem) {
    saveProblem = problem;
    $("save-notice").hidden = !problem;
    if (!problem) return;
    const conflict = problem === "conflict";
    $("save-message").textContent = conflict
      ? "Another tab saved a newer version. This tab is not saving."
      : "Not saved: the browser's storage cannot be written.";
    $("save-reload").hidden = $("save-overwrite").hidden = !conflict;
  }
  function saveEditor() {
    if (githubStorage) {
      save();
      if (!saveProblem) githubStorage.save();
    }
    compile();
  }
  function download(name, content, type = "text/plain") {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const fileStem = () => (state.name || "document").replace(/[^\w.-]+/g, "_");
  const stylesheetName = () => `${fileStem()}-document.css`;
  async function exportFile(name) {
    try {
      if (name === "document.html" || name === "document.css") {
        await assetReady;
        const href = stylesheetName();
        const { html, css } = buildOutput(href);
        if (name === "document.html") download(`${fileStem()}-${name}`, html, "text/html;charset=utf-8");
        else download(href, (await HeliumFonts.embedStylesheet(css)).css, "text/css;charset=utf-8");
        return;
      }
      const contents = name === "workspace.json"
        ? HeliumWorkspace.serialize(state, await assetStorage.get(state.assetEntries ?? []))
        : HeliumWorkspace.files(state)[name];
      download(`${fileStem()}-${name}`, contents);
    } catch (error) {
      alert(`Export failed. ${error.message}`);
    }
  }
  $("save-download").onclick = () => exportFile("workspace.json");
  $("save-reload").onclick = () => {
    leaving = true;
    location.reload();
  };
  $("save-overwrite").onclick = () => {
    if (!confirm("Replace the newer version from the other tab with this tab's copy?")) return;
    const result = store.saveDoc(state, { force: true });
    showSaveProblem(result.ok ? null : result.reason);
  };
  // another tab wrote the document (this event never fires in the tab that wrote)
  window.addEventListener("storage", (event) => {
    if (event.key === HeliumStorage.DOC_KEY && store.isBehind()) showSaveProblem("conflict");
  });
  // what is still waiting for the timer; the revision check applies here too
  window.addEventListener("pagehide", () => {
    if (!leaving) save();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !leaving) save();
  });
  window.addEventListener("beforeunload", (event) => {
    if (leaving || !store.isDirty(state)) return;
    save();
    if (saveProblem) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  // Experimental: `?gpu` paints the preview with Vello GPU instead of pdf.js (see below).
  const GPU = new URLSearchParams(location.search).has("gpu");
  $("gpu-badge").hidden = !GPU;
  let latency = null; // `?latency`, see latency.js

  // ---------- editor ----------

  // The editor shows the Markdown source, the style template (CSS), or (read-only) the HTML document
  // generated from both.
  // A narrow screen (a phone) shows one pane at a time and keeps the sidebar in a drawer.
  const narrow = window.matchMedia("(max-width: 760px)");
  // A touch screen gets a plain textarea (see plain-editor.js): CodeMirror's own selection and rendering
  // do not work well with the touch handles, "Select all" and the keyboard.
  const plainEditor = window.matchMedia("(pointer: coarse)").matches;
  const editor = plainEditor
    ? HeliumPlainEditor.create($("editor-host"), { value: state.source, onSave: saveEditor })
    : CodeMirror($("editor-host"), {
    value: state.source,
    mode: "helium-markdown",
    lineNumbers: !narrow.matches,
    lineWrapping: true,
    styleActiveLine: true,
    indentUnit: 2,
    tabSize: 2,
    extraKeys: {
      "Ctrl-S": saveEditor,
      "Cmd-S": saveEditor,
      "Ctrl-Enter": () => compile(),
      "Cmd-Enter": () => compile(),
      Tab: (cm) => cm.execCommand(cm.somethingSelected() ? "indentMore" : "insertSoftTab"),
    },
  });
  const markdownDoc = editor.getDoc();
  const cssDoc = plainEditor ? HeliumPlainEditor.Doc(state.template) : CodeMirror.Doc(state.template, "css");
  const htmlDoc = plainEditor ? HeliumPlainEditor.Doc("") : CodeMirror.Doc("", "htmlmixed");
  let sourceView = "markdown";

  // the title of the PDF: the front matter's, else the first heading, else the project name
  function documentTitle(meta) {
    const title = typeof meta?.title === "string" ? meta.title.replace(/[*_`$]/g, "") : "";
    return title || HeliumMarkdown.headings(markdownDoc.getValue())[0]?.text || state.name;
  }

  // The complete HTML document that is sent to helium.
  // also returns the problems of the Markdown (front matter that is not valid YAML) for the log
  function buildOutput(stylesheetHref) {
    const { html, meta, errors } = HeliumMarkdown.renderDocument(markdownDoc.getValue(), {
      sourceLines: GPU,
      resolveImage: (src) => HeliumAssets.imageUrl(src, workspaceAssets),
    });
    const lang = typeof meta.lang === "string" && /^[A-Za-z]{2,3}(-[A-Za-z0-9]+)*$/.test(meta.lang) ? meta.lang : "en";
    const output = HeliumStyles.documentParts(html, state.template, state.styleValues, documentTitle(meta), lang, stylesheetHref);
    return { ...output, errors };
  }

  function refreshHtmlView() {
    if (sourceView !== "html") return;
    const scroll = editor.getScrollInfo();
    htmlDoc.setValue(buildOutput(stylesheetName()).html);
    editor.scrollTo(scroll.left, scroll.top);
  }

  // called whenever the Markdown or the style settings changed
  let autoTimer;
  function contentChanged() {
    persist();
    refreshHtmlView();
    $("pdf-viewer").classList.add("stale");
    if (state.autoCompile) {
      clearTimeout(autoTimer);
      autoTimer = setTimeout(compile, AUTO_COMPILE_DELAY_MS);
    }
  }

  markdownDoc.on("change", () => {
    state.source = markdownDoc.getValue();
    updateOutline();
    contentChanged();
  });

  cssDoc.on("change", () => {
    state.template = cssDoc.getValue();
    buildStylePanel();
    contentChanged();
  });

  function setSourceView(view) {
    sourceView = view;
    for (const b of document.querySelectorAll(".source-switch button")) {
      b.classList.toggle("active", b.dataset.source === view);
    }
    const isHtml = view === "html";
    $("source-tab").textContent = { markdown: "main.md", css: "style.css", html: "document.html" }[view];
    $("source-hint").textContent = isHtml
      ? "Export the HTML and its stylesheet from the sidebar"
      : view === "css"
        ? "@settings comments define the Style sidebar"
        : state.githubProject ? "Ctrl/⌘ + S to save" : "Ctrl/⌘ + S to recompile";
    editor.setOption("readOnly", isHtml);
    editor.swapDoc({ markdown: markdownDoc, css: cssDoc, html: htmlDoc }[view]);
    if (isHtml) refreshHtmlView();
    editor.refresh();
  }
  for (const b of document.querySelectorAll(".source-switch button")) b.onclick = () => setSourceView(b.dataset.source);

  document.addEventListener("keydown", (e) => {
    if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "s" || e.key === "Enter")) {
      e.preventDefault();
      if (e.key === "Enter") compile();
      else if (!e.repeat) saveEditor();
    }
  });

  // ---------- sidebar ----------

  function updateOutline() {
    const list = $("outline");
    list.textContent = "";
    for (const heading of HeliumMarkdown.headings(markdownDoc.getValue())) {
      if (heading.level > 3 || !heading.text) continue;
      const li = document.createElement("li");
      li.className = `level-${heading.level}`;
      li.textContent = heading.text;
      li.title = heading.text;
      li.onclick = () => {
        if (sourceView !== "markdown") setSourceView("markdown");
        if (narrow.matches) workspace.classList.remove("drawer-open"); // the drawer would cover the heading
        else editor.focus(); // (on a phone that would bring up the keyboard)
        editor.setCursor({ line: heading.line, ch: 0 });
        editor.scrollIntoView({ line: heading.line, ch: 0 }, 80);
      };
      list.appendChild(li);
    }
    if (!list.children.length) list.innerHTML = '<li class="empty">No headings</li>';
  }

  function setSideTab(tab) {
    state.sideTab = tab;
    for (const b of document.querySelectorAll("[data-side-tab]")) b.classList.toggle("active", b.dataset.sideTab === tab);
    $("style-panel").hidden = tab !== "style";
    $("outline-panel").hidden = tab !== "outline";
    $("files-panel").hidden = tab !== "files";
    persist();
  }
  for (const b of document.querySelectorAll("[data-side-tab]")) b.onclick = () => setSideTab(b.dataset.sideTab);

  // The style panel is generated from the @settings comments of the template (see styles.js). It is
  // rebuilt only when those change, so that editing the rest of the CSS keeps the focus and the open
  // sections.
  let panelKey = null;
  const openSections = new Map(); // section id -> open, as the user left it
  function buildStylePanel() {
    const { sections, errors } = HeliumStyles.parseTemplate(state.template);
    const key = JSON.stringify([sections, errors]);
    if (key === panelKey) return;
    panelKey = key;

    const values = HeliumStyles.resolve(sections, state.styleValues);
    const panel = $("style-controls");
    panel.textContent = "";

    for (const message of errors) {
      const p = document.createElement("p");
      p.className = "template-error";
      p.textContent = message;
      panel.appendChild(p);
    }
    if (!sections.length) {
      const p = document.createElement("p");
      p.className = "side-note";
      p.textContent = "The style sheet declares no settings. Add a /* @settings */ comment to it (CSS view) to get controls here.";
      panel.appendChild(p);
    }

    for (const section of sections) {
      const details = document.createElement("details");
      details.open = openSections.get(section.id) ?? !section.collapsed;
      details.ontoggle = () => openSections.set(section.id, details.open);
      const summary = document.createElement("summary");
      summary.textContent = section.name;
      details.appendChild(summary);
      const custom = section.custom ? HeliumCustomStyles.list(state.template).find((style) => style.id === section.id) : null;
      if (custom) addStyleTools(summary, details, section, custom);

      for (const setting of section.settings) {
        if (setting.type === "heading") {
          const h = document.createElement("div");
          h.className = "control-heading";
          h.textContent = setting.title;
          details.appendChild(h);
          continue;
        }
        if (setting.type === "info-text") {
          const p = document.createElement("p");
          p.className = "control-info";
          p.textContent = setting.description || setting.title;
          details.appendChild(p);
          continue;
        }
        const row = settingControl(setting, values[setting.id]);
        if (custom) {
          // a property of a style of the user can be taken out of it again
          const key = setting.id.slice(section.id.length + 1);
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "unset-button";
          remove.textContent = "−";
          remove.title = `Stop overriding ${setting.title.toLowerCase()} in this style`;
          remove.onclick = (event) => {
            event.preventDefault();
            delete state.styleValues[setting.id];
            editStyleSheet(HeliumCustomStyles.setKeys(state.template, custom.id, custom.keys.filter((k) => k !== key)));
          };
          row.appendChild(remove);
        }
        details.appendChild(row);
      }
      if (custom) addPropertyPicker(details, custom);
      panel.appendChild(details);
    }
    panel.appendChild(newStyleForm());
  }

  // ---------- styles of the user (public/custom-styles.js) ----------

  // the style sheet is the source of the styles, so changing one means changing its text
  function editStyleSheet(css) {
    if (css !== state.template) cssDoc.setValue(css); // updates state.template and the sidebar through the change handler
  }

  function iconButton(text, title, onclick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "unset-button";
    button.textContent = text;
    button.title = title;
    button.onclick = (event) => {
      event.preventDefault(); // the summary would toggle its section
      event.stopPropagation();
      onclick();
    };
    return button;
  }

  function addStyleTools(summary, details, section, custom) {
    summary.append(
      iconButton("✎", "Rename", () => {
        const name = prompt("Name of the style", section.name);
        if (name) editStyleSheet(HeliumCustomStyles.rename(state.template, custom.id, name));
      }),
      iconButton("🗑", "Delete this style", () => {
        if (!confirm(`Delete the style “${section.name}”? Text that uses .${custom.cls} keeps the class but loses its look.`)) return;
        for (const id of Object.keys(state.styleValues)) if (id.startsWith(`${custom.id}-`)) delete state.styleValues[id];
        editStyleSheet(HeliumCustomStyles.remove(state.template, custom.id));
      }),
    );
    const hint = document.createElement("p");
    hint.className = "control-info";
    hint.textContent = `Use it as ::: {.${custom.cls}} for a block, or [text]{.${custom.cls}} for a span. What is not set here is inherited.`;
    details.appendChild(hint);
  }

  function addPropertyPicker(details, custom) {
    const rest = HeliumCustomStyles.KEYS.filter((key) => !custom.keys.includes(key));
    if (!rest.length) return;
    const select = document.createElement("select");
    select.className = "add-property";
    select.add(new Option("+ Add a property…", ""));
    for (const key of rest) select.add(new Option(HeliumCustomStyles.TITLES[key], key));
    select.onchange = () => {
      if (!select.value) return;
      openSections.set(custom.id, true);
      editStyleSheet(HeliumCustomStyles.setKeys(state.template, custom.id, [...custom.keys, select.value]));
    };
    details.appendChild(select);
  }

  function newStyleForm() {
    const form = document.createElement("form");
    form.className = "new-style";
    const input = Object.assign(document.createElement("input"), { type: "text", placeholder: "New style, e.g. Note", maxLength: 60 });
    const button = Object.assign(document.createElement("button"), { type: "submit", textContent: "Add style" });
    const message = document.createElement("p");
    message.className = "template-error";
    message.hidden = true;
    form.append(input, button, message);
    form.onsubmit = (event) => {
      event.preventDefault();
      const result = HeliumCustomStyles.add(state.template, input.value);
      if (result.error) {
        message.textContent = result.error;
        message.hidden = false;
        return;
      }
      openSections.set(result.id, true);
      editStyleSheet(result.css);
    };
    return form;
  }

  function settingControl(setting, value) {
    const row = document.createElement("label");
    row.className = "control";
    if (setting.description) row.title = setting.description;
    const label = document.createElement("span");
    label.textContent = setting.title;
    row.appendChild(label);
    const field = document.createElement("span");
    field.className = "field";

    const apply = (v) => {
      state.styleValues[setting.id] = v;
      contentChanged();
    };
    let input;
    switch (setting.type) {
      case "variable-select":
      case "class-select":
        input = document.createElement("select");
        for (const option of setting.options) {
          let parent = input;
          if (option.group) {
            parent = [...input.children].find((g) => g.label === option.group);
            if (!parent) input.append((parent = Object.assign(document.createElement("optgroup"), { label: option.group })));
          }
          parent.append(new Option(option.label, option.value));
        }
        input.value = value;
        input.onchange = () => apply(input.value);
        break;
      case "variable-color":
        input = document.createElement("input");
        input.type = "color";
        input.value = value ?? "#000000";
        if (setting.optional) {
          // unset (null) writes nothing; the × button unsets it again
          const clear = document.createElement("button");
          clear.type = "button";
          clear.className = "unset-button";
          clear.textContent = "×";
          clear.title = "Unset: use the template's own color";
          input.classList.toggle("unset", value === null);
          clear.hidden = value === null;
          input.oninput = () => {
            input.classList.remove("unset");
            clear.hidden = false;
            apply(input.value);
          };
          clear.onclick = (event) => {
            event.preventDefault();
            input.classList.add("unset");
            clear.hidden = true;
            apply(null);
          };
          field.appendChild(clear);
          field.insertBefore(input, clear);
          row.appendChild(field);
          return row;
        }
        input.oninput = () => apply(input.value);
        break;
      case "variable-text":
        input = document.createElement("input");
        input.type = "text";
        input.value = value;
        input.oninput = () => apply(input.value);
        break;
      case "class-toggle":
        input = document.createElement("input");
        input.type = "checkbox";
        input.checked = value;
        input.onchange = () => apply(input.checked);
        break;
      case "variable-number-slider": {
        input = document.createElement("input");
        input.type = "range";
        Object.assign(input, { min: setting.min, max: setting.max, step: setting.step, value });
        const shown = document.createElement("span");
        shown.className = "slider-value";
        shown.textContent = `${value}${setting.format}`;
        input.oninput = () => {
          shown.textContent = `${input.valueAsNumber}${setting.format}`;
          apply(input.valueAsNumber);
        };
        field.append(input, shown);
        row.appendChild(field);
        return row;
      }
      default: {
        input = document.createElement("input");
        input.type = "number";
        if (Number.isFinite(setting.min)) input.min = setting.min;
        if (Number.isFinite(setting.max)) input.max = setting.max;
        input.step = setting.step;
        input.value = value ?? "";
        if (setting.optional) input.placeholder = "—"; // empty: the setting writes nothing
        input.oninput = () => {
          if (setting.optional && input.value === "") return apply(null);
          const v = HeliumStyles.check(setting, input.valueAsNumber);
          if (v !== undefined) apply(v);
        };
        input.onblur = () =>
          (input.value = HeliumStyles.resolve([{ settings: [setting] }], state.styleValues)[setting.id] ?? "");
      }
    }
    field.appendChild(input);
    if (setting.format && setting.type === "variable-number") field.append(` ${setting.format}`);
    row.appendChild(field);
    return row;
  }

  $("reset-style").onclick = () => {
    state.styleValues = {};
    panelKey = null;
    buildStylePanel();
    contentChanged();
  };

  // Templates (public/default-template.js and public/templates/*.js): choosing one replaces the style
  // sheet, and the document too while it is still the example of a template.
  const templates = window.HELIUM_TEMPLATES;
  const exampleOf = (id) => templates.find((t) => t.id === id)?.example ?? window.HELIUM_EXAMPLE;
  const templateSelect = $("template-select");
  for (const t of templates) templateSelect.add(new Option(t.name, t.id));
  templateSelect.value = state.templateId;
  templateSelect.onchange = () => {
    const next = templates.find((t) => t.id === templateSelect.value);
    const edited = !templates.some((t) => t.css === state.template);
    if (edited && !confirm(`Replace your edited style sheet with the template “${next.name}”?`)) {
      templateSelect.value = state.templateId;
      return;
    }
    const showsExample = templates.some((t) => exampleOf(t.id) === markdownDoc.getValue());
    state.templateId = next.id;
    cssDoc.setValue(next.css); // updates state.template and the sidebar through the change handler
    if (showsExample) markdownDoc.setValue(exampleOf(next.id));
    persist();
  };

  // ---------- compile ----------

  let compiling = false;
  const BUSY_DELAY_MS = 400;
  let busyTimer = 0;
  let busyShown = false;
  let pendingCompile = false;
  let lastPdf = null;

  // umbruch runs as WebAssembly in a worker (render-worker.js), so rendering is entirely client-side.
  // The worker is created on first use; one that crashed or hung is thrown away and replaced.
  const RENDER_TIMEOUT_MS = 60_000;
  let worker = null;
  let rendererReady = false;
  let nextRequest = 0;
  const pending = new Map();

  function stopWorker(reason) {
    worker?.terminate();
    worker = null;
    rendererReady = false;
    for (const [, settle] of pending) settle({ ok: false, error: reason, log: "", ms: 0 });
    pending.clear();
  }

  function startWorker() {
    const w = new Worker("render-worker.js", { type: "module" });
    w.onmessage = ({ data }) => {
      if (data.type === "ready") {
        rendererReady = true;
        return;
      }
      const settle = pending.get(data.id);
      pending.delete(data.id);
      if (data.crashed) stopWorker(data.error);
      settle?.({ ok: Boolean(data.pdf), ...data });
    };
    // the script or the WebAssembly module could not be loaded (or the browser has no module workers)
    w.onerror = (event) => {
      if (w === worker) stopWorker(`Could not load the renderer${event.message ? `: ${event.message}` : ""}`);
    };
    return w;
  }

  function renderInWorker(html) {
    return new Promise((resolve) => {
      const id = ++nextRequest;
      const timer = setTimeout(() => {
        if (pending.has(id)) stopWorker(`Rendering took longer than ${RENDER_TIMEOUT_MS / 1000} s and was stopped`);
      }, RENDER_TIMEOUT_MS);
      pending.set(id, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      if (!rendererReady) setStatus("Loading the renderer…");
      worker ??= startWorker();
      worker.postMessage({ id, html });
    });
  }

  // Experimental: `?gpu` paints the pages with Vello GPU through WebGL2, straight from umbruch's layout,
  // instead of making a PDF and drawing that with pdf.js. The renderer needs a canvas, so umbruch runs on
  // the main thread in this mode (typing stalls while a document is laid out); the PDF is only made, from
  // that same layout, when it is downloaded.
  let gpu = null; // { viewer, canvas, mod }
  let gpuPages = 0;
  let gpuSizes = []; // [width, height] of every page of the loaded document, in CSS pixels at 100%
  let gpuMs = 0;
  let lastHtml = null; // what the viewer has loaded: to load it again into a new viewer
  let gpuLost = false; // the WebGL context of the viewer has been lost
  let gpuRecovering = false;
  let syncPoints = []; // [{ line, page, y }] by line, and by position in the document (y in CSS pixels on the page)
  let syncFollows = true; // false once the preview has been scrolled by hand, until the editor scrolls again

  async function startGpu() {
    if (gpu && !gpuLost) return gpu;
    setStatus("Loading the renderer…");
    const mod = await import("./umbruch/umbruch_wasm.js");
    await mod.default();
    if (!mod.GpuViewer) throw new Error("this umbruch build has no GpuViewer (build it with --features gpu-output)");
    const canvas = document.createElement("canvas");
    // A browser takes the WebGL context away from a page in the background (a phone does it readily).
    // The renderer cannot get it back, so the next paint makes a new viewer.
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      if (gpu?.canvas === canvas) gpuLost = true;
    });
    const viewer = new mod.GpuViewer(canvas);
    while (!viewer.ready()) await new Promise((resolve) => requestAnimationFrame(resolve));
    const old = gpu;
    gpu = { viewer, canvas, mod };
    gpuLost = false;
    try {
      old?.viewer.free();
    } catch {
      /* the old viewer was lost with its context */
    }
    return gpu;
  }

  async function renderOnGpu(html) {
    try {
      const { viewer } = await startGpu();
      await new Promise((resolve) => setTimeout(resolve)); // let the status text paint before layout blocks
      const started = performance.now();
      gpuPages = viewer.load(html);
      latency?.layout(started, performance.now());
      lastHtml = html;
      gpuSizes = Array.from({ length: gpuPages }, (_, i) => viewer.page_size(i)); // once here, not on every zoom step
      gpuDoc++;
      syncPoints = syncPointsOf(viewer);
      gpuMs = performance.now() - started;
      return { ok: true, pages: gpuPages, log: viewer.log, ms: gpuMs };
    } catch (err) {
      return { ok: false, error: String(err?.message ?? err), log: "", ms: 0 };
    }
  }

  async function compile() {
    clearTimeout(autoTimer);
    if (compiling) {
      pendingCompile = true;
      return;
    }
    compiling = true;
    // The button only shows that it is working once a compile has taken a while (a run of back-to-back
    // compiles counts as one): compiles are usually so quick that showing it each time just flickers.
    // The status text stays until the result replaces it, for the same reason.
    if (!busyTimer && !busyShown) {
      busyTimer = setTimeout(() => {
        busyTimer = 0;
        busyShown = true;
        document.querySelector(".recompile-group").classList.add("compiling");
      }, BUSY_DELAY_MS);
    }

    await assetReady;
    // Google Fonts that the style names are fetched (once, then cached) and embedded for the renderer
    const { html, errors: markdownErrors } = buildOutput();
    const fonts = await HeliumFonts.embed(html);
    const result = GPU ? await renderOnGpu(fonts.html) : await renderInWorker(fonts.html);
    if (markdownErrors.length || fonts.warnings.length) {
      result.log = [...markdownErrors.map((e) => `[WARN markdown] ${e}`), ...fonts.warnings, result.log]
        .filter(Boolean)
        .join("\n");
    }

    if (result.ok) {
      lastPdf = GPU ? null : result.pdf;
      $("download").disabled = false;
      try {
        if (GPU) {
          const painted = drawGpuPages();
          if (syncFollows) syncPreview();
          setStatus(`Layout ${(result.ms / 1000).toFixed(2)} s, GPU paint of the visible pages ${(painted / 1000).toFixed(2)} s`);
        } else {
          await renderPdf(lastPdf.slice());
          setStatus(`Compiled in ${(result.ms / 1000).toFixed(2)} s`);
        }
        $("pdf-viewer").classList.remove("stale");
      } catch (err) {
        Object.assign(result, { ok: false, error: `Could not display the PDF: ${err.message}` });
      }
    }
    showLogs(result);
    if (!result.ok) {
      setStatus("Compile failed");
      openLogs();
    }

    compiling = false;
    if (pendingCompile) {
      pendingCompile = false;
      compile();
    } else {
      clearTimeout(busyTimer);
      busyTimer = 0;
      busyShown = false;
      document.querySelector(".recompile-group").classList.remove("compiling");
    }
  }

  function setStatus(text) {
    $("compile-status").textContent = text;
  }

  // ---------- PDF rendering ----------

  let pdfDoc = null;
  // One pdf.js worker for the whole session: without it every getDocument starts a new worker (and
  // parses pdf.worker.js again), and destroying the previous document tears that worker down.
  const pdfWorker = new pdfjsLib.PDFWorker();

  async function renderPdf(data) {
    const doc = await pdfjsLib.getDocument({ data, worker: pdfWorker }).promise;
    if (pdfDoc) pdfDoc.destroy();
    pdfDoc = doc;
    await drawPages();
  }

  function currentScale(page) {
    const viewer = $("pdf-viewer");
    const base = page.getViewport({ scale: 1 });
    const availableWidth = viewer.clientWidth - 32;
    if (state.zoom === "fit-width") return Math.max(0.25, availableWidth / base.width);
    if (state.zoom === "fit-page") {
      return Math.max(0.25, Math.min(availableWidth / base.width, (viewer.clientHeight - 32) / base.height));
    }
    return Number(state.zoom) * (96 / 72);
  }

  // Draws pdfDoc into the viewer. The canvases of the previous drawing stay in place (stretched if the
  // size changed) so the layout and the scroll position hold, and the pages are redrawn one by one, those
  // in view first, each swapped in when it is finished. The promise resolves once the pages in view are
  // done; the rest are drawn afterwards unless a newer call (another compile, a zoom) takes over.
  let drawToken = 0;
  async function drawPages() {
    if (GPU) {
      if (gpu && gpuPages) drawGpuPages();
      return;
    }
    if (!pdfDoc) return;
    const token = ++drawToken;
    const doc = pdfDoc;
    const viewer = $("pdf-viewer");
    const dpr = window.devicePixelRatio || 1;

    const pages = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)));
    if (token !== drawToken) return;
    const viewports = pages.map((page) => page.getViewport({ scale: currentScale(page) }));

    // keep the reading position across recompiles and zooms, like Overleaf does
    const scrollRatio = viewer.scrollHeight > viewer.clientHeight ? viewer.scrollTop / viewer.scrollHeight : 0;
    const scrollTop = viewer.scrollTop;
    const old = [...viewer.querySelectorAll("canvas.pdf-page")];
    let resized = old.length !== pages.length;
    const slots = viewports.map((viewport, i) => {
      const canvas = old[i] ?? document.createElement("canvas");
      canvas.className = "pdf-page";
      const width = `${Math.floor(viewport.width)}px`;
      const height = `${Math.floor(viewport.height)}px`;
      if (canvas.style.width !== width || canvas.style.height !== height) resized = true;
      canvas.style.width = width;
      canvas.style.height = height;
      return canvas;
    });
    if (old.length !== slots.length || viewer.children.length !== slots.length) viewer.replaceChildren(...slots);
    viewer.scrollTop = resized ? scrollRatio * viewer.scrollHeight : scrollTop;

    // pages in view first, then outward from them
    const view = viewer.getBoundingClientRect();
    const distance = slots.map((canvas) => {
      const r = canvas.getBoundingClientRect();
      return r.bottom < view.top ? view.top - r.bottom : r.top > view.bottom ? r.top - view.bottom : 0;
    });
    const order = slots.map((_, i) => i).sort((a, b) => distance[a] - distance[b] || a - b);

    const drawPage = async (i) => {
      const viewport = viewports[i];
      const canvas = document.createElement("canvas");
      canvas.className = "pdf-page";
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = slots[i].style.width;
      canvas.style.height = slots[i].style.height;
      try {
        await pages[i].render({
          canvasContext: canvas.getContext("2d"),
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null,
        }).promise;
      } catch (err) {
        if (doc !== pdfDoc) return false; // the document was replaced by a newer compile meanwhile
        throw err;
      }
      if (token !== drawToken) return false;
      slots[i].replaceWith(canvas);
      slots[i] = canvas;
      return true;
    };

    const visible = order.filter((i) => distance[i] === 0);
    const rest = order.filter((i) => distance[i] !== 0);
    for (const i of visible) if (!(await drawPage(i))) return;
    (async () => {
      for (const i of rest) if (!(await drawPage(i))) return;
    })().catch((err) => console.error("Could not draw a page", err));
  }

  // The GPU viewer (see GPU above). Every page is a box of its final size, so the layout and the scroll
  // position hold, with one tile canvas in it that holds just the part of the page that is in view (and
  // half a screen around it), painted at the device's resolution. At 100% that is the whole page; zoomed
  // far in, a whole page would be far larger than a canvas can be, and the tile is all that exists.
  // Pages far away have no tile (a long document at 2x would otherwise hold gigabytes of canvases).
  // A tile is painted into the viewer's one WebGL canvas and copied into its own 2D canvas, because a
  // browser allows only a few WebGL contexts.
  //
  // Zooming resizes the boxes at once, with the tiles stretched, and paints sharp tiles when the gesture
  // has paused: that is what makes pinching and animated zooming smooth.
  const ZOOM_MIN = 0.1;
  const ZOOM_MAX = 32;
  const MAX_TILE = 4096; // device pixels on a side: stays below the drawing buffer limit of most GPUs
  // Device pixels in a tile. A tile is painted (on the main thread) and kept as a canvas, 4 bytes a
  // pixel, for each page near the view, so on a phone, whose screen is at 3 pixels per CSS pixel, tiles
  // of what is in view plus half a screen around it took a second to paint and many tens of MB each.
  const MAX_TILE_AREA = window.matchMedia("(pointer: coarse)").matches ? 4e6 : MAX_TILE * MAX_TILE;
  let gpuTiled = new Set(); // the slots that have a tile, so that the others need not be looked at
  let gpuSlots = []; // per page: { box, canvas, width, height (CSS pixels at 100%), scale, tile }
  let gpuDoc = 0; // bumped for every document that is loaded
  let gpuToken = 0;
  let gpuZooming = false; // a zoom gesture is under way: the tiles are not repainted until it pauses
  let gpuZoomTimer = 0;
  let gpuContent = null; // the box that holds the page boxes
  let gpuGesture = null; // the anchor of the zoom gesture under way

  const clampZoom = (zoom) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

  // `available` is the room for a page: the viewer's size minus its padding. It is read once for all
  // the pages, because reading it for each page right after resizing the one before forces the browser
  // to lay out the document again every time.
  function gpuScale(width, height, available) {
    if (state.zoom === "fit-width") return clampZoom(Math.max(0.25, available.width / width));
    if (state.zoom === "fit-page") {
      return clampZoom(Math.max(0.25, Math.min(available.width / width, available.height / height)));
    }
    return clampZoom(Number(state.zoom));
  }

  // A point in the viewer as a page and a position in it, to put the same point back under the same
  // spot of the screen after the pages have been resized.
  function gpuAnchor(clientX, clientY) {
    if (!gpuSlots.length) return null;
    // the pages are in order, so the nearest one is found by bisection, not by looking at every page
    const next = gpuPageAt(clientY);
    let best = null;
    for (const index of [next - 1, next]) {
      if (index < 0 || index >= gpuSlots.length) continue;
      const r = gpuSlots[index].box.getBoundingClientRect();
      const gap = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
      if (!best || gap < best.gap) best = { index, gap, r };
    }
    const { r } = best;
    return { index: best.index, fx: (clientX - r.left) / (r.width || 1), fy: (clientY - r.top) / (r.height || 1), clientX, clientY };
  }

  // The first page that ends below `y` (in client coordinates), or the last page.
  function gpuPageAt(y) {
    let lo = 0;
    let hi = gpuSlots.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (gpuSlots[mid].box.getBoundingClientRect().bottom < y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function restoreGpuAnchor(anchor) {
    if (!anchor || !gpuSlots[anchor.index]) return;
    const container = $("pdf-viewer");
    const r = gpuSlots[anchor.index].box.getBoundingClientRect();
    container.scrollLeft += r.left + anchor.fx * r.width - anchor.clientX;
    container.scrollTop += r.top + anchor.fy * r.height - anchor.clientY;
  }

  // The page boxes, at the scale of the zoom setting; the tiles they hold are stretched to match.
  function layoutGpuPages() {
    const container = $("pdf-viewer");
    const available = { width: container.clientWidth - 32, height: container.clientHeight - 32 };
    const reuse = gpuSlots.length === gpuPages;
    const slots = [];
    for (let i = 0; i < gpuPages; i++) {
      const [width, height] = gpuSizes[i]; // CSS pixels
      let slot = reuse ? gpuSlots[i] : null;
      if (!slot) {
        const box = document.createElement("div");
        box.className = "pdf-page gpu-page";
        const canvas = document.createElement("canvas");
        canvas.className = "pdf-tile";
        box.append(canvas);
        slot = { box, canvas, tile: null };
      }
      Object.assign(slot, { width, height, scale: gpuScale(width, height, available) });
      const w = `${width * slot.scale}px`;
      const h = `${height * slot.scale}px`;
      if (slot.cssWidth !== w || slot.cssHeight !== h) {
        slot.box.style.width = slot.cssWidth = w;
        slot.box.style.height = slot.cssHeight = h;
      }
      placeTile(slot);
      slots.push(slot);
    }
    gpuSlots = slots;
    if (!reuse) gpuTiled = new Set();
    // the pages are in a box of their own, which a pinch moves and scales as a whole (see below)
    gpuContent ??= Object.assign(document.createElement("div"), { className: "gpu-pages" });
    if (gpuContent.parentNode !== container) container.replaceChildren(gpuContent);
    if (!reuse || gpuContent.children.length !== slots.length) gpuContent.replaceChildren(...slots.map((slot) => slot.box));
  }

  function placeTile(slot) {
    const { tile, canvas } = slot;
    if (!tile) return;
    const r = slot.scale / tile.scale; // the tile was painted at another scale if the zoom has changed since
    canvas.style.left = `${tile.x * r}px`;
    canvas.style.top = `${tile.y * r}px`;
    canvas.style.width = `${tile.w * r}px`;
    canvas.style.height = `${tile.h * r}px`;
  }

  function dropTile(slot) {
    gpuTiled.delete(slot);
    slot.tile = null;
    slot.canvas.width = 1; // frees the bitmap
    slot.canvas.height = 1;
    slot.canvas.style.width = slot.canvas.style.height = "0px";
  }

  // Lays out the pages and paints those in view, keeping the reading position. Returns the milliseconds
  // that the pages in view took.
  function drawGpuPages() {
    const view = $("pdf-viewer").getBoundingClientRect();
    const anchor = gpuAnchor(view.left + view.width / 2, view.top + 1);
    layoutGpuPages();
    restoreGpuAnchor(anchor);
    return paintGpuVisible();
  }

  const overlap = (lo, hi, from, to) => [Math.max(lo, from), Math.min(hi, to)];
  // [lo, hi] cut down to `max` long, around [keepLo, keepHi] as far as that fits
  function fitSpan(lo, hi, keepLo, keepHi, max) {
    if (hi - lo <= max) return [lo, hi];
    const start = Math.min(hi - max, Math.max(lo, (keepLo + keepHi) / 2 - max / 2));
    return [start, start + max];
  }

  // a new viewer, with the document of the lost one, to paint with again
  async function recoverGpu() {
    if (gpuRecovering) return;
    gpuRecovering = true;
    const status = $("compile-status").textContent;
    try {
      const { viewer } = await startGpu();
      if (lastHtml) {
        viewer.load(lastHtml);
        syncPoints = syncPointsOf(viewer);
      }
      setStatus(status); // startGpu said that it was loading the renderer
      paintGpuVisible();
    } catch (err) {
      setStatus(`The preview could not be restored: ${err?.message ?? err}`);
    } finally {
      gpuRecovering = false;
    }
  }

  function paintGpuVisible() {
    if (gpu && !gpuLost && gpu.canvas.getContext("webgl2")?.isContextLost()) gpuLost = true; // the event may not have come yet
    if (gpuLost) {
      recoverGpu();
      return 0;
    }
    if (!gpu || !gpuSlots.length || gpuZooming) return 0;
    const token = ++gpuToken;
    const { viewer, canvas: glCanvas } = gpu;
    const dpr = window.devicePixelRatio || 1;
    const view = $("pdf-viewer").getBoundingClientRect();
    const [gx, gy] = [view.width / 2, view.height / 2]; // painted ahead of the scrolling
    const key = (slot) => `${gpuDoc}:${slot.scale}:${dpr}`;

    // for the pages near the view: what is in view, what to have painted, and how far they are from it
    const info = new Map();
    for (let i = gpuPageAt(view.top - gy); i < gpuSlots.length; i++) {
      const r = gpuSlots[i].box.getBoundingClientRect();
      if (r.top > view.bottom + gy) break;
      const part = (margin) => {
        const [x0, x1] = overlap(0, r.width, view.left - margin[0] - r.left, view.right + margin[0] - r.left);
        const [y0, y1] = overlap(0, r.height, view.top - margin[1] - r.top, view.bottom + margin[1] - r.top);
        return x1 > x0 && y1 > y0 ? { x0, x1, y0, y1 } : null; // in the coordinates of the page's box
      };
      const distance = Math.max(0, r.top - view.bottom, view.top - r.bottom);
      info.set(i, { visible: part([0, 0]), slack: part([gx / 2, gy / 2]), ahead: part([gx, gy]), distance });
    }

    for (const slot of [...gpuTiled]) {
      const r = slot.box.getBoundingClientRect();
      if (Math.max(0, r.top - view.bottom, view.top - r.bottom) > 3 * view.height) dropTile(slot);
    }

    const covers = (tile, want) =>
      tile.x <= want.x0 + 0.5 && tile.y <= want.y0 + 0.5 && tile.x + tile.w >= want.x1 - 0.5 && tile.y + tile.h >= want.y1 - 0.5;
    const paint = (i) => {
      const slot = gpuSlots[i];
      const { visible, ahead } = info.get(i);
      const [x0, x1] = fitSpan(ahead.x0, ahead.x1, visible?.x0 ?? ahead.x0, visible?.x1 ?? ahead.x1, MAX_TILE / dpr);
      // the height is what the area allows for that width, and never less than what is in view
      const inView = visible ? (visible.x1 - visible.x0) * (visible.y1 - visible.y0) * dpr * dpr : 0;
      const room = Math.min(MAX_TILE, Math.floor(Math.max(MAX_TILE_AREA, inView * 1.3) / Math.max(1, (x1 - x0) * dpr))) / dpr;
      const [y0, y1] = fitSpan(ahead.y0, ahead.y1, visible?.y0 ?? ahead.y0, visible?.y1 ?? ahead.y1, room);
      const x = Math.floor(x0 * dpr) / dpr; // on whole device pixels, so the tile is not resampled
      const y = Math.floor(y0 * dpr) / dpr;
      const w = Math.ceil((x1 - x) * dpr);
      const h = Math.ceil((y1 - y) * dpr);
      viewer.render_region(i, slot.scale * dpr, x * dpr, y * dpr, w, h);
      slot.canvas.width = w;
      slot.canvas.height = h;
      slot.canvas.getContext("2d").drawImage(glCanvas, 0, 0); // before anything else touches the WebGL canvas
      slot.tile = { key: key(slot), scale: slot.scale, x, y, w: w / dpr, h: h / dpr };
      gpuTiled.add(slot);
      placeTile(slot);
    };
    // a page needs painting if it has no sharp tile or the view has come near the edge of its tile
    const stale = (i) => {
      const { tile } = gpuSlots[i];
      const { visible, slack } = info.get(i);
      return !tile || tile.key !== key(gpuSlots[i]) || (slack && !covers(tile, slack)) || (visible && !covers(tile, visible));
    };
    const todo = [...info.keys()]
      .filter((i) => info.get(i).ahead && stale(i))
      .sort((a, b) => info.get(a).distance - info.get(b).distance || a - b);

    const started = performance.now();
    const inView = todo.filter((i) => info.get(i).visible);
    for (const i of inView) paint(i);
    const took = performance.now() - started;

    // the pages around the view, one per frame so that scrolling and typing stay responsive
    const rest = todo.filter((i) => !info.get(i).visible);
    const next = () => {
      if (token !== gpuToken || gpuZooming || !rest.length) return;
      paint(rest.shift());
      requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
    return took;
  }

  // coming back to the page is when a lost context shows
  document.addEventListener("visibilitychange", () => {
    if (GPU && !document.hidden) paintGpuVisible();
  });

  let gpuScrollFrame = 0;
  $("pdf-viewer").addEventListener("scroll", () => {
    if (!GPU || gpuScrollFrame || gpuZooming) return;
    gpuScrollFrame = requestAnimationFrame(() => {
      gpuScrollFrame = 0;
      paintGpuVisible();
    });
  });

  // ---------- scroll sync (GPU mode) ----------

  // The editor drives the preview: the line at the top of the editor is put at the top of the preview.
  // Every block of the Markdown carries the lines it came from (`data-src-line`, `data-src-end`) and the
  // layout says where each one was put, on which pages, so a line is found in the preview by
  // interpolating between the blocks that surround it.

  function syncPointsOf(viewer) {
    let found;
    try {
      found = viewer.query("[data-src-line]", ["data-src-line", "data-src-end"], false);
    } catch (err) {
      console.warn("scroll sync is off:", err);
      return [];
    }
    return HeliumScrollMap.syncPoints(found);
  }

  // where a point is in the scrolled content of the preview, in pixels
  function previewY(point) {
    const slot = gpuSlots[point.page];
    if (!slot) return null;
    const container = $("pdf-viewer");
    return slot.box.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop + point.y * slot.scale;
  }

  const previewYOfLine = (line) => HeliumScrollMap.yOfLine(syncPoints, line, previewY);
  const lineAtPreviewY = (y) => HeliumScrollMap.lineAtY(syncPoints, y, previewY);
  const editorTopLine = (info) =>
    HeliumScrollMap.lineAtEditorHeight(
      info.top,
      (height) => editor.lineAtHeight(height, "local"),
      (line) => editor.heightAtLine(line, "local"),
    );

  // Puts the preview where `line` of the source is (by default the line at the top of the editor).
  function syncPreview(line = null) {
    if (!GPU || !state.scrollSync || !gpu || gpuZooming || sourceView !== "markdown" || !gpuSlots.length) return;
    const container = $("pdf-viewer");
    if (!container.clientHeight) return; // not shown
    const info = editor.getScrollInfo();
    const max = Math.max(0, container.scrollHeight - container.clientHeight);
    let target;
    if (line !== null) target = line <= 0 ? 0 : previewYOfLine(line);
    else if (info.top <= 0) target = 0;
    else if (info.top + info.clientHeight >= info.height - 2) target = max; // both ends meet
    else target = previewYOfLine(editorTopLine(info));
    if (target === null || target === undefined) return;
    container.scrollTop = Math.min(max, Math.max(0, target));
  }

  let syncFrame = 0;
  editor.on("scroll", () => {
    if (!GPU || !state.scrollSync || syncFrame) return;
    syncFollows = true;
    syncFrame = requestAnimationFrame(() => {
      syncFrame = 0;
      syncPreview();
    });
  });
  const syncButton = $("sync-btn");
  syncButton.hidden = !GPU;
  syncButton.setAttribute("aria-pressed", String(state.scrollSync));
  syncButton.onclick = () => {
    state.scrollSync = !state.scrollSync;
    syncButton.setAttribute("aria-pressed", String(state.scrollSync));
    persist();
    if (state.scrollSync) {
      syncFollows = true;
      syncPreview();
    }
  };
  // the preview is the reader's when they scroll it themselves
  for (const type of ["wheel", "pointerdown", "touchstart", "keydown"]) {
    $("pdf-viewer").addEventListener(type, () => (syncFollows = false), { passive: true });
  }

  // ---------- logs ----------

  function showLogs(result) {
    const container = $("logs-entries");
    container.textContent = "";
    const entries = HeliumLog.entries(result.log);
    const missing = HeliumLog.missingCharacters(result.log);
    $("font-notice").hidden = !missing.length;
    $("font-notice").textContent = `No font for ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? ` and ${missing.length - 8} more` : ""}`;
    if (!result.ok) entries.unshift({ level: "error", title: result.error || "Compile failed", text: result.log });

    const add = (level, title, details) => {
      const el = document.createElement("div");
      el.className = `log-entry ${level}`;
      const header = document.createElement("header");
      header.textContent = title;
      el.appendChild(header);
      if (details) {
        const pre = document.createElement("pre");
        pre.textContent = details;
        el.appendChild(pre);
      }
      container.appendChild(el);
    };

    if (!entries.length) add("info", "No errors or warnings.");
    for (const e of entries) add(e.level, e.title ?? (e.level === "error" ? "Error" : "Warning"), e.text);

    $("raw-log").textContent = result.log || "(empty)";

    const errors = entries.filter((e) => e.level === "error").length;
    const warnings = entries.length - errors;
    const badge = $("logs-badge");
    badge.hidden = !(errors || warnings);
    badge.textContent = errors || warnings;
    badge.classList.toggle("warning", !errors);
  }

  function openLogs() {
    $("logs").hidden = false;
  }
  $("logs-btn").onclick = () => ($("logs").hidden = !$("logs").hidden);
  $("font-notice").onclick = () => {
    $("font-notice").hidden = true;
    if (narrow.matches) setLayout("pdf");
    openLogs();
  };
  $("logs-close").onclick = () => ($("logs").hidden = true);

  // ---------- toolbar actions ----------

  $("recompile").onclick = () => compile();

  const menu = $("recompile-menu");
  function syncAutoMenu() {
    for (const b of menu.querySelectorAll("[data-auto]")) {
      b.classList.toggle("selected", (b.dataset.auto === "on") === state.autoCompile);
    }
  }
  $("recompile-menu-btn").onclick = (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
  };
  menu.onclick = (e) => {
    const b = e.target.closest("[data-auto]");
    if (!b) return;
    state.autoCompile = b.dataset.auto === "on";
    syncAutoMenu();
    persist();
    menu.hidden = true;
  };
  document.addEventListener("click", () => (menu.hidden = true));
  syncAutoMenu();

  $("download").onclick = async () => {
    if (GPU && !lastPdf && gpu) {
      // written from the layout that is on screen: no second module, no second layout
      setStatus("Making the PDF…");
      try {
        lastPdf = gpu.viewer.pdf();
        setStatus("");
      } catch (err) {
        setStatus(String(err?.message ?? err));
      }
    }
    if (!lastPdf) return;
    download(`${fileStem()}.pdf`, lastPdf, "application/pdf");
  };

  $("export-select").onchange = (event) => {
    if (event.target.value) exportFile(event.target.value);
    event.target.value = "";
  };
  function applyWorkspace(changes) {
    if (changes.name !== undefined) {
      $("project-name").value = state.name = changes.name;
      document.title = `${state.name} - Helium Studio`;
    }
    if (templates.some((t) => t.id === changes.templateId)) templateSelect.value = state.templateId = changes.templateId;
    if (changes.styleValues) state.styleValues = { ...changes.styleValues };
    if (changes.template !== undefined) cssDoc.setValue(changes.template);
    if (changes.source !== undefined) markdownDoc.setValue(changes.source);
    panelKey = null;
    buildStylePanel();
    contentChanged();
  }

  function showWorkspaceFiles() {
    const list = $("workspace-file-list");
    list.replaceChildren();
    $("workspace-file-status").textContent = workspaceAssets.size ? "" : "No workspace files.";
    for (const [path, file] of workspaceAssets) {
      const item = document.createElement("li");
      const name = document.createElement("code");
      name.textContent = path;
      const actions = document.createElement("div");
      actions.className = "reset-row";
      const action = (label, handler) => {
        const button = document.createElement("button");
        button.className = "reset-btn";
        button.type = "button";
        button.textContent = label;
        button.setAttribute("aria-label", `${label} ${path}`);
        button.onclick = handler;
        actions.append(button);
      };
      action("Insert", () => {
        const label = path.split("/").pop().replace(/[\\\[\]]/g, "\\$&");
        setSourceView("markdown");
        editor.replaceSelection(`${HeliumAssets.imageType(path) ? "!" : ""}[${label}](${HeliumAssets.href(path)})`);
        editor.focus();
      });
      action("Download", () => download(path.split("/").pop(), HeliumAssets.decode(file.contents), "application/octet-stream"));
      action("Remove", () => {
        if (!confirm(`Remove ${path} from the workspace?`)) return;
        workspaceAssets.delete(path);
        state.assetEntries = state.assetEntries.filter((entry) => entry.path !== path);
        showWorkspaceFiles();
        contentChanged();
      });
      item.append(name, actions);
      list.append(item);
    }
  }

  async function setWorkspaceFiles(files, replace, check = () => {}) {
    const previous = state.assetEntries;
    const next = new Map(replace ? [] : workspaceAssets);
    for (const file of files) next.set(file.path, file);
    await assetStorage.put(files);
    check();
    if (state.assetEntries !== previous) throw new Error("The workspace changed. Try adding or opening the files again.");
    workspaceAssets = next;
    state.assetEntries = [...next.values()].map(({ path, id }) => ({ path, id }));
    showWorkspaceFiles();
    contentChanged();
  }

  const prepareFiles = (files) => Promise.all(files.map(({ path, contents }) =>
    HeliumAssets.asset(path, HeliumAssets.decode(contents))));

  assetReady = assetStorage.get(state.assetEntries ?? []).then((files) => {
    workspaceAssets = new Map(files.map((file) => [file.path, file]));
    showWorkspaceFiles();
    refreshHtmlView();
  }).catch((error) => { $("workspace-file-status").textContent = `Workspace files could not be loaded. ${error.message}`; });

  $("add-workspace-files").onclick = () => $("workspace-file-input").click();
  function lockFileImports(locked) {
    $("add-workspace-files").disabled = locked;
    $("download-web-images").disabled = locked;
  }

  $("workspace-file-input").onchange = async (event) => {
    const files = [...event.target.files];
    event.target.value = "";
    if (!files.length) return;
    lockFileImports(true);
    try {
      await assetReady;
      const previous = state.assetEntries;
      const incoming = await Promise.all(files.map(async (file) =>
        HeliumAssets.asset(`assets/${file.name}`, new Uint8Array(await file.arrayBuffer()))));
      if (state.assetEntries !== previous) throw new Error("The workspace changed. Try adding the files again.");
      const existing = new Set((previous ?? []).map(({ path }) => path));
      const replaced = incoming.filter(({ path }) => existing.has(path)).map(({ path }) => path);
      if (replaced.length && !confirm(`Replace these workspace files?\n${replaced.join("\n")}`)) return;
      // Check the previous references so a failed cache read cannot discard unopened files.
      if (existing.size !== workspaceAssets.size) throw new Error("Reload your project from GitHub before changing its files.");
      await setWorkspaceFiles(incoming, false);
    } catch (error) {
      $("workspace-file-status").textContent = `Could not add workspace files. ${error.message}`;
    } finally {
      lockFileImports(false);
    }
  };

  $("download-web-images").onclick = async () => {
    lockFileImports(true);
    const status = $("workspace-file-status");
    try {
      await assetReady;
      const source = markdownDoc.getValue();
      const entries = state.assetEntries;
      const project = state.githubProject;
      if ((entries?.length ?? 0) !== workspaceAssets.size) {
        throw new Error("Reload your project from GitHub before changing its files.");
      }
      const references = HeliumMarkdown.webImages(source);
      if (!references.length) {
        status.textContent = "No web images found in the Markdown.";
        return;
      }
      status.textContent = "Downloading web images…";
      const { files, paths, failures } = await HeliumAssets.downloadWebImages(
        references.map(({ href }) => href), [...workspaceAssets.keys()],
      );
      const check = () => {
        if (markdownDoc.getValue() !== source || state.assetEntries !== entries || state.githubProject !== project) {
          throw new Error("The workspace changed during the download. Try again.");
        }
      };
      check();
      if (files.length) {
        await setWorkspaceFiles(files, false, check);
        markdownDoc.setValue(HeliumMarkdown.rewriteImages(source, references, paths));
      }
      const reasons = [...new Set(failures.map(({ message }) => message))].join(" ");
      status.textContent = [
        `Saved ${files.length} of ${files.length + failures.length} web images to assets/.`,
        failures.length ? `Original links were kept for ${failures.length} failed downloads. ${reasons}` : "",
      ].filter(Boolean).join(" ");
    } catch (error) {
      status.textContent = `Could not localize web images. ${error.message}`;
    } finally {
      lockFileImports(false);
    }
  };
  $("import-btn").onclick = () => $("import-input").click();
  $("import-input").onchange = async (event) => {
    const list = [...event.target.files];
    event.target.value = "";
    if (!list.length) return;
    try {
      const changes = HeliumWorkspace.parse(await Promise.all(list.map(async (f) => ({ name: f.name, text: await f.text() }))));
      if (!confirm(`Replace parts of the current document with ${list.map((f) => f.name).join(", ")}?`)) return;
      if (changes.assets) {
        await assetReady;
        await setWorkspaceFiles(await prepareFiles(changes.assets), true);
      }
      applyWorkspace(changes);
    } catch (err) {
      alert(`Import failed: ${err.message}`);
    }
  };

  $("project-name").value = state.name;
  $("project-name").oninput = (e) => {
    state.name = e.target.value;
    document.title = `${state.name} - Helium Studio`;
    refreshHtmlView();
    persist();
  };
  document.title = `${state.name} - Helium Studio`;

  $("reset-doc").onclick = () => {
    const example = exampleOf(state.templateId);
    const isExample = templates.some((t) => exampleOf(t.id) === markdownDoc.getValue());
    if (!isExample && !confirm("Replace the current document with the example?")) return;
    markdownDoc.setValue(example);
    compile();
  };

  // ---------- zoom ----------

  const zoomSelect = $("zoom-select");
  // the pdf.js viewer draws whole pages, so it stays at 200% at most; the GPU viewer draws what is in view
  const zoomSteps = GPU ? [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32] : [0.5, 0.75, 1, 1.25, 1.5, 2];
  if (!GPU) for (const option of [...zoomSelect.options]) if (Number(option.value) > 2) option.remove();

  function syncZoomSelect() {
    const known = [...zoomSelect.options].some((o) => o.value === state.zoom && o.id !== "zoom-custom");
    const custom = $("zoom-custom");
    if (known) {
      zoomSelect.value = state.zoom;
    } else {
      const percent = Number(state.zoom) * 100;
      custom.value = state.zoom;
      custom.textContent = `${percent >= 10 ? Math.round(percent) : percent.toFixed(1)}%`;
      custom.hidden = false;
      zoomSelect.value = state.zoom;
    }
  }
  syncZoomSelect();

  // The scale of the page nearest the middle of the viewer, as a factor of 100%.
  function effectiveZoom() {
    if (GPU && gpuSlots.length) {
      const view = $("pdf-viewer").getBoundingClientRect();
      const anchor = gpuAnchor(view.left + view.width / 2, view.top + view.height / 2);
      return gpuSlots[anchor.index].scale;
    }
    const canvas = document.querySelector(".pdf-page");
    if (!isNaN(Number(state.zoom))) return Number(state.zoom);
    return canvas ? canvas.clientWidth / (595 * (96 / 72)) : 1;
  }

  // Sets a numeric zoom, keeping the point (clientX, clientY) of the screen over the same point of the
  // document, and has the tiles painted sharp once the zooming pauses. Only the GPU viewer.
  function applyZoom(zoom, clientX, clientY) {
    const container = $("pdf-viewer");
    const view = container.getBoundingClientRect();
    clientX ??= view.left + view.width / 2;
    clientY ??= view.top + view.height / 2;
    // Within one gesture the anchor is kept, not taken again from the page as it is now: scroll offsets
    // snap to whole pixels, and that error would otherwise grow with every step.
    const same = gpuGesture && gpuGesture.clientX === clientX && gpuGesture.clientY === clientY && gpuGesture.doc === gpuDoc;
    const anchor = (gpuZooming && same ? gpuGesture : null) ?? gpuAnchor(clientX, clientY);
    gpuGesture = anchor && { ...anchor, doc: gpuDoc };
    state.zoom = String(clampZoom(zoom));
    syncZoomSelect();
    persist();
    layoutGpuPages();
    restoreGpuAnchor(anchor);
    gpuZooming = true;
    clearTimeout(gpuZoomTimer);
    gpuZoomTimer = setTimeout(() => {
      gpuZooming = false;
      gpuGesture = null;
      paintGpuVisible();
    }, 140);
  }

  let zoomAnimation = 0;
  // Zooms to `target` over a short time, around a point of the screen (the middle of the viewer if none).
  function animateZoom(target, clientX, clientY) {
    cancelAnimationFrame(zoomAnimation);
    const from = effectiveZoom();
    const to = clampZoom(target);
    const started = performance.now();
    const DURATION = 160;
    const step = (now) => {
      const t = Math.min(1, (now - started) / DURATION);
      const eased = 1 - (1 - t) ** 3;
      applyZoom(from * (to / from) ** eased, clientX, clientY);
      if (t < 1) zoomAnimation = requestAnimationFrame(step);
    };
    zoomAnimation = requestAnimationFrame(step);
  }

  function setZoom(zoom) {
    if (GPU && zoom !== "fit-width" && zoom !== "fit-page" && gpuSlots.length) {
      animateZoom(Number(zoom));
      return;
    }
    cancelAnimationFrame(zoomAnimation);
    state.zoom = String(zoom);
    syncZoomSelect();
    persist();
    drawPages();
  }
  zoomSelect.onchange = () => setZoom(zoomSelect.value);
  $("zoom-in").onclick = () => setZoom(zoomSteps.find((z) => z > effectiveZoom() * 1.01) ?? zoomSteps.at(-1));
  $("zoom-out").onclick = () => setZoom([...zoomSteps].reverse().find((z) => z < effectiveZoom() / 1.01) ?? zoomSteps[0]);

  if (GPU) {
    // Ctrl + wheel is what a trackpad pinch sends (and a mouse wheel with Ctrl held)
    $("pdf-viewer").addEventListener(
      "wheel",
      (event) => {
        if (!(event.ctrlKey || event.metaKey) || !gpuSlots.length) return;
        event.preventDefault();
        cancelAnimationFrame(zoomAnimation);
        const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 100 : event.deltaY;
        applyZoom(effectiveZoom() * Math.exp(-Math.max(-40, Math.min(40, delta)) * 0.01), event.clientX, event.clientY);
      },
      { passive: false }
    );
    // A pinch with two fingers. The browser pans natively (the compositor does that, at the full rate of
    // the display, whatever the page's own code can keep up with: Safari limits that to 60 a second), and
    // the page only scales. While it lasts nothing is laid out: the box that holds the pages is scaled
    // around the point that was between the fingers at the start (which the native pan carries along with
    // the fingers), by the compositor. When the fingers lift, the pages are laid out at the new zoom once,
    // that point of the document is put where the fingers ended, and the tiles are painted sharp.
    const viewerElement = $("pdf-viewer");
    viewerElement.style.touchAction = "pan-x pan-y"; // the browser's own pinch zooms the page: not that
    const middle = (touches) => ({
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
      spread: Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY) || 1,
    });
    let pinch = null;
    viewerElement.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length !== 2 || pinch || !gpuSlots.length || !gpuContent) return;
        cancelAnimationFrame(zoomAnimation);
        clearTimeout(gpuZoomTimer);
        const now = middle(event.touches);
        const box = gpuContent.getBoundingClientRect();
        pinch = {
          startX: now.x,
          startY: now.y,
          x: now.x,
          y: now.y,
          spread: now.spread,
          factor: 1,
          zoom: effectiveZoom(),
          anchor: gpuAnchor(now.x, now.y),
          panned: false, // the browser scrolled while the fingers were down
        };
        gpuZooming = true;
        gpuContent.style.transformOrigin = `${now.x - box.left}px ${now.y - box.top}px`;
        gpuContent.style.willChange = "transform";
      },
      { passive: true }
    );
    viewerElement.addEventListener(
      "touchmove",
      (event) => {
        if (!pinch || event.touches.length < 2) return;
        const now = middle(event.touches);
        pinch.x = now.x;
        pinch.y = now.y;
        pinch.factor = Math.min(ZOOM_MAX / pinch.zoom, Math.max(ZOOM_MIN / pinch.zoom, now.spread / pinch.spread));
        // If the browser does not pan with two fingers (no scroll came although the fingers' middle moved),
        // the page moves the pages with them.
        const moved = Math.hypot(now.x - pinch.startX, now.y - pinch.startY);
        const [dx, dy] = !pinch.panned && moved > 16 ? [now.x - pinch.startX, now.y - pinch.startY] : [0, 0];
        // written straight from the event, not from an animation frame: the browser takes the latest
        // value for each frame that it draws
        gpuContent.style.transform = `translate(${dx}px, ${dy}px) scale(${pinch.factor})`;
      },
      { passive: true }
    );
    const endPinch = (event) => {
      if (!pinch || event.touches.length >= 2) return;
      const done = pinch;
      pinch = null;
      gpuContent.style.transform = "";
      gpuContent.style.transformOrigin = "";
      gpuContent.style.willChange = "";
      state.zoom = String(clampZoom(done.zoom * done.factor));
      syncZoomSelect();
      persist();
      layoutGpuPages();
      if (done.anchor) restoreGpuAnchor({ ...done.anchor, clientX: done.x, clientY: done.y });
      gpuZooming = false;
      gpuGesture = null;
      requestAnimationFrame(() => paintGpuVisible());
    };
    viewerElement.addEventListener("touchend", endPinch);
    viewerElement.addEventListener("touchcancel", endPinch);
    viewerElement.addEventListener("scroll", () => {
      if (pinch) pinch.panned = true;
    });
  }

  // Safari can still zoom the page by a pinch that no CSS or `<meta>` stops (it reports it as gesture
  // events, and as a `scale` on touch moves): they are stopped here, in every mode.
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(type, (event) => event.preventDefault());
  }
  document.addEventListener(
    "touchmove",
    (event) => {
      if (event.scale && event.scale !== 1 && event.cancelable) event.preventDefault();
    },
    { passive: false }
  );

  if (new URLSearchParams(location.search).has("latency")) latency = HeliumLatency.start($("editor-host"));

  // ---------- layout ----------

  const workspace = $("workspace");
  // A narrow screen has no room for both panes: the layout "split" shows the editor there.
  const shownLayout = (layout) => (narrow.matches && layout === "split" ? "editor" : layout);

  function setLayout(layout) {
    const before = workspace.dataset.layout;
    const shown = shownLayout(layout);
    // When one pane takes the place of the other, the new one opens at the place the old one was at
    // (the editor and the preview are not on the screen together to scroll along with each other).
    let handoff = null;
    if (GPU && state.scrollSync && narrow.matches && sourceView === "markdown" && before !== shown) {
      if (before === "editor" && shown === "pdf") handoff = { to: "pdf", line: editorTopLine(editor.getScrollInfo()) };
      if (before === "pdf" && shown === "editor") handoff = { to: "editor", line: lineAtPreviewY($("pdf-viewer").scrollTop) };
    }
    state.layout = layout;
    workspace.dataset.layout = shown;
    for (const b of document.querySelectorAll("[data-layout]")) {
      if (b.tagName === "BUTTON") b.classList.toggle("active", b.dataset.layout === shown);
    }
    persist();
    editor.refresh();
    drawPages();
    if (handoff?.line != null) {
      if (handoff.to === "pdf") {
        syncPreview(handoff.line);
      } else {
        const whole = Math.min(Math.floor(handoff.line), editor.lastLine());
        const top = editor.heightAtLine(whole, "local");
        const height = editor.heightAtLine(whole + 1, "local") - top;
        editor.scrollTo(null, top + (handoff.line - whole) * height);
      }
    }
  }
  for (const b of document.querySelectorAll(".layout-switch button")) b.onclick = () => setLayout(b.dataset.layout);
  setLayout(state.layout);

  narrow.addEventListener("change", () => {
    workspace.classList.remove("drawer-open");
    editor.setOption("lineNumbers", !narrow.matches);
    setLayout(state.layout);
  });

  $("toggle-sidebar").onclick = () => {
    if (narrow.matches) {
      workspace.classList.toggle("drawer-open");
      return;
    }
    state.showSidebar = !state.showSidebar;
    workspace.classList.toggle("hide-sidebar", !state.showSidebar);
    persist();
    editor.refresh();
    drawPages();
  };
  $("drawer-backdrop").onclick = () => workspace.classList.remove("drawer-open");
  workspace.classList.toggle("hide-sidebar", !state.showSidebar);

  const editorPane = $("editor-pane");
  if (state.editorWidth) editorPane.style.flexBasis = `${state.editorWidth}px`;
  const splitter = $("splitter");
  splitter.addEventListener("pointerdown", (e) => {
    splitter.setPointerCapture(e.pointerId);
    splitter.classList.add("dragging");
    const startX = e.clientX;
    const startWidth = editorPane.getBoundingClientRect().width;
    const move = (ev) => {
      const max = workspace.clientWidth - 240;
      const width = Math.min(max, Math.max(240, startWidth + ev.clientX - startX));
      editorPane.style.flexBasis = `${width}px`;
      state.editorWidth = width;
    };
    const up = () => {
      splitter.classList.remove("dragging");
      splitter.removeEventListener("pointermove", move);
      splitter.removeEventListener("pointerup", up);
      persist();
      editor.refresh();
      drawPages();
    };
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("pointerup", up);
  });

  let resizeTimer;
  new ResizeObserver(() => {
    if (!state.zoom.startsWith("fit")) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(drawPages, 150);
  }).observe($("pdf-viewer"));

  // ---------- start ----------

  buildStylePanel();
  setSideTab(state.sideTab);
  updateOutline();
  compile();
  if (GITHUB_CLIENT_ID) {
    import("./github-storage.js").then(({ mountGitHubStorage }) => {
      githubStorage = mountGitHubStorage({
        clientId: GITHUB_CLIENT_ID,
        snapshot: () => ({ ...HeliumWorkspace.files(state), assetEntries: state.assetEntries }),
        readAssets: (entries) => assetStorage.get(entries),
        onSave: saveEditor,
        getProject: () => state.githubProject,
        setProject(project) {
          state.githubProject = project;
          if (sourceView === "markdown") $("source-hint").textContent = project ? "Ctrl/⌘ + S to save" : "Ctrl/⌘ + S to recompile";
          save();
        },
        async replaceDocument(files, name, assets) {
          await assetReady;
          const next = {
            name, source: "", template: window.HELIUM_DEFAULT_TEMPLATE,
            templateId: "default", styleValues: {}, ...HeliumWorkspace.parse(files),
          };
          const nextAssets = next.assets && !assets.length ? next.assets : assets;
          const untouched = !state.githubProject && state.name === "Untitled Document" &&
            state.source === window.HELIUM_EXAMPLE && state.template === window.HELIUM_DEFAULT_TEMPLATE &&
            !Object.keys(state.styleValues).length && !state.assetEntries?.length;
          if ((state.assetEntries?.length ?? 0) === workspaceAssets.size &&
              HeliumWorkspace.serialize(next, nextAssets) === HeliumWorkspace.serialize(state, [...workspaceAssets.values()])) return true;
          if (!untouched && !confirm("Open the GitHub project and replace the current editor contents?")) return false;
          await setWorkspaceFiles(await prepareFiles(nextAssets), true);
          applyWorkspace(next);
          compile();
          return true;
        },
      });
      if (state.githubProject && sourceView === "markdown") $("source-hint").textContent = "Ctrl/⌘ + S to save";
    });
  }
})();
