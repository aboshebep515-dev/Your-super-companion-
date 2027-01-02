import test from "node:test";
import assert from "node:assert/strict";
import { relayToProviders } from "../provider-relay.js";

const env = {
  OPENAI_API_KEY: "openai-test",
  GEMINI_API_KEY: "gemini-test",
  ANTHROPIC_API_KEY: "claude-test",
  SANA_API_URL: "https://sana.example/api/chat",
  SANA_SESSION_TOKEN: "sana-session-test"
};

test("selected providers receive the same request independently and in parallel", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), body: JSON.parse(options.body), headers: new Headers(options.headers) });
    if (String(url).includes("openai.com")) return new Response(JSON.stringify({ choices: [{ message: { content: "ChatGPT report" } }] }));
    if (String(url).includes("sana.example")) return new Response(JSON.stringify({ answer: "SANA report" }));
    if (String(url).includes("anthropic.com")) return new Response(JSON.stringify({ content: [{ type: "text", text: "Claude report" }] }));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Gemini report" }] } }] }));
  };
  try {
    const messages = [{ role: "user", content: "راجع هذا الطلب" }];
    const result = await relayToProviders(["openai", "gemini", "anthropic", "sana"], messages, env);
    assert.equal(result.success, true);
    assert.equal(result.mode, "independent_relay");
    assert.equal(result.results.length, 4);
    assert.deepEqual(result.results.map(r => r.reply), ["ChatGPT report", "Gemini report", "Claude report", "SANA report"]);
    assert.equal(calls.length, 4);
    assert.ok(calls.every(c => JSON.stringify(c.body).includes("راجع هذا الطلب")));
    assert.equal(calls[0].headers.get("authorization"), "Bearer openai-test");
    assert.equal(calls[1].headers.get("x-goog-api-key"), "gemini-test");
    assert.equal(calls[2].headers.get("x-api-key"), "claude-test");
    assert.equal(calls[3].url, "https://sana.example/api/chat");
    assert.equal(calls[3].headers.get("authorization"), "Bearer sana-session-test");
    assert.equal(calls[3].body.message, "راجع هذا الطلب");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("one provider failure does not stop other independent reports", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url).includes("openai.com")) return new Response("{}", { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Gemini is available" }] } }] }));
  };
  try {
    const result = await relayToProviders(["openai", "gemini"], [{ role: "user", content: "test" }], env);
    assert.equal(result.success, true);
    assert.equal(result.results[0].success, false);
    assert.equal(result.results[1].reply, "Gemini is available");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("missing provider configuration is reported without a network request", async () => {
  const result = await relayToProviders(["sana"], [{ role: "user", content: "test" }], {});
  assert.equal(result.success, false);
  assert.equal(result.results[0].error, "المزود غير مُعدّ على الخادم.");
});

test("unknown, duplicate, empty, and excessive provider selections are rejected", async () => {
  for (const providers of [[], ["unknown"], ["openai", "openai"], ["openai", "gemini", "anthropic", "sana", "openrouter"]]) {
    const result = await relayToProviders(providers, [{ role: "user", content: "test" }], env);
    assert.equal(result.status, "invalid_providers");
  }
});

test("SANA requires an HTTPS /api/chat endpoint and a server session token", async () => {
  const http = await relayToProviders(["sana"], [{ role: "user", content: "test" }], {
    SANA_API_URL: "http://sana.example/api/chat",
    SANA_SESSION_TOKEN: "session"
  });
  assert.equal(http.success, false);
  assert.equal(http.results[0].error, "المزود غير مُعدّ على الخادم.");
});
