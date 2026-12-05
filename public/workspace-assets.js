(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumAssets = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const imageTypes = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", svg: "image/svg+xml" };

  function validPath(path) {
    return typeof path === "string" && path.startsWith("assets/") && path.split("/").every((part) =>
      part && part !== "." && part !== ".." && part.toLowerCase() !== ".git" && !/[\\\x00-\x1f]/.test(part));
  }

  function imageType(path) {
    const extension = path.split(".").pop().toLowerCase();
    return Object.hasOwn(imageTypes, extension) ? imageTypes[extension] : undefined;
  }

  const href = (path) => path.split("/").map((part) =>
    encodeURIComponent(part).replace(/[()!'*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");

  function imageUrl(src, files) {
    let path;
    try {
      if (/[?#]/.test(src)) return;
      path = decodeURIComponent(src).replace(/^\.\//, "");
    } catch {
      return;
    }
    if (!validPath(path)) return;
    const mime = imageType(path);
    const file = files.get(path);
    if (mime && file) return `data:${mime};base64,${file.contents}`;
  }

  function decode(contents) {
    return Uint8Array.from(atob(contents), (char) => char.charCodeAt(0));
  }

  function encode(bytes) {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    return btoa(binary);
  }

  async function digest(algorithm, bytes) {
    const hash = new Uint8Array(await crypto.subtle.digest(algorithm, bytes));
    return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function asset(path, bytes) {
    if (!validPath(path)) throw new Error(`Invalid workspace file path: ${path}`);
    const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
    const blob = new Uint8Array(header.length + bytes.length);
    blob.set(header);
    blob.set(bytes, header.length);
    const [id, sha] = await Promise.all([digest("SHA-256", bytes), digest("SHA-1", blob)]);
    return { path, id, sha, contents: encode(bytes) };
  }

  function create(indexedDB) {
    let opening;
    function database() {
      if (opening) return opening;
      opening = new Promise((resolve, reject) => {
        const request = indexedDB.open("helium-studio-assets", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("files");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }).catch((error) => {
        opening = undefined;
        throw error;
      });
      return opening;
    }

    async function put(files) {
      if (!files.length) return [];
      const db = await database();
      await new Promise((resolve, reject) => {
        const transaction = db.transaction("files", "readwrite");
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
        const storage = transaction.objectStore("files");
        for (const { id, sha, contents } of files) storage.put({ sha, contents }, id);
      });
      return files.map(({ path, id }) => ({ path, id }));
    }

    async function get(entries) {
      if (!entries.length) return [];
      const db = await database();
      const storage = db.transaction("files").objectStore("files");
      return Promise.all(entries.map(({ path, id }) => new Promise((resolve, reject) => {
        const request = storage.get(id);
        request.onsuccess = () => request.result
          ? resolve({ path, id, ...request.result })
          : reject(new Error(`Workspace file is missing from this browser: ${path}`));
        request.onerror = () => reject(request.error);
      })));
    }

    return { put, get };
  }

  return { validPath, imageType, href, imageUrl, decode, asset, create };
});
