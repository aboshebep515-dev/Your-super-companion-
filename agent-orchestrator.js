const DEFAULT_TIMEOUT_MS = 45000;

async function callOpenAI(messages, env, signal) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal,
    headers: {
      "Authorization": "Bearer " + env.OPENAI_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: env.OPENAI_MODEL || "gpt-4o-mini",
      messages,
      temperature: 0.4
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error("OpenAI HTTP " + response.status);
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("OpenAI returned an empty response");
  return text;
}

async function callClaude(messages, env, signal) {
  const system = messages.find(message => message.role === "system")?.content || "";
  const conversation = messages.filter(message => message.role !== "system");
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest",
      max_tokens: 2048,
      system,
      messages: conversation
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error("Anthropic HTTP " + response.status);
  const text = data.content?.filter(part => part.type === "text").map(part => part.text).join("\n").trim();
  if (!text) throw new Error("Anthropic returned an empty response");
  return text;
}

/**
 * Two-agent collaboration with a shared, bounded transcript:
 * ChatGPT drafts; Claude reviews independently; ChatGPT synthesizes.
 * SANA is intentionally not called until its authenticated API contract is known.
 */
export async function runAgentCollaboration({ task, history = [] }, env) {
  if (typeof task !== "string" || !task.trim() || task.trim().length > 4000) {
    return { success: false, status: "invalid_task" };
  }
  if (!Array.isArray(history) || history.length > 19) {
    return { success: false, status: "invalid_history" };
  }
  if (history.some(item =>
    !item || !["user", "assistant"].includes(item.role) ||
    typeof item.content !== "string" || !item.content.trim() || item.content.length > 4000
  )) {
    return { success: false, status: "invalid_history" };
  }
  task = task.trim();
  if (!env.OPENAI_API_KEY || !env.ANTHROPIC_API_KEY) {
    return {
      success: false,
      status: "needs_configuration",
      missing: [
        ...(!env.OPENAI_API_KEY ? ["OPENAI_API_KEY"] : []),
        ...(!env.ANTHROPIC_API_KEY ? ["ANTHROPIC_API_KEY"] : [])
      ]
    };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  const system = "أنت وكيل ضمن فريق رفيقك الخارق. حلل المهمة بدقة، وميّز الحقائق عن الافتراضات، ولا تدّع تنفيذ شيء لم تنفذه.";
  const safeHistory = history.slice(-8).map(item => ({
    role: item.role === "assistant" ? "assistant" : "user",
    content: String(item.content || "").slice(0, 3000)
  }));
  try {
    const draft = await callOpenAI([
      { role: "system", content: system + " أنت ChatGPT: قدّم مسودة حل واضحة مع خطوات قابلة للتحقق." },
      ...safeHistory,
      { role: "user", content: task }
    ], env, controller.signal);

    const critique = await callClaude([
      { role: "system", content: system + " أنت Claude: راجع مسودة الوكيل الآخر باستقلالية. اكتشف الأخطاء والثغرات والمخاطر، واقترح تصحيحات محددة. لا تكرر المسودة." },
      { role: "user", content: "المهمة الأصلية:\n" + task + "\n\nمسودة ChatGPT:\n" + draft }
    ], env, controller.signal);

    const finalAnswer = await callOpenAI([
      { role: "system", content: system + " أنت المنسق النهائي. ادمج المسودة ومراجعة Claude، وصحح التعارضات، واذكر ما لم يتم التحقق منه." },
      { role: "user", content: "المهمة الأصلية:\n" + task + "\n\nمسودة ChatGPT:\n" + draft + "\n\nمراجعة Claude:\n" + critique + "\n\nاكتب الإجابة النهائية المتكاملة." }
    ], env, controller.signal);

    return {
      success: true,
      mode: "chatgpt_claude_collaboration",
      participants: ["openai", "anthropic"],
      stages: [
        { agent: "openai", role: "draft", output: draft },
        { agent: "anthropic", role: "review", output: critique },
        { agent: "openai", role: "synthesis", output: finalAnswer }
      ],
      reply: finalAnswer
    };
  } catch (error) {
    return {
      success: false,
      status: "provider_error",
      error: error.name === "AbortError" ? "انتهت مهلة تعاون الوكلاء." : "تعذر إكمال تعاون الوكلاء."
    };
  } finally {
    clearTimeout(timeout);
  }
}
