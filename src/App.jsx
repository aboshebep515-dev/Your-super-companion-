import { useEffect, useState } from "react";
import {
  Plus, Send, Mic, MoreHorizontal, FolderKanban,
  CalendarDays, Bell, Settings, Shield, Brain,
  Github, HardDrive, Trash2, ArrowRight,
  CheckCircle2, Circle, Save
} from "lucide-react";

const STORE = "super_companion_data_v1";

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
    return saved ? { ...initialData, ...JSON.parse(saved) } : initialData;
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

  useEffect(() => {
    localStorage.setItem(STORE, JSON.stringify(data));
  }, [data]);

  function updateCheckpoint(text) {
    setData(old => ({
      ...old,
      checkpoint: {
        text,
        updatedAt: new Date().toISOString()
      }
    }));
  }

  function sendMessage() {
    const value = message.trim();
    if (!value) return;

    const item = {
      id: crypto.randomUUID(),
      text: value,
      createdAt: new Date().toISOString()
    };

    setData(old => ({
      ...old,
      messages: [...old.messages, item]
    }));

    updateCheckpoint("آخر رسالة أرسلها المستخدم: " + value);
    setMessage("");
  }

  function addProject() {
    const name = projectText.trim();
    if (!name) return;

    setData(old => ({
      ...old,
      projects: [
        ...old.projects,
        {
          id: crypto.randomUUID(),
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
          id: crypto.randomUUID(),
          title,
          done: false,
          createdAt: new Date().toISOString()
        }
      ]
    }));

    setTaskText("");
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
          id: crypto.randomUUID(),
          text: value,
          createdAt: new Date().toISOString()
        }
      ]
    }));

    setMemoryText("");
  }

  function deleteMemory(id) {
    setData(old => ({
      ...old,
      memories: old.memories.filter(item => item.id !== id)
    }));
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
    if (!window.confirm("هل أنت متأكد من حذف جميع بيانات التطبيق من هذا الجهاز؟")) {
      return;
    }
    setData(initialData);
    localStorage.removeItem(STORE);
    setSection("chat");
  }

  const navItems = [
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
            <div className="welcome">
              <div className="welcome-symbol">✦</div>
              <h1>مرحبًا، أنا رفيقك الخارق</h1>
              <p>اكتب ما تريد إنجازه، وسنرتب العمل خطوة بخطوة.</p>
            </div>

            <div className="message-list">
              {data.messages.map(item => (
                <div className="user-message" key={item.id}>
                  {item.text}
                </div>
              ))}
            </div>

            <div className="composer">
              <button
                className="attach-button"
                aria-label="إرفاق ملف"
                onClick={() => alert("سيتم تفعيل إرفاق الملفات في مرحلة ربط الملفات.")}
              >
                <Plus size={22} />
              </button>

              <textarea
                value={message}
                onChange={e => setMessage(e.target.value)}
                placeholder="اكتب رسالتك هنا..."
                rows={1}
              />

              <button
                className="mic-button"
                aria-label="الإملاء الصوتي"
                onClick={() => alert("يمكنك استخدام ميكروفون لوحة مفاتيح الهاتف للإملاء النصي.")}
              >
                <Mic size={20} />
              </button>

              <button
                className="send-button"
                aria-label="إرسال"
                onClick={sendMessage}
              >
                <Send size={19} />
              </button>
            </div>
            <p className="privacy-note">
              لا تُحفظ المعلومات في الذاكرة إلا عندما تطلب ذلك.
            </p>
          </div>
        )}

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
                  <small>{project.status}</small>
                </div>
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
                  {task.title}
                </span>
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

        {section === "alerts" && (
          <section className="panel">
            <SectionTitle title="تنبيهاتي" />
            <Empty text="سيتم بناء نظام المواعيد والإشعارات في المرحلة التالية." />
          </section>
        )}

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
            <SectionTitle title="الإعدادات" />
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
