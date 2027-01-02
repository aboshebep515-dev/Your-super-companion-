import test from "node:test";
import assert from "node:assert/strict";
import { runAgentCollaboration } from "../agent-orchestrator.js";

const env = {
  OPENAI_API_KEY: "openai-test",
  ANTHROPIC_API_KEY: "claude-test",
  OPENAI_MODEL: "gpt-test",
  ANTHROPIC_MODEL: "claude-test"
};

test("collaboration runs ChatGPT draft, Claude review, then ChatGPT synthesis", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url: String(url), body, headers: new Headers(options.headers) });
    const isClaude = String(url).includes("anthropic.com");
    const text = isClaude ? "مراجعة Claude" : calls.length === 1 ? "مسودة ChatGPT" : "الخلاصة المشتركة";
    return new Response(JSON.stringify(
      isClaude
        ? { content: [{ type: "text", text }] }
        : { choices: [{ message: { content: text } }] }
    ), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const result = await runAgentCollaboration({ task: "حلل المشروع", history: [] }, env);
    assert.equal(result.success, true);
    assert.equal(result.reply, "الخلاصة المشتركة");
    assert.deepEqual(result.participants, ["openai", "anthropic"]);
    assert.equal(result.stages.length, 3);
    assert.equal(calls.length, 3);
    assert.match(calls[0].url, /api.openai.com/);
    assert.match(calls[1].url, /api.anthropic.com/);
    assert.match(calls[2].url, /api.openai.com/);
    assert.equal(calls[1].body.messages.at(-1).content.includes("مسودة ChatGPT"), true);
    assert.equal(calls[2].body.messages.at(-1).content.includes("مراجعة Claude"), true);
    assert.equal(calls[0].headers.get("authorization"), "Bearer openai-test");
    assert.equal(calls[1].headers.get("x-api-key"), "claude-test");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("collaboration reports missing provider configuration without calling external APIs", async () => {
  const result = await runAgentCollaboration({ task: "اختبار" }, { OPENAI_API_KEY: "present" });
  assert.equal(result.success, false);
  assert.equal(result.status, "needs_configuration");
  assert.deepEqual(result.missing, ["ANTHROPIC_API_KEY"]);
});


test("collaboration rejects malformed tasks and shared context", async () => {
  const empty = await runAgentCollaboration({ task: "   " }, env);
  assert.equal(empty.status, "invalid_task");
  const oversized = await runAgentCollaboration({ task: "x".repeat(4001) }, env);
  assert.equal(oversized.status, "invalid_task");
  const badHistory = await runAgentCollaboration({
    task: "مهمة",
    history: [{ role: "system", content: "not allowed" }]
  }, env);
  assert.equal(badHistory.status, "invalid_history");
});

test("provider failures return a generic error without leaking provider details", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    error: { message: "private upstream diagnostic and secret detail" }
  }), { status: 401, headers: { "Content-Type": "application/json" } });
  try {
    const result = await runAgentCollaboration({ task: "اختبر" }, env);
    assert.equal(result.success, false);
    assert.equal(result.status, "provider_error");
    assert.equal(JSON.stringify(result).includes("private upstream diagnostic"), false);
    assert.equal(JSON.stringify(result).includes("secret detail"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
