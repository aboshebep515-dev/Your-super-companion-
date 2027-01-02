const PROVIDERS = new Set(["openai", "gemini", "anthropic", "sana"]);
const TIMEOUT_MS = 45000;

function validSanaEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.pathname.endsWith("/api/chat") &&
      !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

async function requestJson(url, options, signal) {
  const response = await fetch(url, { ...options, signal });
  const data = await response.json();
  if (!response.ok) throw new Error("upstream");
  return data;
}

async function ask(provider, messages, env) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const system = "أنت مساعد ضمن رفيقك الخارق. أجب المستخدم مباشرة وبدقة، ولا تدّع تنفيذ إجراءات لم تنفذها.";
  try {
    if (provider === "openai") {
      const data = await requestJson("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + env.OPENAI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: env.OPENAI_MODEL || "gpt-4o-mini", messages: [{ role: "system", content: system }, ...messages], temperature: 0.5 })
      }, controller.signal);
      const reply = data.choices?.[0]?.message?.content?.trim();
      if (!reply) throw new Error("empty");
      return reply;
    }
    if (provider === "sana") {
      const lastUser = [...messages].reverse().find(m => m.role === "user");
      if (!lastUser) throw new Error("empty");
      const history = messages.slice(0, messages.lastIndexOf(lastUser)).map(m => ({
        role: m.role, text: m.content
      }));
      const data = await requestJson(env.SANA_API_URL, {
        method: "POST",
        headers: { Authorization: "Bearer " + env.SANA_SESSION_TOKEN, "Content-Type": "application/json" },
        body: JSON.stringify({ message: lastUser.content, history, style: "balanced" })
      }, controller.signal);
      const reply = String(data.answer || "").trim();
      if (!reply) throw new Error("empty");
      return reply;
    }
    if (provider === "anthropic") {
      const data = await requestJson("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
        body: JSON.stringify({ model: env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest", max_tokens: 2048, system, messages })
      }, controller.signal);
      const reply = data.content?.filter(p => p.type === "text").map(p => p.text).join("\n").trim();
      if (!reply) throw new Error("empty");
      return reply;
    }
    const contents = messages.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
    const data = await requestJson("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(env.GEMINI_MODEL || "gemini-2.5-flash") + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.5 } })
    }, controller.signal);
    const reply = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
    if (!reply) throw new Error("empty");
    return reply;
  } finally {
    clearTimeout(timer);
  }
}

export async function relayToProviders(providers, messages, env) {
  if (!Array.isArray(providers) || !providers.length || providers.length > 4 ||
      providers.some(p => !PROVIDERS.has(p)) || new Set(providers).size !== providers.length) {
    return { success: false, status: "invalid_providers" };
  }
  const available = {
    openai: !!env.OPENAI_API_KEY,
    gemini: !!env.GEMINI_API_KEY,
    anthropic: !!env.ANTHROPIC_API_KEY,
    sana: validSanaEndpoint(env.SANA_API_URL) && !!env.SANA_SESSION_TOKEN
  };
  const results = await Promise.all(providers.map(async provider => {
    if (!available[provider]) return { provider, success: false, error: "المزود غير مُعدّ على الخادم." };
    try {
      const reply = await ask(provider, messages, env);
      return { provider, success: true, reply };
    } catch (error) {
      return { provider, success: false, error: error.name === "AbortError" ? "انتهت مهلة الاتصال." : "تعذر الحصول على رد من هذه الخدمة." };
    }
  }));
  return { success: results.some(r => r.success), mode: "independent_relay", results };
}
