import { commitFiles, readFile, readHead } from "./github.js";

export const projectFiles = ["main.md", "style.css", "settings.json"];

function projectPath(dir, name) {
  return dir ? `${dir}/${name}` : name;
}

export function projectTarget({ owner, repo, branch, dir, legacyPath }) {
  dir = dir.trim().replace(/^\/+|\/+$/g, "");
  legacyPath = legacyPath.trim() || projectPath(dir, "workspace.json");
  for (const path of [dir, legacyPath].filter(Boolean)) {
    if (path.split("/").some((part) => !part || part === "." || part === ".." ||
        part.includes("\\") || part.toLowerCase() === ".git")) {
      throw new Error("Enter a folder or file path relative to the repository root.");
    }
  }
  return { owner, repo, branch, dir, legacyPath };
}

async function optionalFile(access, path) {
  try {
    return await readFile({ ...access, path });
  } catch (error) {
    if (error.reason !== "notfound") throw error;
    return null;
  }
}

async function filesAt(target, token, head) {
  const access = { ...target, token, branch: head };
  const reads = await Promise.all(projectFiles.map(async (name) => {
    const file = await optionalFile(access, projectPath(target.dir, name));
    return file && { name, ...file };
  }));
  const files = reads.filter(Boolean);
  if (files.length) return files;
  const legacy = await optionalFile(access, target.legacyPath);
  return legacy ? [{ name: "workspace.json", ...legacy }] : [];
}

export async function openProject(target, token) {
  const head = await readHead({ ...target, token });
  return { head, files: await filesAt(target, token, head) };
}

export async function saveProject({ target, head }, token, workspace) {
  const latest = await openProject(target, token);
  if (latest.head !== head) {
    const baseline = await filesAt(target, token, head);
    const sameFiles = baseline.length === latest.files.length &&
      baseline.every((file, i) => file.name === latest.files[i].name && file.sha === latest.files[i].sha);
    if (!sameFiles) {
      throw Object.assign(new Error("Project files changed on GitHub"), { reason: "conflict" });
    }
  }

  const additions = projectFiles.filter((name) =>
    workspace[name] !== latest.files.find((file) => file.name === name)?.text)
    .map((name) => ({ path: projectPath(target.dir, name), text: workspace[name] }));
  if (!additions.length) return { head: latest.head };
  const commit = await commitFiles({
    ...target, token, head: latest.head, files: additions, message: "Save Helium Studio workspace",
  });
  return { head: commit.sha, commit };
}
