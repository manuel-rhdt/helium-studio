const test = require("node:test");
const assert = require("node:assert/strict");

test("the public GitHub authorization endpoint is disabled", async () => {
  const { default: handler } = await import("../netlify/functions/github-exchange.mjs");
  const response = await handler(new Request("https://studio.example/.netlify/functions/github-exchange", { method: "POST" }));
  assert.equal(response.status, 503);
});
