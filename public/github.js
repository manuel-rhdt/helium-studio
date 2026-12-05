const reasons = { 401: "auth", 404: "notfound", 409: "conflict" };

function failure(status, message, reason = reasons[status] || "http") {
  return Object.assign(new Error(message), { status, reason });
}

function contentsUrl(owner, repo, path, branch) {
  const segments = [owner, repo, ...(path ? path.split("/") : [])];
  if (segments.some((part) => !part || part === "." || part === ".." || part.includes("\\"))) {
    throw failure(0, "Invalid GitHub repository or file path");
  }
  const [account, repository, ...filePath] = segments.map(encodeURIComponent);
  const url = new URL(`https://api.github.com/repos/${account}/${repository}/contents/${filePath.join("/")}`);
  if (branch) url.searchParams.set("ref", branch);
  return url;
}

async function request(url, token, body) {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2026-03-10",
  };
  if (body) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(url, {
      headers,
      method: body ? "PUT" : "GET",
      body: body && JSON.stringify(body),
    });
  } catch {
    throw failure(0, "Could not reach the GitHub API");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.message || `GitHub returned HTTP ${response.status}`;
    // A concurrent create can reach GitHub after our file-existence check.
    const missingSha = response.status === 422 && body && !body.sha && /"sha" wasn't supplied/i.test(message);
    throw failure(response.status, message, missingSha ? "conflict" : undefined);
  }
  return data;
}

export async function readFile({ token, owner, repo, path, branch }) {
  const data = await request(contentsUrl(owner, repo, path, branch), token);
  if (data?.encoding !== "base64" || typeof data.content !== "string" || !data.sha) {
    throw failure(200, "GitHub did not return a file with base64 content");
  }
  try {
    const bytes = Uint8Array.from(atob(data.content), (char) => char.charCodeAt(0));
    return { text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes), sha: data.sha };
  } catch {
    throw failure(200, "GitHub returned a file that could not be decoded as UTF-8");
  }
}

export async function writeFile({ token, owner, repo, path, branch, text, sha, message }) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  const body = { message, content: btoa(binary), sha, branch: branch || undefined };
  const data = await request(contentsUrl(owner, repo, path), token, body);
  if (!data?.content?.sha || !data.commit?.sha) {
    throw failure(200, "GitHub did not return the written file and commit SHAs");
  }
  return { sha: data.content.sha, commitSha: data.commit.sha };
}

export async function listFiles({ token, owner, repo, dir, branch }) {
  const data = await request(contentsUrl(owner, repo, dir, branch), token);
  if (!Array.isArray(data)) throw failure(200, "GitHub did not return a directory listing");
  return data.filter(({ type }) => type === "file").map(({ name, path, sha }) => ({ name, path, sha }));
}
