// Renders HTML to PDF with umbruch, compiled to WebAssembly, off the main thread so the editor stays
// responsive while a document is laid out (and while the ~30 MB module is fetched and compiled).
//
//   in:  { id, html }
//   out: { type: "ready" }                                  the module is loaded
//        { id, pdf: Uint8Array, pages, log, ms }            rendered (pdf is transferred)
//        { id, error, log, ms, crashed? }                   not rendered; `crashed` means the engine
//                                                           panicked and this worker must be replaced
import init, { render } from "./umbruch/umbruch_wasm.js";

const ready = init();
ready.then(
  () => postMessage({ type: "ready" }),
  () => {} // reported with the first request
);

self.onmessage = async ({ data: { id, html } }) => {
  try {
    await ready;
  } catch (err) {
    postMessage({ id, error: `Could not load the renderer: ${err.message ?? err}`, log: "", ms: 0, crashed: true });
    return;
  }
  const started = performance.now();
  let result;
  try {
    result = render(html);
  } catch (err) {
    // a panic in the engine: its state is unknown, so the page starts a new worker
    postMessage({ id, error: `The renderer crashed: ${err.message ?? err}`, log: "", ms: performance.now() - started, crashed: true });
    return;
  }
  const ms = performance.now() - started;
  const { pdf, pages, log, error } = result;
  result.free();
  if (error || !pdf) {
    postMessage({ id, error: error || "No PDF was produced", log, ms });
  } else {
    postMessage({ id, pdf, pages, log, ms }, [pdf.buffer]);
  }
};
