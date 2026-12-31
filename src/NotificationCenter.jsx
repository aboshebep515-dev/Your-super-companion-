import { useCallback, useEffect, useState } from "react";
import { Bell, ShieldCheck, RefreshCw, Settings, Trash2, Smartphone } from "lucide-react";
import { LocalNotificationBridge } from "@super-companion/local-notification-bridge";

export default function NotificationCenter() {
  const [nativeAndroid, setNativeAndroid] = useState(false);
  const [granted, setGranted] = useState(false);
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!nativeAndroid) return;
    setBusy(true);
    try {
      const access = await LocalNotificationBridge.hasAccess();
      setGranted(Boolean(access.granted));
      if (access.granted) {
        const result = await LocalNotificationBridge.getRecent();
        setItems(Array.isArray(result.notifications) ? result.notifications : []);
      } else {
        setItems([]);
      }
      setError("");
    } catch {
      setError("تعذر قراءة حالة إذن الإشعارات على هذا الجهاز.");
    } finally {
      setBusy(false);
    }
  }, [nativeAndroid]);

  useEffect(() => {
    const isNative = Boolean(window.Capacitor?.isNativePlatform?.() && window.Capacitor?.getPlatform?.() === "android");
    setNativeAndroid(isNative);
  }, []);

  useEffect(() => {
    if (nativeAndroid) refresh();
  }, [nativeAndroid, refresh]);

  async function clearRecent() {\n    try {\n      await LocalNotificationBridge.clearRecent();\n      setItems([]);\n      setError("");\n    } catch {\n      setError("تعذر مسح الإشعارات المحفوظة مؤقتًا.");\n    }\n  }\n\n  async function requestAccess() {
    try {
      await LocalNotificationBridge.openSettings();
      setError("فعّل إذن «رفيقك الخارق» من القائمة، ثم ارجع واضغط تحديث الحالة.");
    } catch {
      setError("لم نتمكن من فتح إعدادات الإشعارات. افتح إعدادات الهاتف ثم وصول الإشعارات يدويًا.");
    }
  }

  return (
    <section className="panel notification-center" dir="rtl">
      <h2 className="section-title">إشعارات الهاتف</h2>
      <div className="report-security-note">
        <ShieldCheck size={19}/>
        <span>القراءة محلية على الهاتف فقط. لا تُرفع الإشعارات إلى خادم ولا تُرسل منها ردود. قد تحتوي الإشعارات على معلومات خاصة؛ فعّل الإذن فقط إذا كنت موافقًا.</span>
      </div>

      {!nativeAndroid ? (
        <div className="empty-state">
          <Smartphone size={24}/>
          <p>قراءة إشعارات Android متاحة داخل نسخة التطبيق المثبتة على الهاتف فقط، وليست داخل معاينة المتصفح.</p>
        </div>
      ) : (
        <>
          <div className="notification-access-card">
            <div>
              <strong>{granted ? "إذن الوصول مفعّل" : "إذن الوصول غير مفعّل"}</strong>
              <small>{granted ? "يمكن للتطبيق استقبال الإشعارات الجديدة محليًا." : "لن يقرأ التطبيق أي إشعارات قبل موافقتك من إعدادات Android."}</small>
            </div>
            <span className={granted ? "notification-state on" : "notification-state"}>{granted ? "مفعّل" : "متوقف"}</span>
          </div>
          <button className="primary-button" onClick={requestAccess}><Settings size={18}/> فتح إعدادات إذن الإشعارات</button>
          <button className="secondary-button" onClick={refresh} disabled={busy}><RefreshCw size={17}/> {busy ? "جارٍ التحديث..." : "تحديث الحالة والإشعارات"}</button>
          {error && <p className="connection-error" role="alert">{error}</p>}
          <div className="vault-list-heading"><h3><Bell size={17}/> الإشعارات الحديثة</h3><span>{items.length} محفوظة مؤقتًا</span></div>\n          {items.length > 0 && <button className="secondary-button" onClick={clearRecent}><Trash2 size={17}/> مسح الإشعارات من الذاكرة المؤقتة</button>}
          {!granted && <div className="empty-state">فعّل الإذن أولًا، ثم ارجع إلى التطبيق.</div>}
          {granted && items.length === 0 && <div className="empty-state">لا توجد إشعارات جديدة ملتقطة منذ تفعيل الخدمة.</div>}
          {items.map((item, index) => (
            <article className="notification-item" key={item.packageName + "-" + item.postedAt + "-" + index}>
              <small>{item.packageName}</small>
              <strong>{item.title || "إشعار"}</strong>
              <p>{item.text}</p>
              <time>{new Date(item.postedAt).toLocaleString("ar-EG")}</time>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
