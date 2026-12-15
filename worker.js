const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 4000;

export default {
  async fetch(request, env) {
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    };

    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), { status, headers });

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== "POST") {
      return json({ error: "Method not allowed" }, 405);
    }

    // حماية الخادم
    const token = request.headers.get("Authorization") || "";

    if (!env.APP_ACCESS_TOKEN ||
        token !== `Bearer ${env.APP_ACCESS_TOKEN}`) {
      return json({ error: "Unauthorized" }, 401);
    }

    try {
      const body = await request.json();

      if (!Array.isArray(body.messages) || !body.messages.length) {
        return json({ error: "أرسل رسالة نصية أولاً" }, 400);
      }

      // لا نقبل الملفات أو البيانات غير النصية
      const messages = body.messages
        .slice(-MAX_MESSAGES)
        .map(message => {
          if (
            !message ||
            !["user", "assistant"].includes(message.role) ||
            typeof message.content !== "string"
          ) {
            throw new Error("صيغة الرسائل غير صحيحة");
          }

          const content = message.content.trim();

          if (!content || content.length > MAX_MESSAGE_LENGTH) {
            throw new Error("الرسالة فارغة أو طويلة جدًا");
          }

          return {
            role: message.role,
            content
          };
        });

      // منع إرسال بعض الأسرار الواضحة
      const secretPattern =
        /(password|passwd|api[_-]?key|secret[_-]?key|access[_-]?token)\s*[:=]/i;

      if (messages.some(m => secretPattern.test(m.content))) {
        return json({
          error: "احذف كلمات المرور والمفاتيح السرية قبل الإرسال"
        }, 400);
      }

      const systemPrompt =
        "أنت رفيقك الخارق، مساعد ذكي مفيد. أجب باللغة التي يستخدمها المستخدم، وكن دقيقًا وواضحًا.";

      const providers = [];

      if (env.GROQ_API_KEY) providers.push("groq");
      if (env.GEMINI_API_KEY) providers.push("gemini");
      if (env.OPENROUTER_API_KEY) providers.push("openrouter");

      if (!providers.length) {
        return json({
          error: "لم تتم إضافة مفاتيح محركات الذكاء الاصطناعي بعد"
        }, 503);
      }

      const errors = [];

      for (const provider of providers) {
        try {
          let reply = "";

          if (provider === "groq") {
            const response = await fetch(
              "https://api.groq.com/openai/v1/chat/completions",
              {
                method: "POST",
                headers: {
                  "Authorization": `Bearer ${env.GROQ_API_KEY}`,
                  "Content-Type": "application/json"
                },
                body: JSON.stringify({
                  model: env.GROQ_MODEL || "llama-3.3-70b-versatile",
                  messages: [
                    { role: "system", content: systemPrompt },
                    ...messages
                  ],
                  temperature: 0.7
                })
              }
            );

            const data = await response.json();

            if (!response.ok) {
              throw new Error(data.error?.message || "Groq error");
            }

            reply = data.choices?.[0]?.message?.content || "";
          }

          if (provider === "gemini") {
            const model = env.GEMINI_MODEL || "gemini-2.5-flash";

            const contents = messages.map(m => ({
              role: m.role === "assistant" ? "model" : "user",
              parts: [{ text: m.content }]
            }));

            const response = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json"
                },
                body: JSON.stringify({
                  systemInstruction: {
                    parts: [{ text: systemPrompt }]
                  },
                  contents,
                  generationConfig: {
                    temperature: 0.7
                  }
                })
              }
            );

            const data = await response.json();

            if (!response.ok) {
              throw new Error(
                data.error?.message || "Gemini error"
              );
            }

            reply = data.candidates?.[0]?.content?.parts
              ?.map(part => part.text || "")
              .join("") || "";
          }

          if (provider === "openrouter") {
            const response = await fetch(
              "https://openrouter.ai/api/v1/chat/completions",
              {
                method: "POST",
                headers: {
                  "Authorization": `Bearer ${env.OPENROUTER_API_KEY}`,
                  "Content-Type": "application/json",
                  "HTTP-Referer": "https://supercompanion.app",
                  "X-Title": "Your Super Companion"
                },
                body: JSON.stringify({
                  model: env.OPENROUTER_MODEL || "openrouter/free",
                  messages: [
                    { role: "system", content: systemPrompt },
                    ...messages
                  ],
                  temperature: 0.7
                })
              }
            );

            const data = await response.json();

            if (!response.ok) {
              throw new Error(
                data.error?.message || "OpenRouter error"
              );
            }

            reply = data.choices?.[0]?.message?.content || "";
          }

          if (reply.trim()) {
            return json({
              success: true,
              reply: reply.trim(),
              provider
            });
          }

          throw new Error("لم يصل رد من المحرك");

        } catch (error) {
          errors.push(`${provider}: ${error.message}`);
        }
      }

      return json({
        error: "تعذر الحصول على رد من محركات الذكاء الاصطناعي",
        details: errors
      }, 502);

    } catch (error) {
      return json({
        error: error.message || "حدث خطأ في الطلب"
      }, 400);
    }
  }
};
