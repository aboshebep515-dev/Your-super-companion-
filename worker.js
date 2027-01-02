import { runAgentCollaboration } from "./agent-orchestrator.js";
import { relayToProviders } from "./provider-relay.js";

const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 4000;
const MAX_BODY_BYTES = 64 * 1024;
const ALLOWED_PROVIDERS = new Set(["auto", "groq", "gemini", "openrouter", "openai", "anthropic"]);

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const configured = (env.ALLOWED_ORIGINS || "https://localhost,http://localhost,capacitor://localhost")
    .split(",").map(value => value.trim()).filter(Boolean);
  const allowed = origin && (configured.includes(origin) || configured.includes("*"));
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Vary": "Origin",
    ...(allowed ? { "Access-Control-Allow-Origin": configured.includes("*") ? "*" : origin } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400"
  };
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request, env);
    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), { status, headers });

    if (request.method === "OPTIONS") {
      if (request.headers.get("Origin") && !headers["Access-Control-Allow-Origin"]) {
        return new Response(null, { status: 403, headers });
      }
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, service: "super-companion-worker", version: "1.1.0" });
    }
    if (request.method !== "POST" || !["/chat", "/consult", "/agents/collaborate"].includes(url.pathname)) {
      return json({ error: "المسار أو طريقة الطلب غير مدعومين." }, 404);
    }

    if (request.headers.get("Origin") && !headers["Access-Control-Allow-Origin"]) {
      return json({ error: "هذا المصدر غير مسموح له بالاتصال." }, 403);
    }

    if (!env.APP_ACCESS_TOKEN) {
      return json({ error: "إعداد حماية الوسيط غير مكتمل." }, 503);
    }
    const auth = request.headers.get("Authorization") || "";
    const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!supplied || supplied.length !== env.APP_ACCESS_TOKEN.length) {
      return json({ error: "بيانات الاتصال غير صحيحة." }, 401);
    }
    const encoder = new TextEncoder();
    const digestA = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(supplied)));
    const digestB = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(env.APP_ACCESS_TOKEN)));
    let mismatch = 0;
    for (let i = 0; i < digestA.length; i++) mismatch |= digestA[i] ^ digestB[i];
    if (mismatch !== 0) return json({ error: "بيانات الاتصال غير صحيحة." }, 401);

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > MAX_BODY_BYTES) return json({ error: "حجم الطلب أكبر من المسموح." }, 413);

    try {
      // Read the request incrementally so oversized bodies are rejected before
      // buffering the entire payload in memory.
      if (!request.body) return json({ error: "جسم الطلب فارغ." }, 400);
      const reader = request.body.getReader();
      const chunks = [];
      let totalBytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_BODY_BYTES) {
            await reader.cancel("Request body too large");
            return json({ error: "حجم الطلب أكبر من المسموح." }, 413);
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      const bytes = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const rawBody = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const body = JSON.parse(rawBody);
      const provider = body.provider || "auto";
      if (!ALLOWED_PROVIDERS.has(provider)) return json({ error: "مزود غير مدعوم." }, 400);
      if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > MAX_MESSAGES) {
        return json({ error: "عدد الرسائل غير صحيح." }, 400);
      }

      const messages = body.messages.map(message => {
        if (!message || !["user", "assistant"].includes(message.role) ||
            typeof message.content !== "string") throw new Error("صيغة الرسائل غير صحيحة.");
        const content = message.content.trim();
        if (!content || content.length > MAX_MESSAGE_LENGTH) throw new Error("الرسالة فارغة أو أطول من الحد المسموح.");
        return { role: message.role, content };
      });

      const secretPattern = /(password|passwd|api[_-]?key|secret[_-]?key|access[_-]?token)\s*[:=]/i;
      if (messages.some(m => secretPattern.test(m.content))) {
        return json({ error: "يبدو أن الرسالة تحتوي على بيانات سرية. احذفها قبل الإرسال." }, 400);
      }

      if (url.pathname === "/consult") {
        const providers = body.providers;
        const consultation = await relayToProviders(providers, messages, env);
        if (consultation.status === "invalid_providers") {
          return json({ error: "اختر خدمة واحدة إلى ثلاث خدمات من القائمة المدعومة." }, 400);
        }
        return json(consultation, consultation.success ? 200 : 502);
      }

      if (url.pathname === "/agents/collaborate") {
        const lastMessage = messages[messages.length - 1];
        if (lastMessage.role !== "user") {
          return json({ error: "يجب أن تكون آخر رسالة هي المهمة المطلوب تنفيذها." }, 400);
        }
        const collaboration = await runAgentCollaboration({
          task: lastMessage.content,
          history: messages.slice(0, -1)
        }, env);
        if (!collaboration.success) {
          const status = collaboration.status === "needs_configuration" ? 503 : 502;
          return json(collaboration, status);
        }
        return json(collaboration);
      }

      const systemPrompt = "أنت رفيقك الخارق، مساعد شخصي ذكي. أجب بالعربية عندما يكتب المستخدم بالعربية. كن دقيقًا، ولا تدّع تنفيذ إجراء لم تنفذه.";
      const available = {
        groq: !!env.GROQ_API_KEY,
        gemini: !!env.GEMINI_API_KEY,
        openrouter: !!env.OPENROUTER_API_KEY,
        openai: !!env.OPENAI_API_KEY,
        anthropic: !!env.ANTHROPIC_API_KEY
      };
      const order = provider === "auto"
        ? ["groq", "gemini", "openrouter", "openai", "anthropic"].filter(name => available[name])
        : available[provider] ? [provider] : [];

      if (!order.length) return json({ error: "المزود المختار غير مجهز بمفتاح على الخادم." }, 503);

      const errors = [];
      for (const selected of order) {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 45000);
          let response;
          let data;
          try {
            if (["groq", "openrouter", "openai"].includes(selected)) {
              const endpoint = selected === "groq"
                ? "https://api.groq.com/openai/v1/chat/completions"
                : selected === "openrouter"
                  ? "https://openrouter.ai/api/v1/chat/completions"
                  : "https://api.openai.com/v1/chat/completions";
              const apiKey = selected === "groq" ? env.GROQ_API_KEY
                : selected === "openrouter" ? env.OPENROUTER_API_KEY : env.OPENAI_API_KEY;
              const model = selected === "groq" ? (env.GROQ_MODEL || "llama-3.3-70b-versatile")
                : selected === "openrouter" ? (env.OPENROUTER_MODEL || "openrouter/free")
                : (env.OPENAI_MODEL || "gpt-4o-mini");
              response = await fetch(endpoint, {
                method: "POST",
                signal: controller.signal,
                headers: {
                  "Authorization": "Bearer " + apiKey,
                  "Content-Type": "application/json",
                  ...(selected === "openrouter" ? { "HTTP-Referer": "https://supercompanion.app", "X-Title": "Your Super Companion" } : {})
                },
                body: JSON.stringify({
                  model,
                  messages: [{ role: "system", content: systemPrompt }, ...messages],
                  temperature: 0.5
                })
              });
              data = await response.json();
              if (!response.ok) throw new Error(data.error?.message || ("HTTP " + response.status));
              const reply = data.choices?.[0]?.message?.content?.trim();
              if (reply) return json({ success: true, reply, provider: selected });
            } else if (selected === "anthropic") {
              response = await fetch("https://api.anthropic.com/v1/messages", {
                method: "POST",
                signal: controller.signal,
                headers: {
                  "x-api-key": env.ANTHROPIC_API_KEY,
                  "anthropic-version": "2023-06-01",
                  "Content-Type": "application/json"
                },
                body: JSON.stringify({
                  model: env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest",
                  max_tokens: 2048,
                  system: systemPrompt,
                  messages: messages.map(m => ({ role: m.role, content: m.content }))
                })
              });
              data = await response.json();
              if (!response.ok) throw new Error(data.error?.message || ("HTTP " + response.status));
              const reply = data.content?.filter(part => part.type === "text").map(part => part.text).join("\n").trim();
              if (reply) return json({ success: true, reply, provider: selected });
            } else {
              const model = env.GEMINI_MODEL || "gemini-2.5-flash";
              const contents = messages.map(m => ({
                role: m.role === "assistant" ? "model" : "user",
                parts: [{ text: m.content }]
              }));
              response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
                {
                  method: "POST",
                  signal: controller.signal,
                  headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": env.GEMINI_API_KEY
                  },
                  body: JSON.stringify({
                    systemInstruction: { parts: [{ text: systemPrompt }] },
                    contents,
                    generationConfig: { temperature: 0.5 }
                  })
                }
              );
              data = await response.json();
              if (!response.ok) throw new Error(data.error?.message || `HTTP ${response.status}`);
              const reply = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
              if (reply) return json({ success: true, reply, provider: selected });
            }
            throw new Error("لم يصل نص رد صالح من المزود.");
          } finally {
            clearTimeout(timeout);
          }
        } catch (error) {
          errors.push({ provider: selected, reason: error.name === "AbortError" ? "انتهت مهلة الاتصال." : "فشل الاتصال بالمزود." });
          if (provider !== "auto") break;
        }
      }
      return json({
        error: "تعذر الحصول على رد من محركات الذكاء الاصطناعي.",
        attempts: errors
      }, 502);
    } catch (error) {
      return json({ error: error.message || "صيغة الطلب غير صحيحة." }, 400);
    }
  }
};
