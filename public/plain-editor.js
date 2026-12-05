// A plain <textarea> as the editor, for touch screens.
//
// CodeMirror 5 keeps its own selection and only renders the lines in view, which on a phone breaks what
// the browser does itself: the selection handles, "Select all", the zoom the keyboard causes. A textarea
// does all of that natively. This is the small part of the CodeMirror interface that app.js uses
// (documents with `getValue`/`setValue`/`on("change")`, `swapDoc`, the scroll and line-height functions of
// the scroll sync and the outline), without highlighting.
(function (root) {
  "use strict";

  // text that can be swapped into the editor; it keeps the scroll position it was left at
  function Doc(text) {
    const listeners = [];
    const doc = {
      value: String(text ?? ""),
      scroll: 0,
      editor: null, // the editor that shows it, if one does
      getValue: () => doc.value,
      setValue(next) {
        doc.value = String(next);
        doc.editor?.shown(doc);
        doc.emit();
      },
      on(event, listener) {
        if (event === "change") listeners.push(listener);
      },
      emit() {
        for (const listener of listeners) listener(doc);
      },
    };
    return doc;
  }

  // options: { value, onSave }
  function create(host, options = {}) {
    const area = document.createElement("textarea");
    area.className = "plain-editor";
    area.setAttribute("aria-label", "Editor");
    area.setAttribute("wrap", "soft");
    for (const name of ["autocomplete", "autocorrect", "autocapitalize", "spellcheck"]) {
      area.setAttribute(name, name === "autocomplete" || name === "autocorrect" || name === "autocapitalize" ? "off" : "false");
    }
    // Takes the same room as the text and wraps it the same way, to say where each line is: the
    // textarea itself cannot tell. It is not shown.
    const mirror = document.createElement("div");
    mirror.className = "plain-editor-mirror";
    mirror.setAttribute("aria-hidden", "true");
    host.append(area, mirror);

    let doc = Doc(options.value);
    let tops = null; // the top of every line, and the end of the text
    let mirroredWidth = -1;

    const editor = {
      getDoc: () => doc,
      // called by a document when it is changed from outside
      shown(changed) {
        if (changed !== doc) return;
        area.value = doc.value;
        tops = null;
      },
      swapDoc(next) {
        const old = doc;
        old.scroll = area.scrollTop;
        old.editor = null;
        doc = next;
        doc.editor = editor;
        area.value = doc.value;
        tops = null;
        area.scrollTop = doc.scroll;
        return old;
      },
      setOption(name, value) {
        if (name === "readOnly") {
          area.readOnly = Boolean(value);
          area.classList.toggle("plain-editor-readonly", Boolean(value));
        }
      },
      refresh() {
        tops = null;
      },
      replaceSelection(text) {
        area.setRangeText(text, area.selectionStart, area.selectionEnd, "end");
        doc.value = area.value;
        tops = null;
        doc.emit();
      },
      focus: () => area.focus(),
      on(event, listener) {
        if (event === "scroll") area.addEventListener("scroll", listener, { passive: true });
      },
      getScrollInfo: () => ({
        left: area.scrollLeft,
        top: area.scrollTop,
        width: area.scrollWidth,
        height: area.scrollHeight,
        clientWidth: area.clientWidth,
        clientHeight: area.clientHeight,
      }),
      scrollTo(x, y) {
        if (x != null) area.scrollLeft = x;
        if (y != null) area.scrollTop = y;
      },
      lastLine: () => lineTops().length - 2,
      lineAtHeight(height) {
        const t = lineTops();
        let lo = 0;
        let hi = t.length - 2; // the last line
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (t[mid] <= height) lo = mid;
          else hi = mid - 1;
        }
        return lo;
      },
      heightAtLine(line) {
        const t = lineTops();
        return t[Math.min(t.length - 1, Math.max(0, line))];
      },
      setCursor({ line, ch = 0 }) {
        const lines = doc.value.split("\n");
        const at = Math.min(lines.length - 1, Math.max(0, line));
        let offset = 0;
        for (let i = 0; i < at; i++) offset += lines[i].length + 1;
        offset += Math.min(ch, lines[at].length);
        area.setSelectionRange(offset, offset);
      },
      scrollIntoView({ line }, margin = 0) {
        area.scrollTop = Math.max(0, editor.heightAtLine(line) - margin);
      },
    };
    doc.editor = editor;

    function lineTops() {
      const width = area.clientWidth;
      if (tops && width === mirroredWidth) return tops;
      mirroredWidth = width;
      mirror.style.width = `${width}px`;
      const lines = doc.value.split("\n");
      const fragment = document.createDocumentFragment();
      for (const line of lines) {
        const div = document.createElement("div");
        div.textContent = line || "​"; // an empty line keeps its height
        fragment.append(div);
      }
      mirror.replaceChildren(fragment);
      const rows = mirror.children;
      const result = [];
      for (let i = 0; i < rows.length; i++) result.push(rows[i].offsetTop);
      const last = rows[rows.length - 1];
      result.push(last.offsetTop + last.offsetHeight);
      // a hidden editor has no width, so nothing is known: not kept
      tops = width ? result : null;
      return result;
    }

    area.value = doc.value;
    area.addEventListener("input", () => {
      doc.value = area.value;
      tops = null;
      doc.emit();
    });
    area.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && (event.key === "s" || event.key === "Enter")) {
        event.preventDefault();
        options.onSave?.();
      } else if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !area.readOnly) {
        event.preventDefault();
        if (!document.execCommand("insertText", false, "  ")) {
          area.setRangeText("  ", area.selectionStart, area.selectionEnd, "end");
          area.dispatchEvent(new Event("input"));
        }
      }
    });
    return editor;
  }

  root.HeliumPlainEditor = { create, Doc };
})(typeof self !== "undefined" ? self : this);
