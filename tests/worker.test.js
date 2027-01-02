import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const token = "unit-test-access-token";
const env = {
  APP_ACCESS_TOKEN: token,
  GEMINI_API_KEY: "unit-test-gemini-key",
  GEMINI_MODEL: "gemini-test",
  OPENAI_API_KEY: "unit-test-openai-key",
  OPENAI_MODEL: "gpt-test",
  ANTHROPIC_API_KEY: "unit-test-anthropic-key",
  ANTHROPIC_MODEL: "claude-test"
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


test("ChatGPT provider uses the OpenAI key in the authorization header", async () => {
  const originalFetch = globalThis.fetch;
  let calledUrl = "";
  let calledHeaders;
  let calledBody;
  globalThis.fetch = async (url, options) => {
    calledUrl = String(url);
    calledHeaders = new Headers(options.headers);
    calledBody = JSON.parse(options.body);
    return new Response(JSON.stringify({
      choices: [{ message: { content: "رد ChatGPT التجريبي" } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const response = await worker.fetch(request("/chat", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "openai", messages: [{ role: "user", content: "اختبار" }] })
    }), env);
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.reply, "رد ChatGPT التجريبي");
    assert.equal(result.provider, "openai");
    assert.equal(calledUrl, "https://api.openai.com/v1/chat/completions");
    assert.equal(calledHeaders.get("authorization"), "Bearer unit-test-openai-key");
    assert.equal(JSON.stringify(calledBody).includes("unit-test-openai-key"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Claude provider uses the Anthropic key in its dedicated header", async () => {
  const originalFetch = globalThis.fetch;
  let calledUrl = "";
  let calledHeaders;
  let calledBody;
  globalThis.fetch = async (url, options) => {
    calledUrl = String(url);
    calledHeaders = new Headers(options.headers);
    calledBody = JSON.parse(options.body);
    return new Response(JSON.stringify({
      content: [{ type: "text", text: "رد Claude التجريبي" }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const response = await worker.fetch(request("/chat", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "anthropic", messages: [{ role: "user", content: "اختبار" }] })
    }), env);
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.reply, "رد Claude التجريبي");
    assert.equal(result.provider, "anthropic");
    assert.equal(calledUrl, "https://api.anthropic.com/v1/messages");
    assert.equal(calledHeaders.get("x-api-key"), "unit-test-anthropic-key");
    assert.equal(calledHeaders.get("anthropic-version"), "2023-06-01");
    assert.equal(JSON.stringify(calledBody).includes("unit-test-anthropic-key"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("agent collaboration endpoint requires the app bearer token", async () => {
  const response = await worker.fetch(request("/agents/collaborate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "حلل المهمة" }] })
  }), env);
  assert.equal(response.status, 401);
});

test("agent collaboration endpoint reports missing server-side provider keys", async () => {
  const response = await worker.fetch(request("/agents/collaborate", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ messages: [{ role: "user", content: "حلل المهمة" }] })
  }), { APP_ACCESS_TOKEN: token });
  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.status, "needs_configuration");
  assert.deepEqual(result.missing, ["OPENAI_API_KEY", "ANTHROPIC_API_KEY"]);
});


test("agent collaboration requires the final message to be the user task", async () => {
  const response = await worker.fetch(request("/agents/collaborate", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messages: [
        { role: "user", content: "المهمة" },
        { role: "assistant", content: "رد سابق" }
      ]
    })
  }), env);
  assert.equal(response.status, 400);
});


test("independent consultation endpoint requires the app bearer token", async () => {
  const response = await worker.fetch(request("/consult", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ providers: ["openai"], messages: [{ role: "user", content: "اختبار" }] })
  }), env);
  assert.equal(response.status, 401);
});

test("independent consultation rejects unsupported provider selection", async () => {
  const response = await worker.fetch(request("/consult", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ providers: ["unknown-provider"], messages: [{ role: "user", content: "اختبار" }] })
  }), env);
  assert.equal(response.status, 400);
});
