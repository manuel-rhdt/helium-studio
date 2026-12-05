import { readFile, writeFile } from "./github.js";
import { authorize, clearToken, discardAuthorization, exchange, takeAuthorization, tokenRecord } from "./github-auth.js";

const DESTINATION_KEY = "helium-studio:github-destination";
const BASELINE_KEY = "helium-studio:github-baseline";
const CALLBACK_PREFIX = "#github-callback?";
const fields = ["owner", "repo", "path", "branch"];

function destinationKey({ owner, repo, path, branch }) {
  return JSON.stringify([owner.toLowerCase(), repo.toLowerCase(), path, branch]);
}

export function mountGitHubStorage({ clientId, snapshot, selectTab, reveal }) {
  const tab = document.createElement("button");
  tab.dataset.sideTab = "storage";
  tab.role = "tab";
  tab.textContent = "Storage";
  tab.onclick = () => selectTab("storage");
  document.querySelector(".side-tabs").append(tab);

  const panel = document.createElement("div");
  panel.id = "storage-panel";
  panel.className = "side-body";
  panel.hidden = true;
  panel.innerHTML = `
    <p class="side-note">Commit the workspace JSON to GitHub.</p>
    <form>
      <label class="control"><span>Owner</span><input type="text" name="owner" required spellcheck="false"></label>
      <label class="control"><span>Repository</span><input type="text" name="repo" required spellcheck="false"></label>
      <label class="control"><span>Path</span><input type="text" name="path" value="workspace.json" required spellcheck="false"></label>
      <label class="control"><span>Branch</span><input type="text" name="branch" value="main" required spellcheck="false"></label>
      <div class="reset-row">
        <button class="reset-btn" type="button" data-connect>Connect GitHub</button>
        <button class="reset-btn" type="submit">Commit</button>
      </div>
    </form>
    <p class="side-note" role="status">not connected</p>
    <div class="reset-row" data-compare-row hidden>
      <button class="reset-btn" type="button" data-compare>Compare with GitHub</button>
    </div>
    <div class="github-comparison" hidden>
      <label>GitHub version<textarea data-remote readonly></textarea></label>
      <label>Local workspace<textarea data-local readonly></textarea></label>
      <button class="reset-btn" type="button" data-accept>Confirm version for next commit</button>
    </div>`;
  document.getElementById("outline-panel").after(panel);

  const form = panel.querySelector("form");
  const status = panel.querySelector("[role=status]");
  const compareRow = panel.querySelector("[data-compare-row]");
  const comparison = panel.querySelector(".github-comparison");
  let busy = false;
  let redirecting = false;

  const say = (message) => { status.textContent = message; };
  const currentTarget = () => Object.fromEntries(fields.map((name) => [name, form.elements[name].value.trim()]));
  const restoreTarget = (target) => {
    for (const name of fields) form.elements[name].value = target[name];
  };
  const saveTarget = (target) => sessionStorage.setItem(DESTINATION_KEY, JSON.stringify(target));
  const saveBaseline = (target, sha) =>
    sessionStorage.setItem(BASELINE_KEY, JSON.stringify({ target: destinationKey(target), sha }));

  function connectionStatus() {
    const token = tokenRecord(sessionStorage);
    if (!token) return "not connected";
    return token.expiresAt > Date.now() ? "connected" : "token expired — reconnect";
  }

  function currentToken() {
    const token = tokenRecord(sessionStorage);
    return token?.expiresAt > Date.now() ? token.value : undefined;
  }

  function setBusy(value) {
    busy = value;
    for (const control of panel.querySelectorAll("input, button")) control.disabled = value;
  }

  async function run(action) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      say(`error: ${error.message}`);
    } finally {
      if (!redirecting) setBusy(false);
    }
  }

  function hideComparison() {
    compareRow.hidden = true;
    comparison.hidden = true;
  }

  function conflict(target) {
    comparison.hidden = true;
    compareRow.hidden = false;
    say("conflict: the file changed on GitHub");
    panel.querySelector("[data-compare]").onclick = () => run(async () => {
      const token = currentToken();
      if (!token) {
        say(connectionStatus());
        return;
      }
      let remote;
      try {
        remote = await readFile({ ...target, token });
      } catch (error) {
        if (error.reason === "auth") {
          clearToken(sessionStorage);
          say("token expired — reconnect");
          return;
        }
        if (error.reason !== "notfound") throw error;
      }
      panel.querySelector("[data-remote]").value = remote?.text ?? "File missing on GitHub.";
      panel.querySelector("[data-local]").value = snapshot();
      comparison.hidden = false;
      panel.querySelector("[data-accept]").onclick = () => run(() => {
        saveBaseline(target, remote?.sha);
        hideComparison();
        say("GitHub version confirmed. Commit to save the local workspace.");
      });
    });
  }

  async function connect(pending, text) {
    say(pending ? "saving to GitHub…" : "connecting to GitHub…");
    const url = await authorize({
      clientId, origin: location.origin, storage: sessionStorage,
      search: location.search, pending, text,
    });
    // Let the browser paint the status before handing the tab to GitHub.
    await new Promise((resolve) => setTimeout(resolve, 120));
    location.assign(url);
    redirecting = true;
  }

  async function commit(operation, text, canReconnect = true) {
    const token = currentToken();
    if (!token) {
      if (canReconnect) return connect(operation, text);
      say("token expired — reconnect");
      return;
    }
    say("saving to GitHub…");
    let result;
    try {
      if (!operation.sha) {
        try {
          await readFile({ ...operation, token });
          conflict(operation);
          return;
        } catch (error) {
          if (error.reason !== "notfound") throw error;
        }
      }
      result = await writeFile({ ...operation, token, text });
    } catch (error) {
      if (error.reason === "conflict") {
        conflict(operation);
        return;
      }
      if (error.reason !== "auth") throw error;
      clearToken(sessionStorage);
      if (canReconnect) return connect(operation, text);
      say("token expired — reconnect");
      return;
    }
    saveBaseline(operation, result.sha);
    say(`committed ${result.commitSha.slice(0, 7)}`);
  }

  form.addEventListener("input", () => {
    if (busy) return;
    hideComparison();
    say(connectionStatus());
  });
  panel.querySelector("[data-connect]").onclick = () => run(() => {
    saveTarget(currentTarget());
    return connect();
  });
  form.onsubmit = (event) => {
    event.preventDefault();
    run(() => {
      const target = currentTarget();
      if (fields.some((name) => !target[name])) throw new Error("Enter an owner, repository, path and branch");
      saveTarget(target);
      hideComparison();
      const baseline = JSON.parse(sessionStorage.getItem(BASELINE_KEY));
      const sha = baseline?.target === destinationKey(target) ? baseline.sha : undefined;
      const operation = { kind: "commit", ...target, message: "Save Helium Studio workspace" };
      if (sha) operation.sha = sha;
      return commit(operation, snapshot());
    });
  };

  function cancelled() {
    const transaction = discardAuthorization(sessionStorage);
    if (transaction) {
      reveal();
      say(transaction.pending ? "authorization cancelled — pending commit dropped" : "authorization cancelled");
    }
  }

  // Returning with Back can restore the page from the browser's back-forward cache.
  window.addEventListener("pageshow", ({ persisted }) => {
    if (!persisted || !redirecting) return;
    redirecting = false;
    setBusy(false);
    run(cancelled);
  });
  run(async () => {
    const target = JSON.parse(sessionStorage.getItem(DESTINATION_KEY));
    if (target) restoreTarget(target);
    say(connectionStatus());
    if (!location.hash.startsWith(CALLBACK_PREFIX)) {
      cancelled();
      return;
    }
    const params = new URLSearchParams(location.hash.slice(CALLBACK_PREFIX.length));
    history.replaceState(history.state, "", location.pathname + location.search);
    reveal();
    let authorization;
    try {
      authorization = takeAuthorization(sessionStorage, params);
      say(authorization.pending ? "saving to GitHub…" : "connecting to GitHub…");
      await exchange(sessionStorage, authorization);
    } catch (error) {
      say(`error: ${error.message}${authorization?.pending ? " — pending commit dropped" : ""}`);
      return;
    }
    if (authorization.pending?.kind === "commit") {
      restoreTarget(authorization.pending);
      await commit(authorization.pending, authorization.text, false);
    } else {
      say("connected");
    }
  });
}
