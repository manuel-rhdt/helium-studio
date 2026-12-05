const CALLBACK_PATH = "/auth/callback";
const TRANSACTION_KEY = "helium-studio:github-authorization";
const TOKEN_KEY = "helium-studio:github-token";

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function codeChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export async function authorize({ clientId, origin, storage, search, pending, text }) {
  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: new URL(CALLBACK_PATH, origin).href,
    state,
    code_challenge: await codeChallenge(verifier),
    code_challenge_method: "S256",
    scope: "offline_access",
  });
  storage.setItem(TRANSACTION_KEY, JSON.stringify({ state, verifier, search, pending, text }));
  return url.href;
}

export function callbackUrl(storage, origin, params) {
  const transaction = JSON.parse(storage.getItem(TRANSACTION_KEY));
  const url = new URL("/", origin);
  url.search = new URLSearchParams(transaction?.search);
  url.hash = `github-callback?${params}`;
  return url.href;
}

export function takeAuthorization(storage, params) {
  const transaction = discardAuthorization(storage);
  const dropped = transaction?.pending ? "; pending commit dropped" : "";
  if (params.get("error") === "access_denied") throw new Error("authorization cancelled" + dropped);
  if (!transaction?.state || transaction.state !== params.get("state")) {
    throw new Error("authorization state did not match" + dropped);
  }
  const code = params.get("code");
  if (!code || params.has("error")) throw new Error("GitHub authorization failed" + dropped);
  return { code, verifier: transaction.verifier, pending: transaction.pending, text: transaction.text };
}

export function discardAuthorization(storage) {
  const transaction = storage.getItem(TRANSACTION_KEY);
  storage.removeItem(TRANSACTION_KEY);
  return JSON.parse(transaction);
}

export function tokenRecord(storage) {
  return JSON.parse(storage.getItem(TOKEN_KEY));
}

export function clearToken(storage) {
  storage.removeItem(TOKEN_KEY);
}

export async function exchange(storage, { code, verifier }) {
  const response = await fetch("/.netlify/functions/github-exchange", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, verifier }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.access_token || !(data.expires_in > 0)) {
    throw new Error(data?.error || "GitHub token exchange failed");
  }
  const token = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  storage.setItem(TOKEN_KEY, JSON.stringify(token));
  return token.value;
}
