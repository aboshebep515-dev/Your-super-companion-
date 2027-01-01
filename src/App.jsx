import { useEffect, useRef, useState } from "react";
import { extractDocumentText, getDocumentType } from "./vault-indexer.js";
import Vault from "./Vault.jsx";
import ReportHub from "./ReportHub.jsx";
import NotificationCenter from "./NotificationCenter.jsx";
import {
  Plus, Send, Mic, MoreHorizontal, FolderKanban,
  CalendarDays, Bell, Settings, Shield, Brain, Bot, Users, Cpu,
  Github, HardDrive, Trash2, ArrowRight,
  CheckCircle2, Circle, Save
} from "lucide-react";

const STORE = "super_companion_data_v1";
const makeId = () => globalThis.crypto?.randomUUID?.() || `companion-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const initialData = {
  projects: [],
  tasks: [],
  memories: [],
  messages: [],
  checkpoint: {
    text: "لم تبدأ أي مهمة بعد.",
    updatedAt: null
  },
  settings: {
    selectiveMemory: true
  }
};

function loadData() {
  try {
    const saved = localStorage.getItem(STORE);
    if (!saved) return initialData;

    const parsed = JSON.parse(saved);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return initialData;
    }

    // Migrate conversations created before assistant roles were stored.
    // Historical messages without a role were user messages in the old UI.
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages
          .filter(item => item && typeof item.text === "string")
          .map(item => ({
            ...item,
            role: item.role === "assistant" ? "assistant" : "user"
          }))
      : [];

    return {
      ...initialData,
      ...parsed,
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      messages,
      checkpoint: parsed.checkpoint && typeof parsed.checkpoint === "object"
        ? { ...initialData.checkpoint, ...parsed.checkpoint }
        : initialData.checkpoint,
      settings: parsed.settings && typeof parsed.settings === "object"
        ? { ...initialData.settings, ...parsed.settings }
        : initialData.settings
    };
  } catch {
    return initialData;
  }
}

export default function App() {
  const [data, setData] = useState(loadData);
  const [message, setMessage] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [section, setSection] = useState("chat");
  const [memoryText, setMemoryText] = useState("");
  const [projectText, setProjectText] = useState("");
  const [taskText, setTaskText] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [workerUrl, setWorkerUrl] = useState(() => String(loadData().settings?.workerUrl || ""));
  const [accessToken, setAccessToken] = useState("");
  const [provider, setProvider] = useState(() => String(loadData().settings?.provider || "auto"));
  const [sending, setSending] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [connectionStatus, setConnectionStatus] = useState("");
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [attachmentName, setAttachmentName] = useState("");
  const attachmentInputRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(data)); }
    catch { setConnectionError("تعذر حفظ التغييرات محليًا. قد تكون مساحة التخزين ممتلئة."); }
  }, [data]);

  useEffect(() => {
    setData(old => ({
      ...old,
      settings: { ...old.settings, workerUrl: workerUrl.trim(), provider }
    }));
  }, [workerUrl, provider]);

  async function testWorkerConnection() {
    const base = workerUrl.trim().replace(/\\/+$/, "");
    if (!base) { setConnectionStatus("أدخل رابط الوسيط أولًا."); return; }
    setCheckingConnection(true);
    setConnectionStatus("");
    try {
      const response = await fetch(base + "/health", { method: "GET", cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) throw new Error("لم يؤكد الوسيط أنه يعمل.");
      setConnectionStatus("الوسيط يعمل ويمكن الوصول إليه. هذا الاختبار لا يؤكد أن مفاتيح محركات الذكاء الاصطناعي مضبوطة؛ أرسل رسالة تجريبية للتحقق منها.");
    } catch {
      setConnectionStatus("تعذر الوصول إلى الوسيط. راجع الرابط والاتصال وإعدادات CORS.");
    } finally {
      setCheckingConnection(false);
    }
  }

  function updateCheckpoint(text) {
    setData(old => ({
      ...old,
      checkpoint: {
        text,
        updatedAt: new Date().toISOString()
      }
    }));
  }

  async function handleChatAttachment(file) {
    if (!file) return;
    const isText = file.type.startsWith("text/") || /\.(txt|md|json|js|jsx|ts|tsx|css|html|xml|yaml|yml|csv|log|py|java|kt|sql)$/i.test(file.name);
    let extracted = "";
    try {
      if (isText && file.size <= 2 * 1024 * 1024) extracted = await file.text();
      else if (getDocumentType(file)) {
        const result = await extractDocumentText(file);
        extracted = result.text;
        if (result.warning) setConnectionError(result.warning);
      } else {
        setConnectionError("هذا النوع من الملفات لا يمكن إرساله للمحادثة النصية حاليًا. يمكنك حفظه في الخزنة. دعم الصور والصوت والملفات الثنائية يحتاج محركًا متعدد الوسائط.");
        return;
      }
      if (!extracted.trim()) {
        setConnectionError("لم أستطع استخراج نص من الملف. قد يكون مستندًا مصورًا أو فارغًا.");
        return;
      }
      const excerpt = extracted.slice(0, 2800);
      setMessage(old => (old ? old + "\n\n" : "") + "مرفق: " + file.name + "\nمحتوى الملف:\n" + excerpt);
      setAttachmentName(file.name);
      setConnectionError(extracted.length > 2800 ? "أُرفق النص المستخرج مع الاقتصار على أول 2800 حرف." : "تم استخراج نص الملف وإضافته إلى الرسالة. أرسلها عند الاستعداد.");
    } catch {
      setConnectionError("تعذر قراءة الملف المرفق.");
    }
  }

  function toggleVoiceInput() {
    if (voiceListening) { try { recognitionRef.current?.stop(); } catch {} return; }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { setConnectionError("الإملاء الصوتي غير مدعوم في هذا المتصفح. استخدم ميكروفون لوحة المفاتيح."); return; }
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "ar-EG";
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onstart = () => { setVoiceListening(true); setConnectionError("استمع إليك الآن..."); };
      recognition.onresult = event => {
        const transcript = Array.from(event.results || []).map(result => result[0]?.transcript || "").join("");
        if (transcript) setMessage(old => old ? old.replace(/\s+$/, "") + " " + transcript : transcript);
      };
      recognition.onerror = event => setConnectionError(event.error === "not-allowed" ? "لم تسمح باستخدام الميكروفون." : "تعذر إتمام الإملاء الصوتي.");
      recognition.onend = () => { setVoiceListening(false); recognitionRef.current = null; };
      recognitionRef.current = recognition;
      recognition.start();
    } catch { setConnectionError("تعذر تشغيل الإملاء الصوتي."); }
  }

  async function sendMessage() {
    const value = message.trim();
    if (!value || sending) return;
    if (value.length > 3900) { setConnectionError("الرسالة أطول من الحد المسموح. اختصر النص أو قسّمه إلى رسالتين."); return; }

    const item = {
      id: makeId(),
      role: "user",
      text: value,
      createdAt: new Date().toISOString()
    };

    const nextMessages = [...data.messages, item];
    setData(old => ({ ...old, messages: [...old.messages, item] }));
    updateCheckpoint("آخر رسالة أرسلها المستخدم: " + value);
    setMessage("");
    setAttachmentName("");
    setConnectionError("");

    if (!workerUrl.trim() || !accessToken.trim()) {
      setConnectionError("أدخل رابط الوسيط ورمز الاتصال من الإعدادات أولًا. رسالتك محفوظة ولم تُرسل.");
      return;
    }

    setSending(true);
    try {
      const response = await fetch(workerUrl.trim().replace(/\/+$/, "") + "/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + accessToken.trim()
        },
        body: JSON.stringify({
          provider,
          messages: nextMessages.slice(-20).map(entry => ({
            role: entry.role === "assistant" ? "assistant" : "user",
            content: entry.text
          }))
        })
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || !result.reply) {
        throw new Error(result.error || "تعذر الحصول على رد من الوسيط.");
      }

      const reply = {
        id: makeId(),
        role: "assistant",
        text: result.reply,
        provider: result.provider,
        createdAt: new Date().toISOString()
      };
      setData(old => ({ ...old, messages: [...old.messages, reply] }));
      updateCheckpoint("آخر رد وصل من " + result.provider);
    } catch (error) {
      setConnectionError(error.message || "فشل الاتصال. تحقق من الشبكة وإعدادات الوسيط.");
    } finally {
      setSending(false);
    }
  }

  function addProject() {
    const name = projectText.trim();
    if (!name) return;

    setData(old => ({
      ...old,
      projects: [
        ...old.projects,
        {
          id: makeId(),
          name,
          createdAt: new Date().toISOString(),
          status: "قيد العمل"
        }
      ]
    }));

    setProjectText("");
    updateCheckpoint("تم إنشاء مشروع: " + name);
  }

  function addTask() {
    const title = taskText.trim();
    if (!title) return;

    setData(old => ({
      ...old,
      tasks: [
        ...old.tasks,
        {
          id: makeId(),
          title,
          dueDate: taskDueDate || null,
          done: false,
          createdAt: new Date().toISOString()
        }
      ]
    }));

    setTaskText("");
    setTaskDueDate("");
    updateCheckpoint("تمت إضافة مهمة: " + title);
  }

  function toggleTask(id) {
    setData(old => ({
      ...old,
      tasks: old.tasks.map(task =>
        task.id === id ? { ...task, done: !task.done } : task
      )
    }));
  }

  function editTask(task) {
    const title = window.prompt("تعديل اسم المهمة:", task.title);
    if (title === null) return;
    const clean = title.trim();
    if (!clean) return;
    setData(old => ({ ...old, tasks: old.tasks.map(item => item.id === task.id ? { ...item, title: clean } : item) }));
  }

  function deleteTask(id) {
    setData(old => ({
      ...old,
      tasks: old.tasks.filter(task => task.id !== id)
    }));
  }

  function saveMemory() {
    const value = memoryText.trim();
    if (!value) return;

    setData(old => ({
      ...old,
      memories: [
        ...old.memories,
        {
          id: makeId(),
          text: value,
          createdAt: new Date().toISOString()
        }
      ]
    }));

    setMemoryText("");
  }

  function editMemory(item) {
    const text = window.prompt("تعديل المعلومة المحفوظة:", item.text);
    if (text === null) return;
    const clean = text.trim();
    if (!clean) return;
    setData(old => ({ ...old, memories: old.memories.map(entry => entry.id === item.id ? { ...entry, text: clean, updatedAt: new Date().toISOString() } : entry) }));
  }

  function deleteMemory(id) {
    setData(old => ({
      ...old,
      memories: old.memories.filter(item => item.id !== id)
    }));
  }

  function importBackup(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { setConnectionError("ملف النسخة أكبر من 15 ميجابايت."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        const source = parsed?.data && typeof parsed.data === "object" ? parsed.data : parsed;
        if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("invalid");
        const next = {
          ...initialData,
          projects: Array.isArray(source.projects) ? source.projects : [],
          tasks: Array.isArray(source.tasks) ? source.tasks : [],
          memories: Array.isArray(source.memories) ? source.memories : [],
          messages: Array.isArray(source.messages) ? source.messages.filter(x => x && typeof x.text === "string").map(x => ({ ...x, role: x.role === "assistant" ? "assistant" : "user" })) : [],
          checkpoint: source.checkpoint && typeof source.checkpoint === "object" ? { ...initialData.checkpoint, ...source.checkpoint } : initialData.checkpoint,
          settings: source.settings && typeof source.settings === "object" ? { ...initialData.settings, ...source.settings } : initialData.settings
        };
        if (!window.confirm("سيتم استبدال بيانات المشاريع والمهام والذاكرة والمحادثة الحالية بمحتوى النسخة. هل أنشأت نسخة احتياطية من بياناتك الحالية؟")) return;
        setData(next);
        setSection("chat");
        setConnectionError("تم استيراد النسخة الاحتياطية إلى ذاكرة التطبيق.");
      } catch {
        setConnectionError("ملف النسخة غير صالح أو لا يحتوي على بيانات رفيقك الخارق.");
      }
    };
    reader.onerror = () => setConnectionError("تعذر قراءة ملف النسخة الاحتياطية.");
    reader.readAsText(file);
  }

  function exportBackup() {
    const file = new Blob(
      [JSON.stringify(data, null, 2)],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "super-companion-backup.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function clearAllData() {
    if (!window.confirm("سيتم حذف المحادثات والمشروعات والمهام والذاكرة والتقارير والخزنة المحلية من هذا الجهاز. لا يمكن التراجع. هل أنشأت نسخك الاحتياطية؟")) {
      return;
    }
    setData(initialData);
    localStorage.removeItem(STORE);
    localStorage.removeItem("super_companion_report_inbox_v1");
    window.dispatchEvent(new Event("super-companion-clear-local-data"));
    try {
      const request = indexedDB.open("super-companion-vault", 1);
      request.onsuccess = () => {
        const db = request.result;
        if (db.objectStoreNames.contains("items")) {
          const tx = db.transaction("items", "readwrite");
          tx.objectStore("items").clear();
          tx.oncomplete = () => db.close();
          tx.onerror = () => db.close();
        } else db.close();
      };
    } catch {}
    setSection("chat");
  }

  const navItems = [
    { id: "vault", label: "خزنتي الشخصية", icon: HardDrive },
    { id: "agents", label: "الوكلاء", icon: Users },
    { id: "projects", label: "مشروعاتي", icon: FolderKanban },
    { id: "tasks", label: "مهامي ومواعيدي", icon: CalendarDays },
    { id: "alerts", label: "تنبيهاتي", icon: Bell },
    { id: "memory", label: "ذاكرتي", icon: Brain },
    { id: "settings", label: "الإعدادات", icon: Settings }
  ];

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">ر</div>
          <div>
            <strong>رفيقك الخارق</strong>
            <small>SUPER COMPANION AI</small>
          </div>
        </div>

        <button
          className="icon-button"
          aria-label="القائمة"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <MoreHorizontal size={25} />
        </button>
      </header>

      {menuOpen && (
        <div className="menu-panel">
          {navItems.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className="menu-item"
                onClick={() => {
                  setSection(item.id);
                  setMenuOpen(false);
                }}
              >
                <Icon size={19} />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            className="menu-item"
            onClick={() => {
              setSection("github");
              setMenuOpen(false);
            }}
          >
            <Github size={19} />
            <span>الربط مع GitHub</span>
          </button>

          <button
            className="menu-item"
            onClick={() => {
              setSection("drive");
              setMenuOpen(false);
            }}
          >
            <HardDrive size={19} />
            <span>Google Drive</span>
          </button>
        </div>
      )}

      <section className="content">
        {section === "chat" && (
          <div className="chat-screen">
            <div className="hero-plaque" dir="rtl">
              <img className="hero-logo" src="/companion-logo.jpg" alt="شعار رفيقك الخارق" />
              <h1>رفيقك الخارق</h1>
              <p>مساعدك الذكي</p>
            </div>

            <div className="home-orbit-wrap" dir="rtl">
              <div className="home-orbit-title">مركز التحكم الذكي</div>
              <div className="home-orbit">
                <button className="orbit-action orbit-vault" onClick={() => setSection("vault")}><span className="orbit-icon"><HardDrive size={24}/></span><strong>خزنتي</strong></button>
                <button className="orbit-action orbit-projects" onClick={() => setSection("projects")}><span className="orbit-icon"><FolderKanban size={24}/></span><strong>مشاريعي</strong></button>
                <button className="orbit-action orbit-tasks" onClick={() => setSection("tasks")}><span className="orbit-icon"><CalendarDays size={24}/></span><strong>المهام</strong></button>
                <button className="orbit-action orbit-assistant" onClick={() => document.querySelector(".composer textarea")?.focus()}><span className="orbit-icon"><Bot size={24}/></span><strong>مساعد ذكي</strong></button>
                <button className="orbit-action orbit-agents" onClick={() => setSection("agents")}><span className="orbit-icon"><Users size={24}/></span><strong>الوكلاء</strong></button>
                <div className="orbit-core" aria-label="مركز الذكاء الاصطناعي"><Cpu size={36}/><strong>AI</strong></div>
              </div>
            </div>

            <div className="message-list">
              {data.messages.map(item => (
                <div className={item.role === "assistant" ? "assistant-message" : "user-message"} key={item.id}>
                  {item.text}
                  {item.provider && <small className="provider-label">الرد عبر {item.provider}</small>}
                </div>
              ))}
              {sending && <div className="assistant-message">رفيقك الخارق يفكر الآن...</div>}
            </div>

            <div className="composer">
              <button
                className="attach-button"
                aria-label="إرفاق ملف"
                onClick={() => attachmentInputRef.current?.click()}
              >
                <Plus size={22} />
              </button>

              <input ref={attachmentInputRef} type="file" hidden accept=".txt,.md,.json,.js,.jsx,.ts,.tsx,.css,.html,.xml,.yaml,.yml,.csv,.log,.py,.java,.kt,.sql,.pdf,.docx,text/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e => { handleChatAttachment(e.target.files?.[0]); e.target.value = ""; }} />
              <textarea
                value={message}
                onChange={e => setMessage(e.target.value)}
                placeholder="اكتب رسالتك هنا..."
                rows={1}
              />

              <button
                className="mic-button"
                aria-label="الإملاء الصوتي"
                onClick={toggleVoiceInput}
                title={voiceListening ? "إيقاف الإملاء" : "بدء الإملاء"}
              >
                <Mic size={20} />
              </button>

              <button
                className="send-button"
                aria-label="إرسال"
                disabled={sending}
                onClick={sendMessage}
              >
                <Send size={19} />
              </button>
            </div>
            {attachmentName && <p className="privacy-note">المرفق النصي: {attachmentName}</p>}
            {connectionError && <p className="connection-error" role="alert">{connectionError}</p>}
            <p className="privacy-note">
              لا تُحفظ المعلومات في الذاكرة إلا عندما تطلب ذلك.
            </p>
          </div>
        )}

        {section === "agents" && (
          <section className="panel">
            <SectionTitle title="الوكلاء" />
            <p className="description">إدارة وربط وكلاء الذكاء الاصطناعي ستكون من هنا. الربط الفعلي لكل وكيل لم يكتمل بعد؛ المحرك المتاح حاليًا يُختار من إعدادات الاتصال.</p>
            <article className="setting-card"><Bot size={21}/><div><strong>مساعد المحادثة</strong><small>استخدم إعدادات الاتصال لتحديد المحرك المتاح.</small></div></article>
            <button className="primary-button" onClick={() => setSection("settings")}><Settings size={18}/> إعدادات الاتصال</button>
          </section>
        )}

        {section === "vault" && <Vault workerUrl={workerUrl} accessToken={accessToken} provider={provider} />}

        {section === "projects" && (
          <section className="panel">
            <SectionTitle title="مشروعاتي" />
            <div className="add-row">
              <input
                value={projectText}
                onChange={e => setProjectText(e.target.value)}
                placeholder="اسم المشروع الجديد"
              />
              <button onClick={addProject}><Plus size={19} /></button>
            </div>
            {data.projects.length === 0 && <Empty text="لا توجد مشروعات بعد." />}
            {data.projects.map(project => (
              <article className="data-card" key={project.id}>
                <FolderKanban size={20} />
                <div>
                  <strong>{project.name}</strong>
                  <select aria-label="حالة المشروع" className="project-status-select" value={project.status || "قيد العمل"} onChange={e => setData(old => ({ ...old, projects: old.projects.map(p => p.id === project.id ? { ...p, status: e.target.value } : p) }))}><option>قيد العمل</option><option>مكتمل</option><option>متوقف</option></select>
                </div>
                <button className="plain-icon" onClick={() => { const name = window.prompt("تعديل اسم المشروع:", project.name); if (name?.trim()) setData(old => ({ ...old, projects: old.projects.map(p => p.id === project.id ? { ...p, name: name.trim() } : p) })); }}>تعديل</button>
                <button className="plain-icon delete" onClick={() => { if (window.confirm("حذف هذا المشروع؟")) setData(old => ({ ...old, projects: old.projects.filter(p => p.id !== project.id) })); }}>حذف</button>
              </article>
            ))}
          </section>
        )}

        {section === "tasks" && (
          <section className="panel">
            <SectionTitle title="مهامي ومواعيدي" />
            <div className="add-row">
              <input
                value={taskText}
                onChange={e => setTaskText(e.target.value)}
                placeholder="اكتب مهمة جديدة"
              />
              <input aria-label="موعد المهمة" type="date" value={taskDueDate} onChange={e => setTaskDueDate(e.target.value)} />
              <button onClick={addTask}><Plus size={19} /></button>
            </div>
            {data.tasks.length === 0 && <Empty text="لا توجد مهام مسجلة." />}
            {data.tasks.map(task => (
              <article className="task-card" key={task.id}>
                <button
                  className="plain-icon"
                  onClick={() => toggleTask(task.id)}
                >
                  {task.done
                    ? <CheckCircle2 color="#42c995" />
                    : <Circle />}
                </button>
                <span className={task.done ? "completed" : ""}>
                  {task.title}{task.dueDate ? <small className="task-due-date">الموعد: {task.dueDate}</small> : null}
                </span>
                <input aria-label="موعد المهمة" className="task-date-inline" type="date" value={task.dueDate || ""} onChange={e => setData(old => ({ ...old, tasks: old.tasks.map(t => t.id === task.id ? { ...t, dueDate: e.target.value || null } : t) }))} />
                <button className="plain-icon" onClick={() => editTask(task)} aria-label="تعديل المهمة">تعديل</button>
                <button
                  className="plain-icon delete"
                  onClick={() => deleteTask(task.id)}
                  aria-label="حذف المهمة"
                >
                  <Trash2 size={17} />
                </button>
              </article>
            ))}
          </section>
        )}

        {section === "memory" && (
          <section className="panel">
            <SectionTitle title="ذاكرتي الاختيارية" />
            <p className="description">
              لا نحفظ أي معلومة هنا إلا إذا أضفتها بنفسك.
            </p>
            <textarea
              className="memory-input"
              value={memoryText}
              onChange={e => setMemoryText(e.target.value)}
              placeholder="اكتب المعلومة التي تريد مني تذكرها..."
            />
            <button className="primary-button" onClick={saveMemory}>
              <Save size={18} /> احفظ هذه المعلومة
            </button>
            {data.memories.map(item => (
              <article className="memory-card" key={item.id}>
                <span>{item.text}</span>
                <button className="plain-icon" onClick={() => editMemory(item)} aria-label="تعديل المعلومة">تعديل</button>
                <button
                  className="plain-icon delete"
                  onClick={() => deleteMemory(item.id)}
                  aria-label="حذف المعلومة"
                >
                  <Trash2 size={17} />
                </button>
              </article>
            ))}
          </section>
        )}

        {section === "alerts" && <><NotificationCenter /><ReportHub /></>}

        {section === "github" && (
          <section className="panel">
            <SectionTitle title="الربط مع GitHub" />
            <p className="description">
              سنضيف تسجيل الدخول الرسمي الآمن ومتابعة المستودعات وعمليات البناء.
              لم يتم ربط حسابك بعد.
            </p>
            <Empty text="الربط غير مفعّل في هذه النسخة." />
          </section>
        )}

        {section === "drive" && (
          <section className="panel">
            <SectionTitle title="Google Drive" />
            <p className="description">
              سيُضاف الربط الرسمي بعد إعداد تسجيل الدخول والصلاحيات.
            </p>
            <Empty text="لم يتم ربط Google Drive بعد." />
          </section>
        )}

        {section === "settings" && (
          <section className="panel">
            <div className="settings-exit-row">
              <SectionTitle title="الإعدادات" />
              <button
                type="button"
                className="settings-exit-button"
                onClick={() => {
                  setMenuOpen(false);
                  setSection("chat");
                }}
              >
                <ArrowRight size={18} />
                <span>خروج من الإعدادات</span>
              </button>
            </div>
            <h3 className="subheading">الاتصال بمساعد الذكاء الاصطناعي</h3>
            <p className="description">أدخل عنوان وسيطك ورمز الاتصال. رمز الاتصال يبقى في ذاكرة الجلسة الحالية ولا يُحفظ ضمن النسخة الاحتياطية.</p>
            <label className="field-label">رابط الوسيط (Worker URL)</label>
            <input className="connection-input" type="url" value={workerUrl} onChange={e => setWorkerUrl(e.target.value)} placeholder="https://your-worker.example.workers.dev" />
            <label className="field-label">رمز الاتصال</label>
            <input className="connection-input" type="password" autoComplete="off" value={accessToken} onChange={e => setAccessToken(e.target.value)} placeholder="أدخل الرمز يدويًا" />
            <label className="field-label">محرك الذكاء الاصطناعي</label>
            <select className="connection-input" value={provider} onChange={e => setProvider(e.target.value)}>
              <option value="auto">تلقائي – التبديل بين المتاح</option>
              <option value="groq">Groq</option>
              <option value="gemini">Gemini</option>
              <option value="openrouter">OpenRouter</option>
            </select>
            <p className="privacy-note">تنبيه أمني: لا تضع مفتاح مزود الذكاء الاصطناعي هنا. هذا الحقل مخصص لرمز الوسيط فقط.</p>
            <button type="button" className="secondary-button" onClick={testWorkerConnection} disabled={checkingConnection}>
              {checkingConnection ? "جارٍ اختبار الاتصال..." : "اختبار اتصال الوسيط"}
            </button>
            {connectionStatus && <p className={connectionStatus.startsWith("الوسيط يعمل") ? "privacy-note" : "connection-error"} role="status">{connectionStatus}</p>}
            <article className="setting-card">
              <Shield size={20} />
              <div>
                <strong>الخصوصية والذاكرة</strong>
                <small>الحفظ الاختياري للمعلومات فقط.</small>
              </div>
            </article>
            <button className="primary-button" onClick={exportBackup}>
              <Save size={18} /> تصدير نسخة احتياطية
            </button>
            <label className="secondary-button backup-import-label">استيراد نسخة احتياطية<input type="file" accept="application/json,.json" hidden onChange={importBackup} /></label>
            <button className="danger-button" onClick={clearAllData}>
              <Trash2 size={18} /> حذف جميع بيانات التطبيق
            </button>
            <div className="checkpoint">
              <strong>آخر نقطة محفوظة</strong>
              <p>{data.checkpoint.text}</p>
              <small>
                {data.checkpoint.updatedAt
                  ? new Date(data.checkpoint.updatedAt).toLocaleString("ar")
                  : "لا توجد نقطة توقف محفوظة بعد"}
              </small>
            </div>
          </section>
        )}
      </section>

      {section !== "chat" && (
        <button className="back-home" onClick={() => setSection("chat")}>
          <ArrowRight size={18} /> العودة للمحادثة
        </button>
      )}
    </main>
  );
}

function SectionTitle({ title }) {
  return <h2 className="section-title">{title}</h2>;
}

function Empty({ text }) {
  return <div className="empty-state">{text}</div>;
                         }
