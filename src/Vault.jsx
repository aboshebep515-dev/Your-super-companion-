import { useEffect, useMemo, useRef, useState } from "react";
import { extractDocumentText, getDocumentType } from "./vault-indexer.js";
import { FilePlus2, Code2, NotebookPen, Images, Film, Search, Download, Trash2, X, Save, FolderOpen, Mic, MicOff, Pin } from "lucide-react";

const DB_NAME = "super-companion-vault";
const STORE = "items";

function openVaultDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function vaultRequest(mode, operation) {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let request;
    try { request = operation(store); } catch (error) { db.close(); reject(error); return; }
    tx.oncomplete = () => { db.close(); resolve(request?.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error("تعذر إتمام العملية")); };
  });
}

const makeId = () => globalThis.crypto?.randomUUID?.() || `vault-${Date.now()}-${Math.random().toString(16).slice(2)}`;

export default function Vault({ workerUrl, accessToken, provider }) {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteText, setNoteText] = useState("");
  const [codeTitle, setCodeTitle] = useState("");
  const [codeText, setCodeText] = useState("");
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [voiceStatus, setVoiceStatus] = useState("");
  const [voiceListening, setVoiceListening] = useState(false);
  const [indexingStatus, setIndexingStatus] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const recognitionRef = useRef(null);
  const previewUrlRef = useRef(null);
  const fileRef = useRef(null);
  const imageRef = useRef(null);
  const mediaRef = useRef(null);

  async function refresh() {
    try {
      const all = await vaultRequest("readonly", store => store.getAll());
      setItems((all || []).sort((a,b) => b.createdAt.localeCompare(a.createdAt)));
      setError("");
    } catch {
      setError("تعذر فتح الخزنة على هذا الجهاز. تحقق من مساحة التخزين المتاحة.");
    }
  }

  useEffect(() => {
    refresh();
    const clearLocalData = async () => { try { await vaultRequest("readwrite", store => store.clear()); await refresh(); } catch { setError("تعذر مسح الخزنة."); } };
    window.addEventListener("super-companion-clear-local-data", clearLocalData);
    return () => { window.removeEventListener("super-companion-clear-local-data", clearLocalData); try { recognitionRef.current?.stop(); } catch {} if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current); };
  }, []);

  function startVoiceSearch() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceStatus("البحث الصوتي غير مدعوم في هذا المتصفح أو الجهاز. استخدم البحث النصي أو متصفحًا يدعم التعرف على الكلام.");
      return;
    }
    try {
      recognitionRef.current?.stop();
      const recognition = new SpeechRecognition();
      recognition.lang = "ar-EG";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => { setVoiceListening(true); setVoiceStatus("استمع إليك الآن... تحدث عن الشيء الذي تبحث عنه."); };
      recognition.onresult = event => {
        const spoken = event.results?.[0]?.[0]?.transcript?.trim();
        if (spoken) { setQuery(spoken); setVoiceStatus("تم تحويل كلامك إلى نص والبحث به."); }
      };
      recognition.onerror = event => setVoiceStatus(event.error === "not-allowed" ? "لم يُسمح باستخدام الميكروفون. راجع إذن الميكروفون." : "تعذر إتمام البحث الصوتي. يمكنك البحث بالكتابة.");
      recognition.onend = () => { recognitionRef.current = null; setVoiceListening(false); };
      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setVoiceStatus("تعذر تشغيل الميكروفون. يمكنك استخدام البحث النصي.");
    }
  }

  async function saveItem(item) {
    try {
      await vaultRequest("readwrite", store => store.put(item));
      await refresh();
      setError("");
      return true;
    } catch {
      setError("لم يتم الحفظ. قد تكون مساحة الجهاز غير كافية.");
      return false;
    }
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("تعذر قراءة ملف من الخزنة."));
      reader.readAsDataURL(blob);
    });
  }

  async function exportVaultBackup() {
    try {
      const all = await vaultRequest("readonly", store => store.getAll());
      const totalBytes = (all || []).reduce((sum, item) => sum + Number(item.size || item.blob?.size || 0), 0);
      if (totalBytes > 25 * 1024 * 1024) {
        setError("حجم الخزنة أكبر من 25 ميجابايت. نزّل الملفات الكبيرة منفردة لتجنب استهلاك ذاكرة الهاتف.");
        return;
      }
      const records = [];
      for (const item of all || []) {
        records.push({ ...item, blobData: item.blob ? await blobToDataUrl(item.blob) : null, blob: undefined });
      }
      const backup = { format: "super-companion-vault-backup", version: 1, exportedAt: new Date().toISOString(), items: records };
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url; link.download = "super-companion-vault-backup.json"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setError("تم إنشاء نسخة الخزنة الاحتياطية.");
    } catch { setError("تعذر إنشاء نسخة الخزنة الاحتياطية."); }
  }

  async function importVaultBackup(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 40 * 1024 * 1024) { setError("ملف النسخة أكبر من 40 ميجابايت؛ لا يمكن استيراده بأمان على الهاتف."); return; }
    try {
      const backup = JSON.parse(await file.text());
      if (backup?.format !== "super-companion-vault-backup" || !Array.isArray(backup.items)) throw new Error("invalid");
      if (!window.confirm("سيتم استبدال محتويات الخزنة الحالية بعدد " + backup.items.length + " عنصرًا. هل تريد المتابعة؟")) return;
      const restored = backup.items.map(item => {
        if (!item || typeof item.id !== "string" || typeof item.title !== "string") throw new Error("invalid item");
        let blob = null;
        if (typeof item.blobData === "string" && item.blobData.startsWith("data:")) {
          const parts = item.blobData.split(",");
          const mime = parts[0].match(/data:([^;]+)/)?.[1] || item.mime || "application/octet-stream";
          const binary = atob(parts[1] || "");
          const bytes = new Uint8Array(binary.length);
          for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
          blob = new Blob([bytes], { type: mime });
        }
        const { blobData, ...record } = item;
        return { ...record, ...(blob ? { blob } : {}) };
      });
      await vaultRequest("readwrite", store => {
        store.clear();
        restored.forEach(item => store.put(item));
      });
      await refresh();
      setError("تم استيراد نسخة الخزنة بنجاح.");
    } catch { setError("ملف نسخة الخزنة غير صالح أو تعذرت قراءته."); }
  }

  async function addFiles(files, forcedKind) {
    const selected = Array.from(files || []);
    for (let index = 0; index < selected.length; index += 1) {
      const file = selected[index];
      setIndexingStatus("جارٍ حفظ وفهرسة الملف " + (index + 1) + " من " + selected.length + ": " + file.name);
      let textContent = "";
      let warning = "";
      const documentType = getDocumentType(file);
      if (documentType) {
        const result = await extractDocumentText(file);
        textContent = result.text;
        warning = result.warning;
      } else {
        const isText = file.type.startsWith("text/") || /\.(txt|md|json|js|jsx|ts|tsx|css|html|xml|yaml|yml|csv|log|py|java|kt|sql)$/i.test(file.name);
        if (isText && file.size <= 2 * 1024 * 1024) {
          try { textContent = await file.text(); } catch {}
        }
      }
      const kind = forcedKind || (file.type.startsWith("image/") ? "image" : file.type.startsWith("audio/") ? "audio" : file.type.startsWith("video/") ? "video" : "file");
      const saved = await saveItem({
        id: makeId(), kind, title: file.name, mime: file.type || "application/octet-stream",
        size: file.size, createdAt: new Date().toISOString(), blob: file, textContent
      });
      if (saved && warning) setError(warning);
    }
    setIndexingStatus("");
  }

  async function addNote() {
    if (!noteTitle.trim() && !noteText.trim()) return;
    const ok = await saveItem({ id: makeId(), kind: "note", title: noteTitle.trim() || "ملاحظة جديدة", content: noteText.trim(), createdAt: new Date().toISOString() });
    if (ok) { setNoteTitle(""); setNoteText(""); }
  }

  async function addCode() {
    if (!codeText.trim()) return;
    const ok = await saveItem({ id: makeId(), kind: "code", title: codeTitle.trim() || "مقطع كود", content: codeText, createdAt: new Date().toISOString() });
    if (ok) { setCodeTitle(""); setCodeText(""); }
  }

  async function removeItem(item) {
    if (!window.confirm(`حذف «${item.title}» من الخزنة؟`)) return;
    try {
      await vaultRequest("readwrite", store => store.delete(item.id));
      await refresh();
      if (editing?.id === item.id) setEditing(null);
    } catch { setError("تعذر حذف العنصر."); }
  }

  function openPreview(item) {
    if (!item.blob) {
      if (item.kind === "note" || item.kind === "code") setEditing(item);
      return;
    }
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = URL.createObjectURL(item.blob);
    setPreview({ item, url: previewUrlRef.current });
  }

  function closePreview() {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setPreview(null);
  }

  async function downloadItem(item) {
    if (!item.blob) {
      const blob = new Blob([item.content || ""], { type: item.kind === "code" ? "text/plain;charset=utf-8" : "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = item.title + (item.kind === "code" ? ".txt" : ".txt"); a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    const url = URL.createObjectURL(item.blob);
    const a = document.createElement("a"); a.href = url; a.download = item.title; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function togglePinned(item) {
    if (item.kind !== "note") return;
    await saveItem({ ...item, pinned: !item.pinned });
  }

  async function askAiAboutVault() {
    const question = query.trim();
    if (!question) { setAiAnswer("اكتب عبارة البحث أولًا."); return; }
    if (!workerUrl?.trim() || !accessToken?.trim()) { setAiAnswer("أدخل رابط الوسيط ورمز الاتصال من الإعدادات أولًا."); return; }
    const searchTerms = question.toLocaleLowerCase().split(/\s+/).filter(term => term.length > 1);
    const matches = items
      .map(item => {
        const searchable = [item.title, item.kind, item.content, item.textContent, item.mime]
          .map(value => String(value || "").toLocaleLowerCase()).join(" ");
        const score = searchTerms.reduce((total, term) => total + (searchable.includes(term) ? 1 : 0), 0);
        return { item, score };
      })
      .filter(result => result.score > 0)
      .sort((a, b) => b.score - a.score || Number(Boolean(b.item.pinned)) - Number(Boolean(a.item.pinned)) || b.item.createdAt.localeCompare(a.item.createdAt))
      .slice(0, 25)
      .map(result => result.item);
    if (!matches.length) {
      setAiAnswer("لم أجد عناصر نصية تطابق عبارة البحث في الخزنة. جرّب كلمات أخرى أو ابحث أولًا في القائمة.");
      return;
    }
    const context = matches.map(item => {
      const body = String(item.content || item.textContent || "").trim();
      return "العنصر: " + item.title + " (" + item.kind + ")\n" + body.slice(0, 900);
    }).filter(Boolean).join("\n\n---\n\n").slice(0, 2600);
    if (!context) { setAiAnswer("لم أجد نصوصًا مفهرسة مطابقة أرسلها للتحليل. الملفات المصورة أو الصوتية أو غير المفهرسة لا يمكن تحليل محتواها بهذه الطريقة."); return; }
    const prompt = "أجب عن سؤال المستخدم اعتمادًا على محتويات الخزنة التالية فقط. إذا لم تجد الإجابة فقل ذلك بوضوح. لا تفترض محتوى غير موجود.\nسؤال المستخدم: " + question + "\n\nمحتويات الخزنة المطابقة:\n" + context;
    if (prompt.length > 3900) { setAiAnswer("نتائج البحث أطول من الحد المسموح. ضيّق عبارة البحث."); return; }
    setAiBusy(true); setAiAnswer("");
    try {
      const response = await fetch(workerUrl.trim().replace(/\/+$/, "") + "/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken.trim() },
        body: JSON.stringify({ provider, messages: [{ role: "user", content: prompt }] })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || !result.reply) throw new Error(result.error || "تعذر تحليل نتائج الخزنة.");
      setAiAnswer(result.reply + "\n\nالمحرك: " + result.provider);
    } catch (error) {
      setAiAnswer(error.message || "تعذر الاتصال بمحرك الذكاء الاصطناعي.");
    } finally { setAiBusy(false); }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const matches = !q ? items : items.filter(item => [item.title, item.kind, item.content, item.textContent, item.mime].some(value => String(value || "").toLocaleLowerCase().includes(q)));
    return [...matches].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.createdAt.localeCompare(a.createdAt));
  }, [items, query]);

  const iconFor = kind => kind === "note" ? NotebookPen : kind === "code" ? Code2 : kind === "image" ? Images : kind === "audio" || kind === "video" ? Film : FilePlus2;
  const labelFor = kind => ({ note:"ملاحظة", code:"كود", image:"صورة", audio:"صوت", video:"فيديو", file:"ملف" }[kind] || "ملف");

  return <section className="panel vault-panel" dir="rtl">
    <div className="vault-heading"><div><h2 className="section-title">خزنتي الشخصية</h2><p className="description">ملفاتك وملاحظاتك وأكوادك في مكان واحد على هذا الجهاز.</p></div><FolderOpen size={26}/></div>
    <div className="vault-search"><Search size={19}/><input value={query} onChange={e=>{setQuery(e.target.value);setAiAnswer("");}} placeholder="ابحث عن أي شيء في الخزنة..."/><button type="button" className="vault-voice-button" onClick={()=>{if(voiceListening){recognitionRef.current?.stop();setVoiceStatus("تم إيقاف الاستماع.");}else startVoiceSearch();}} aria-label={voiceListening?"إيقاف البحث الصوتي":"بحث صوتي"} title={voiceListening?"إيقاف الاستماع":"بحث صوتي"}>{voiceListening?<MicOff size={20}/>:<Mic size={20}/>}</button></div>{voiceStatus && <p className="vault-voice-status" role="status">{voiceStatus}</p>}
    <button type="button" className="primary-button vault-ai-search-button" onClick={askAiAboutVault} disabled={aiBusy || !query.trim()}>{aiBusy ? "جارٍ سؤال الذكاء الاصطناعي..." : "اسأل الذكاء الاصطناعي عن نتائج الخزنة"}</button>
    {aiAnswer && <div className="vault-ai-answer" role="status"><strong>إجابة المساعد</strong><p>{aiAnswer}</p></div>}
    <p className="privacy-note">عند الضغط على زر التحليل، تُرسل عبارة البحث ومقتطفات نصية من العناصر التي تطابق كلمات البحث (حتى 25 عنصرًا) إلى محرك الذكاء الاصطناعي عبر وسيطك لتحليلها والإجابة عنها. لا تُرسل الملفات الأصلية.</p>
    <div className="vault-backup-actions"><button type="button" className="secondary-button" onClick={exportVaultBackup}>تصدير نسخة الخزنة</button><label className="secondary-button">استيراد نسخة الخزنة<input hidden type="file" accept="application/json,.json" onChange={importVaultBackup}/></label></div>
    <div className="vault-actions">
      <button onClick={()=>fileRef.current?.click()}><FilePlus2/>إرسال ملف</button>
      <button onClick={()=>imageRef.current?.click()}><Images/>إرسال صور متعددة</button>
      <button onClick={()=>mediaRef.current?.click()}><Film/>إرسال صوت أو فيديو</button>
    </div>
    <input ref={fileRef} hidden type="file" multiple onChange={e=>{addFiles(e.target.files);e.target.value="";}}/>
    <input ref={imageRef} hidden type="file" accept="image/*" multiple onChange={e=>{addFiles(e.target.files,"image");e.target.value="";}}/>
    <input ref={mediaRef} hidden type="file" accept="audio/*,video/*" multiple onChange={e=>{addFiles(e.target.files);e.target.value="";}}/>
    <div className="vault-editor-grid">
      <div className="vault-editor">
        <h3><NotebookPen size={18}/> إرسال ملاحظة</h3>
        <input value={noteTitle} onChange={e=>setNoteTitle(e.target.value)} placeholder="عنوان الملاحظة"/>
        <textarea value={noteText} onChange={e=>setNoteText(e.target.value)} placeholder="اكتب الملاحظة هنا..."/>
        <button className="primary-button" onClick={addNote}><Save size={17}/> حفظ الملاحظة</button>
      </div>
      <div className="vault-editor">
        <h3><Code2 size={18}/> إرسال كود</h3>
        <input value={codeTitle} onChange={e=>setCodeTitle(e.target.value)} placeholder="اسم الكود أو المشروع"/>
        <textarea className="vault-code-input" value={codeText} onChange={e=>setCodeText(e.target.value)} placeholder="الصق الكود هنا..." dir="ltr"/>
        <button className="primary-button" onClick={addCode}><Save size={17}/> حفظ الكود</button>
      </div>
    </div>
    {indexingStatus && <p className="vault-voice-status" role="status">{indexingStatus}</p>}
    {error && <p className="connection-error" role="alert">{error}</p>}
    <div className="vault-list-heading"><h3>محتويات الخزنة</h3><span>{filtered.length} عنصر</span></div>
    {filtered.length === 0 ? <EmptyVault query={query}/> : <div className="vault-items">
      {filtered.map(item=>{const Icon=iconFor(item.kind);return <article className="vault-item" key={item.id}>
        <button className="vault-item-main" onClick={()=>item.kind==="note"||item.kind==="code"?setEditing(item):openPreview(item)}>
          <Icon size={22}/><span><strong>{item.title}</strong><small>{item.pinned ? "مثبتة · " : ""}{labelFor(item.kind)} · {new Date(item.createdAt).toLocaleDateString("ar")}{item.size ? ` · ${(item.size/1024/1024).toFixed(2)} MB` : ""}</small></span>
        </button>
        {item.kind === "note" && <button className={"plain-icon" + (item.pinned ? " vault-pin-active" : "")} aria-label={item.pinned ? "إلغاء تثبيت الملاحظة" : "تثبيت الملاحظة"} title={item.pinned ? "إلغاء التثبيت" : "تثبيت الملاحظة"} onClick={()=>togglePinned(item)}><Pin size={18}/></button>}
        <button className="plain-icon" aria-label="تنزيل" onClick={()=>downloadItem(item)}><Download size={18}/></button>
        <button className="plain-icon delete" aria-label="حذف" onClick={()=>removeItem(item)}><Trash2 size={18}/></button>
      </article>;})}
    </div>}
    {editing && <div className="vault-modal-backdrop" onClick={()=>setEditing(null)}><section className="vault-modal" onClick={e=>e.stopPropagation()}>
      <header><input aria-label="عنوان العنصر" value={editing.title} onChange={e=>setEditing({...editing,title:e.target.value})}/><button className="plain-icon" onClick={()=>setEditing(null)}><X/></button></header>
      <textarea className="vault-edit-content" dir={editing.kind==="code"?"ltr":"rtl"} value={editing.content || ""} onChange={e=>setEditing({...editing,content:e.target.value})}/><button className="primary-button" onClick={async()=>{const ok=await saveItem(editing);if(ok)setEditing(null);}}><Save size={17}/> حفظ التعديلات</button>
      <button className="primary-button" onClick={()=>downloadItem(editing)}><Download size={17}/> تنزيل نسخة</button>
    </section></div>}
    {preview && <div className="vault-modal-backdrop" onClick={closePreview}><section className="vault-modal vault-preview-modal" onClick={e=>e.stopPropagation()}>
      <header><strong>{preview.item.title}</strong><button className="plain-icon" onClick={closePreview} aria-label="إغلاق المعاينة"><X/></button></header>
      <div className="vault-preview-stage">
        {preview.item.kind === "image" && <img src={preview.url} alt={preview.item.title}/>}
        {preview.item.kind === "audio" && <audio src={preview.url} controls preload="metadata"/>}
        {preview.item.kind === "video" && <video src={preview.url} controls playsInline preload="metadata"/>}
        {preview.item.mime === "application/pdf" && <iframe src={preview.url} title={preview.item.title}/>}
        {preview.item.kind === "file" && preview.item.mime !== "application/pdf" && <p>لا تتوفر معاينة لهذا النوع من الملفات داخل التطبيق حاليًا. يمكنك تنزيله وفتحه بالتطبيق المناسب.</p>}
      </div>
      <button className="primary-button" onClick={()=>downloadItem(preview.item)}><Download size={17}/> تنزيل الملف الأصلي</button>
    </section></div>}
    <p className="privacy-note">الحفظ في هذه المرحلة محلي على الجهاز، وليس مزامنة سحابية أو نسخة احتياطية تلقائية.</p>
  </section>;
}

function EmptyVault({query}) {
  return <div className="empty-state">{query ? "لا توجد نتائج مطابقة في الخزنة." : "الخزنة فارغة حاليًا. ابدأ بإضافة ملف أو ملاحظة أو كود."}</div>;
}
