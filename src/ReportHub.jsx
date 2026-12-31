import { useMemo, useState } from "react";
import { Bell, CheckCircle2, Circle, ClipboardList, Search, Trash2, Plus, ShieldCheck } from "lucide-react";

const KEY = "super_companion_report_inbox_v1";
const SOURCES = ["ChatGPT", "Claude", "Gemini", "SANA", "Facebook", "Messenger", "WhatsApp", "Telegram", "مصدر آخر"];

function loadReports() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(value) ? value.filter(x => x && typeof x.body === "string") : [];
  } catch {
    return [];
  }
}

export default function ReportHub() {
  const [reports, setReports] = useState(loadReports);
  const [source, setSource] = useState("Claude");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  function persist(next) {
    setReports(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); }
    catch { setError("تعذر حفظ التقرير محليًا. قد تكون مساحة التخزين ممتلئة."); }
  }

  function addReport() {
    const content = body.trim();
    if (!content) {
      setError("الصق نص التقرير أو الرسالة أولًا.");
      return;
    }
    const item = {
      id: globalThis.crypto?.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2),
      source,
      title: title.trim() || "تقرير وارد من " + source,
      body: content,
      status: "new",
      receivedAt: new Date().toISOString(),
      origin: "user_forwarded"
    };
    persist([item, ...reports]);
    setTitle("");
    setBody("");
    setError("");
  }

  function toggleReviewed(id) {
    persist(reports.map(item => item.id === id
      ? { ...item, status: item.status === "reviewed" ? "new" : "reviewed" }
      : item));
  }

  function removeReport(id) {
    if (!window.confirm("حذف هذا التقرير من الجهاز؟")) return;
    persist(reports.filter(item => item.id !== id));
  }

  const visible = useMemo(() => reports.filter(item => {
    const matchesFilter = filter === "all" || item.status === filter;
    const needle = query.trim().toLocaleLowerCase();
    const matchesQuery = !needle || [item.source, item.title, item.body]
      .some(value => value.toLocaleLowerCase().includes(needle));
    return matchesFilter && matchesQuery;
  }), [reports, filter, query]);

  const newCount = reports.filter(item => item.status === "new").length;

  return (
    <section className="panel report-hub" dir="rtl">
      <div className="report-heading">
        <div>
          <h2 className="section-title">مركز التقارير والتنبيهات</h2>
          <p className="description">اجمع التقارير التي ترسلها أو تلصقها هنا، وراجعها في مكان واحد.</p>
        </div>
        <div className="report-count"><Bell size={19}/><strong>{newCount}</strong><small>جديد</small></div>
      </div>

      <div className="report-security-note">
        <ShieldCheck size={18}/>
        <span>هذه النسخة تستقبل ما تحيله إليها يدويًا فقط. لا تقرأ إشعارات الهاتف أو حسابات الوكلاء تلقائيًا، ولا ترسل ردودًا.</span>
      </div>

      <div className="report-compose">
        <h3><Plus size={18}/> إضافة تقرير أو رسالة</h3>
        <label className="field-label" htmlFor="report-source">المصدر</label>
        <select id="report-source" className="connection-input" value={source} onChange={e => setSource(e.target.value)}>
          {SOURCES.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
        <label className="field-label" htmlFor="report-title">عنوان مختصر (اختياري)</label>
        <input id="report-title" className="connection-input" value={title} onChange={e => setTitle(e.target.value)} placeholder="مثال: نتيجة بناء APK"/>
        <label className="field-label" htmlFor="report-body">نص التقرير أو الرسالة</label>
        <textarea id="report-body" className="report-body-input" value={body} onChange={e => setBody(e.target.value)} placeholder="الصق هنا التقرير الذي تريد حفظه ومراجعته..." rows={6}/>
        {error && <p className="connection-error" role="alert">{error}</p>}
        <button className="primary-button" onClick={addReport}><Plus size={18}/> حفظ في المركز</button>
      </div>

      <div className="report-tools">
        <div className="report-search"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث في التقارير المحفوظة"/></div>
        <div className="report-filters" role="group" aria-label="تصفية التقارير">
          <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>الكل ({reports.length})</button>
          <button className={filter === "new" ? "active" : ""} onClick={() => setFilter("new")}>جديدة ({newCount})</button>
          <button className={filter === "reviewed" ? "active" : ""} onClick={() => setFilter("reviewed")}>تمت مراجعتها ({reports.length - newCount})</button>
        </div>
      </div>

      {visible.length === 0 && <div className="empty-state">{reports.length ? "لا توجد نتائج مطابقة." : "لا توجد تقارير محفوظة بعد. يمكنك لصق أول تقرير هنا."}</div>}
      {visible.map(item => (
        <article className="report-card" key={item.id}>
          <header>
            <div className="report-source"><ClipboardList size={17}/><strong>{item.source}</strong><span>{item.status === "reviewed" ? "تمت المراجعة" : "جديد"}</span></div>
            <div className="report-card-actions">
              <button className="plain-icon" onClick={() => toggleReviewed(item.id)} aria-label={item.status === "reviewed" ? "إعادة إلى جديدة" : "تحديد كمراجع"}>{item.status === "reviewed" ? <CheckCircle2 size={19}/> : <Circle size={19}/>}</button>
              <button className="plain-icon delete" onClick={() => removeReport(item.id)} aria-label="حذف التقرير"><Trash2 size={17}/></button>
            </div>
          </header>
          <h3>{item.title}</h3>
          <p className="report-content">{item.body}</p>
          <small className="report-date">أُضيف يدويًا: {new Date(item.receivedAt).toLocaleString("ar-EG")}</small>
        </article>
      ))}
    </section>
  );
}
