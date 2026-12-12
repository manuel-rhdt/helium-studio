function reply(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

// GitHub integration is paused for the public release.
export default async function disabled() {
  return reply({ error: "GitHub integration is unavailable" }, 503);
}

export async function exchange(request) {
  if (request.method !== "POST") return reply({ error: "POST required" }, 405);

  const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_CALLBACK_URL } = process.env;
  const callback = URL.canParse(GITHUB_CALLBACK_URL) ? new URL(GITHUB_CALLBACK_URL) : null;
  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET || !callback || callback.pathname !== "/auth/callback" ||
      callback.search || callback.hash || callback.username || callback.password ||
      (callback.protocol !== "https:" && callback.origin !== "http://localhost:8888")) {
    return reply({ error: "GitHub authorization is not configured for this deployment" }, 503);
  }
  if (request.headers.get("Origin") !== callback.origin) {
    return reply({ error: "GitHub authorization must be completed from the configured site" }, 403);
  }
  const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") {
    return reply({ error: "JSON required" }, 415);
  }
  const { code, verifier } = (await request.json().catch(() => null)) || {};
  if (typeof code !== "string" || !/^[a-zA-Z0-9_-]{1,256}$/.test(code) ||
      typeof verifier !== "string" || !/^[a-zA-Z0-9._~-]{43,128}$/.test(verifier)) {
    return reply({ error: "Invalid GitHub authorization code or PKCE verifier" }, 400);
  }

  try {
    const response = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        client_id: GITHUB_CLIENT_ID,
        client_secret: GITHUB_CLIENT_SECRET,
        redirect_uri: GITHUB_CALLBACK_URL,
        code,
        code_verifier: verifier,
      }),
    });
    const data = await response.json();
    if (!response.ok || !data?.access_token?.startsWith("ghu_") ||
        !Number.isInteger(data.expires_in) || data.expires_in <= 0) {
      return reply({ error: "GitHub declined the token exchange. Authorize again or check the GitHub App settings." }, 502);
    }
    return reply({ access_token: data.access_token, expires_in: data.expires_in });
  } catch {
    return reply({ error: "Could not complete the token exchange with GitHub" }, 502);
  }
}
