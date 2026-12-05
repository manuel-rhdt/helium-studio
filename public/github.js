const reasons = { 401: "auth", 404: "notfound", 409: "conflict" };
const api = "https://api.github.com";

function failure(status, message, reason = reasons[status] || "http") {
  return Object.assign(new Error(message), { status, reason });
}

function contentsUrl(owner, repo, path, branch) {
  const segments = [owner, repo, ...(path ? path.split("/") : [])];
  if (segments.some((part) => !part || part === "." || part === ".." || part.includes("\\"))) {
    throw failure(0, "Invalid GitHub repository or file path");
  }
  const [account, repository, ...filePath] = segments.map(encodeURIComponent);
  const url = new URL(`${api}/repos/${account}/${repository}/contents/${filePath.join("/")}`);
  if (branch) url.searchParams.set("ref", branch);
  return url;
}

async function request(url, token, body, method = body ? "PUT" : "GET") {
  const headers = {
    Accept: method === "POST" ? "application/json" : "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
  };
  if (method !== "POST") headers["X-GitHub-Api-Version"] = "2026-03-10";
  if (body) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(url, {
      headers,
      method,
      cache: "no-store",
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

function encodeText(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

export async function writeFile({ token, owner, repo, path, branch, text, sha, message }) {
  const body = { message, content: encodeText(text), sha, branch: branch || undefined };
  const data = await request(contentsUrl(owner, repo, path), token, body);
  if (!data?.content?.sha || !data.commit?.sha) {
    throw failure(200, "GitHub did not return the written file and commit SHAs");
  }
  return { sha: data.content.sha, commitSha: data.commit.sha };
}

export async function listFiles({ token, owner, repo, dir, branch }) {
  const data = await listDirectory({ token, owner, repo, dir, branch });
  return data.filter(({ type }) => type === "file").map(({ name, path, sha }) => ({ name, path, sha }));
}

export async function listDirectory({ token, owner, repo, dir, branch }) {
  const data = await request(contentsUrl(owner, repo, dir, branch), token);
  if (!Array.isArray(data)) throw failure(200, `${dir || "Repository root"} is not a directory on GitHub`);
  // The Contents API caps directory listings at 1,000 entries. Refuse an incomplete snapshot.
  if (data.length >= 1000) throw failure(200, `Too many files in ${dir || "the repository root"} to list safely`);
  return data;
}

export async function readBlob({ token, owner, repo, sha }) {
  const data = await request(`${api}${repoPath({ owner, repo })}/git/blobs/${encodeURIComponent(sha)}`, token);
  if (data?.encoding !== "base64" || typeof data.content !== "string") {
    throw failure(200, "GitHub did not return an encoded file");
  }
  return data.content.replace(/\s/g, "");
}

async function pages(path, token, key) {
  const records = [];
  for (let page = 1; ; page++) {
    const data = await request(`${api}${path}?per_page=100&page=${page}`, token);
    const batch = key ? data?.[key] : data;
    if (!Array.isArray(batch)) throw failure(200, "GitHub returned an invalid list");
    records.push(...batch);
    if (batch.length < 100) return records;
  }
}

export async function listRepositories(token) {
  const installations = await pages("/user/installations", token, "installations");
  const repos = new Map();
  for (const { id } of installations) {
    const accessible = await pages(`/user/installations/${id}/repositories`, token, "repositories");
    for (const item of accessible) {
      repos.set(item.full_name, { owner: item.owner.login, repo: item.name, defaultBranch: item.default_branch });
    }
  }
  return [...repos.values()].sort((a, b) => `${a.owner}/${a.repo}`.localeCompare(`${b.owner}/${b.repo}`));
}

const repoPath = ({ owner, repo }) => `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

export async function listBranches({ token, ...target }) {
  return (await pages(`${repoPath(target)}/branches`, token)).map(({ name }) => name);
}

export async function readHead({ token, branch, ...target }) {
  const data = await request(`${api}${repoPath(target)}/branches/${encodeURIComponent(branch)}`, token);
  if (!data?.commit?.sha) throw failure(200, "GitHub did not return the branch head");
  return data.commit.sha;
}

export async function commitFiles({ token, owner, repo, branch, head, files, deletions = [], message }) {
  const query = `mutation ($input: CreateCommitOnBranchInput!) {
    createCommitOnBranch(input: $input) { commit { oid url } }
  }`;
  const input = {
    branch: { repositoryNameWithOwner: `${owner}/${repo}`, branchName: branch },
    expectedHeadOid: head,
    message: { headline: message },
    fileChanges: {
      additions: files.map(({ path, text, base64 }) => ({ path, contents: base64 ?? encodeText(text) })),
      ...(deletions.length && { deletions: deletions.map((path) => ({ path })) }),
    },
  };
  const data = await request(`${api}/graphql`, token, { query, variables: { input } }, "POST");
  const error = data?.errors?.[0];
  if (error) {
    if (error.type === "STALE_DATA" || /expected (?:the )?branch to point|expected head|out of date/i.test(error.message)) {
      throw failure(409, "The GitHub branch advanced while saving");
    }
    throw failure(200, error.message || "GitHub rejected the commit");
  }
  const commit = data?.data?.createCommitOnBranch?.commit;
  if (!commit?.oid || !commit.url) throw failure(200, "GitHub did not return the commit");
  return { sha: commit.oid, url: commit.url };
}
