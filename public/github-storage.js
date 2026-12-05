import { listBranches, listRepositories } from "./github.js";
import { authorize, clearToken, discardAuthorization, exchange, takeAuthorization, tokenRecord } from "./github-auth.js";
import { downloadAssets, openProject, projectFiles, projectTarget, saveProject } from "./github-project.js";

const callbackPrefix = "#github-callback?";
const repositoryName = ({ owner, repo }) => `${owner}/${repo}`;
const projectName = (target) => `${repositoryName(target)} · ${target.branch}${target.dir ? ` · ${target.dir}` : ""}`;
const projectUrl = (target, head) => `https://github.com/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/commit/${encodeURIComponent(head)}`;

export function mountGitHubStorage({ clientId, snapshot, readAssets, onSave, getProject, setProject, replaceDocument }) {
  const bar = document.createElement("div");
  bar.className = "github-project-bar";
  bar.innerHTML = `
    <button class="reset-btn" type="button" data-picker>Open from GitHub</button>
    <button class="reset-btn" type="button" data-save disabled>Save</button>
    <div class="github-status" role="status"><span data-status></span> <a data-commit hidden></a></div>
    <button class="reset-btn" type="button" data-conflict hidden>Compare changes</button>`;
  document.querySelector(".toolbar").after(bar);

  const dialog = document.createElement("dialog");
  dialog.className = "github-project-dialog";
  dialog.setAttribute("aria-labelledby", "github-project-title");
  dialog.innerHTML = `
    <h2 id="github-project-title">GitHub project</h2>
    <button class="reset-btn" type="button" data-connect>Connect GitHub</button>
    <p data-dialog-status role="status"></p>
    <div data-project-fields hidden>
      <label>Repository<select name="repository"></select></label>
      <label>Branch<select name="branch"></select></label>
      <label>Project folder <span>(optional)</span><input name="folder" type="text" placeholder="Repository root" spellcheck="false"></label>
      <details>
        <summary>Open an older JSON backup</summary>
        <label>Backup file path<input name="legacy" type="text" spellcheck="false" placeholder="workspace.json"></label>
      </details>
      <div class="github-actions">
        <button class="reset-btn" type="button" data-open>Open project</button>
        <button class="reset-btn" type="button" data-use>Use current document</button>
      </div>
    </div>
    <div data-review hidden>
      <label>File<select name="compare-file"></select></label>
      <div class="github-comparison">
        <label>On GitHub<textarea name="remote" readonly></textarea></label>
        <label>In this editor<textarea name="local" readonly></textarea></label>
      </div>
      <div class="github-actions">
        <button class="reset-btn" type="button" data-load-latest>Open GitHub version</button>
        <button class="reset-btn" type="button" data-keep>Keep local version</button>
      </div>
    </div>
    <div class="github-actions">
      <button class="reset-btn" type="button" data-close>Close</button>
      <button class="reset-btn" type="button" data-local-only hidden>Work locally</button>
    </div>`;
  document.body.append(dialog);

  const control = (attribute) => dialog.querySelector(`[data-${attribute}]`);
  const field = (name) => dialog.querySelector(`[name="${name}"]`);
  const picker = bar.querySelector("[data-picker]");
  const saveButton = bar.querySelector("[data-save]");
  const conflictButton = bar.querySelector("[data-conflict]");
  const commitLink = bar.querySelector("[data-commit]");
  const repositories = new Map();
  let busy = false;
  let saving = false;
  let queued = null;
  let redirecting = false;

  function say(message, link) {
    bar.querySelector("[data-status]").textContent = message;
    control("dialog-status").textContent = message;
    commitLink.hidden = !link;
    if (link) {
      commitLink.href = link.url;
      commitLink.textContent = link.sha.slice(0, 7);
      commitLink.title = link.sha;
      commitLink.target = "_blank";
      commitLink.rel = "noopener noreferrer";
    }
  }

  function showProject(project, message = "GitHub project") {
    if (project) say(`${message} ${projectName(project.target)} ·`, { sha: project.head, url: projectUrl(project.target, project.head) });
    else say("Local document");
  }

  function token() {
    const record = tokenRecord(sessionStorage);
    return record?.expiresAt > Date.now() ? record.value : undefined;
  }

  function updateControls() {
    picker.disabled = busy;
    conflictButton.disabled = busy;
    saveButton.disabled = busy || !getProject();
    for (const element of dialog.querySelectorAll("input, button, select")) element.disabled = busy;
    if (!busy) {
      const available = field("repository").value && field("branch").value;
      control("open").disabled = control("use").disabled = !available;
    }
  }

  async function connect(pending, files) {
    const message = pending ? "Saving to GitHub…" : "Connecting to GitHub…";
    say(message);
    const url = await authorize({ clientId, origin: location.origin, storage: sessionStorage,
      search: location.search, pending, text: files });
    await new Promise((resolve) => setTimeout(resolve, 120));
    location.assign(url);
    redirecting = true;
  }

  async function run(action, pending, files) {
    if (busy) return;
    busy = true;
    updateControls();
    try {
      const access = token();
      if (!access) await connect(pending, files);
      else {
        await action(access);
        return true;
      }
    } catch (error) {
      if (error.reason === "auth") {
        clearToken(sessionStorage);
        try {
          await connect(pending, files);
        } catch (connectError) {
          say(`GitHub authorization failed. ${connectError.message}`);
        }
      } else if (error.reason === "conflict") {
        conflictButton.hidden = false;
        say(`${error.message}. Your local draft is still in the editor.`);
      } else {
        say(`GitHub error. ${error.message}`);
      }
    } finally {
      if (!redirecting) {
        busy = false;
        updateControls();
      }
    }
  }

  function showDialog(review = false) {
    control("review").hidden = !review;
    control("project-fields").hidden = review || !token();
    control("connect").hidden = review || Boolean(token());
    control("local-only").hidden = review || !getProject();
    if (!dialog.open) dialog.showModal();
  }

  async function showBranches(access, preferred) {
    const project = repositories.get(field("repository").value);
    const select = field("branch");
    select.replaceChildren();
    if (!project) return;
    const branches = await listBranches({ token: access, ...project });
    const preferredBranch = branches.includes(preferred) ? preferred : project.defaultBranch;
    select.replaceChildren(...branches.map((branch) => new Option(branch, branch, false, branch === preferredBranch)));
    control("dialog-status").textContent = branches.length ? "" : "This repository needs an initial commit on GitHub.";
  }

  async function showRepositories(access) {
    say("Loading GitHub repositories…");
    repositories.clear();
    for (const repo of await listRepositories(access)) repositories.set(repositoryName(repo), repo);
    const select = field("repository");
    select.replaceChildren(new Option("Choose a repository", ""),
      ...[...repositories.keys()].map((name) => new Option(name, name)));
    const current = getProject()?.target;
    const legacy = JSON.parse(sessionStorage.getItem("helium-studio:github-destination"));
    const selected = current ?? legacy;
    if (selected && repositories.has(repositoryName(selected))) {
      select.value = repositoryName(selected);
      field("folder").value = current?.dir ?? legacy?.path?.split("/").slice(0, -1).join("/") ?? "";
      field("legacy").value = current?.legacyPath ?? legacy?.path ?? "";
    }
    showDialog();
    showProject(getProject());
    await showBranches(access, selected?.branch);
    if (!repositories.size) control("dialog-status").textContent = "Install the GitHub App on a repository you can access, then reopen this picker.";
  }

  function target() {
    const repo = repositories.get(field("repository").value);
    const branch = field("branch").value;
    if (!repo || !branch) throw new Error("Choose a repository and branch.");
    return projectTarget({ ...repo, branch, dir: field("folder").value, legacyPath: field("legacy").value });
  }

  function bind(project, message) {
    setProject(project);
    conflictButton.hidden = true;
    showProject(project, message);
    dialog.close();
  }

  async function open(access, useCurrent) {
    const selected = target();
    say("Opening GitHub project…");
    const data = await openProject(selected, access);
    if (useCurrent && (data.files.length || data.assets.length)) {
      throw new Error("This location already contains project files. Choose Open project or select an empty folder.");
    }
    if (!useCurrent && !data.files.length && !data.assets.length) {
      throw new Error("No project files found. Choose Use current document to start a project here.");
    }
    if (!useCurrent && !await loadFromGitHub(selected, access, data)) {
      showProject(getProject());
      return;
    }
    bind({ target: selected, head: data.head, assets: data.assets }, useCurrent ? "Linked" : "Opened");
  }

  async function loadFromGitHub(target, access, data) {
    return replaceDocument(data.files, target.repo, await downloadAssets(target, access, data.assets));
  }

  async function write(access, project, files) {
    say("Saving to GitHub…");
    const result = await saveProject(project, access, files, await readAssets(files.assetEntries ?? []));
    setProject({ target: project.target, head: result.head, assets: result.assets });
    conflictButton.hidden = true;
    if (result.commit) say(`Saved ${projectName(project.target)} · commit`, result.commit);
    else showProject(getProject(), "Up to date");
  }

  function save(files) {
    if (!getProject()) return;
    if (!files) {
      const current = snapshot();
      files = Object.fromEntries(projectFiles.map((name) => [name, current[name]]));
      files.assetEntries = current.assetEntries ?? [];
    }
    if (saving) {
      queued = files;
      return;
    }
    if (busy) return;
    const project = getProject();
    saving = true;
    run((access) => write(access, project, files), { kind: "save-project", project }, files).then((saved) => {
      saving = false;
      const latest = queued;
      queued = null;
      if (saved && latest) save(latest);
    });
  }

  async function compare(access) {
    const project = getProject();
    const { target: selected } = project;
    const data = await openProject(selected, access);
    const filenames = field("compare-file");
    const names = new Set([...projectFiles, ...data.files.map(({ name }) => name)]);
    filenames.replaceChildren(...[...names].map((name) => new Option(name, name)), new Option("Workspace files", "assets/"));
    const localAssets = await readAssets(snapshot().assetEntries ?? []);
    filenames.onchange = () => {
      const name = filenames.value;
      if (name === "assets/") {
        const describe = (assets) => assets.map(({ path, sha }) => `${path}  ${sha.slice(0, 7)}`).join("\n") || "No workspace files.";
        field("remote").value = describe(data.assets);
        field("local").value = describe(localAssets);
        return;
      }
      field("remote").value = data.files.find((file) => file.name === name)?.text ?? "File missing on GitHub.";
      field("local").value = snapshot()[name] ?? "File missing in editor.";
    };
    filenames.onchange();
    control("load-latest").onclick = () => run(async (freshAccess) => {
      if (!data.files.length && !data.assets.length) {
        control("dialog-status").textContent = "GitHub no longer has project files at this location.";
        return;
      }
      if (await loadFromGitHub(selected, freshAccess, data)) {
        bind({ target: selected, head: data.head, assets: data.assets }, "Opened");
      }
    });
    control("keep").onclick = () => {
      if (confirm("Keep the local draft? The next Save can replace the GitHub version you reviewed.")) {
        const known = new Set([...(project.assets ?? []), ...localAssets].map(({ path }) => path));
        bind({ target: selected, head: data.head, assets: data.assets.filter(({ path }) => known.has(path)) }, "Ready to save");
      }
    };
    showDialog(true);
    control("dialog-status").textContent = "Compare the latest GitHub files with the local draft.";
  }

  picker.onclick = () => {
    showDialog();
    if (token()) run(showRepositories);
  };
  control("close").onclick = () => dialog.close();
  control("local-only").onclick = () => {
    bind(null);
    updateControls();
  };
  control("connect").onclick = () => run(showRepositories);
  field("repository").onchange = () => {
    field("folder").value = field("legacy").value = "";
    run(showBranches);
  };
  control("open").onclick = () => run((access) => open(access, false));
  control("use").onclick = () => run((access) => open(access, true));
  saveButton.onclick = onSave;
  conflictButton.onclick = () => run(compare);

  function cancelled() {
    const transaction = discardAuthorization(sessionStorage);
    if (transaction) say("GitHub authorization cancelled. Your draft is still local.");
  }
  window.addEventListener("pageshow", ({ persisted }) => {
    if (!persisted || !redirecting) return;
    redirecting = busy = false;
    updateControls();
    cancelled();
  });

  async function finishAuthorization(params) {
    busy = true;
    updateControls();
    try {
      const result = takeAuthorization(sessionStorage, params);
      const access = await exchange(sessionStorage, result);
      if (result.pending?.kind === "save-project") {
        const project = getProject();
        if (JSON.stringify(project) !== JSON.stringify(result.pending.project)) {
          throw new Error("The local project changed during authorization. Save it again from the editor.");
        }
        await write(access, project, result.text);
      } else {
        await showRepositories(access);
        if (result.pending) say("The earlier save was interrupted by an update. Open the project and save it again.");
      }
    } catch (error) {
      if (error.reason === "conflict") {
        conflictButton.hidden = false;
        say(`${error.message}. Your local draft is still in the editor.`);
      } else say(`GitHub error. ${error.message}`);
    } finally {
      busy = false;
      updateControls();
    }
  }

  showProject(getProject());
  updateControls();
  if (location.hash.startsWith(callbackPrefix)) {
    const params = new URLSearchParams(location.hash.slice(callbackPrefix.length));
    history.replaceState(history.state, "", location.pathname + location.search);
    say("Connecting to GitHub…");
    finishAuthorization(params);
  } else cancelled();
  return { save };
}
