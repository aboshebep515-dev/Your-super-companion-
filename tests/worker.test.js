import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const token = "unit-test-access-token";
const env = {
  APP_ACCESS_TOKEN: token,
  GEMINI_API_KEY: "unit-test-gemini-key",
  GEMINI_MODEL: "gemini-test"
};

function request(path, { method = "GET", headers = {}, body } = {}) {
  return new Request("https://worker.test" + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body })
  });
}

test("health endpoint is public and reports healthy", async () => {
  const response = await worker.fetch(request("/health"), env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
});

test("health endpoint allows cross-origin GET checks", async () => {
  const response = await worker.fetch(request("/health", {
    headers: { Origin: "https://app.example" }
  }), { ...env, ALLOWED_ORIGINS: "https://app.example" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://app.example");
  assert.match(response.headers.get("Access-Control-Allow-Methods"), /GET/);
});

test("chat rejects missing bearer token", async () => {
  const response = await worker.fetch(request("/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "gemini", messages: [{ role: "user", content: "hello" }] })
  }), env);
  assert.equal(response.status, 401);
});

test("chat rejects an oversized streamed body before buffering it", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(65 * 1024));
    },
    cancel() {
      cancelled = true;
    }
  });
  const req = new Request("https://worker.test/chat", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: stream,
    duplex: "half"
  });
  const response = await worker.fetch(req, env);
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
});

test("Gemini API key is sent in a header, not the URL", async () => {
  const originalFetch = globalThis.fetch;
  let calledUrl = "";
  let calledHeaders;
  globalThis.fetch = async (url, options) => {
    calledUrl = String(url);
    calledHeaders = new Headers(options.headers);
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "مرحبًا" }] } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const response = await worker.fetch(request("/chat", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        provider: "gemini",
        messages: [{ role: "user", content: "مرحبا" }]
      })
    }), env);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).reply, "مرحبًا");
    assert.equal(calledUrl.includes("unit-test-gemini-key"), false);
    assert.equal(calledHeaders.get("x-goog-api-key"), "unit-test-gemini-key");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
