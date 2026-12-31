export const REPORT_STORAGE_KEY = "super_companion_report_inbox_v1";

export function normalizeReports(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== "object" || typeof item.body !== "string") return [];
    const source = typeof item.source === "string" && item.source.trim() ? item.source : "مصدر آخر";
    const title = typeof item.title === "string" && item.title.trim() ? item.title : "تقرير وارد من " + source;
    const status = item.status === "reviewed" ? "reviewed" : "new";
    const receivedAt = typeof item.receivedAt === "string" && !Number.isNaN(Date.parse(item.receivedAt))
      ? item.receivedAt
      : new Date(0).toISOString();
    return [{
      id: typeof item.id === "string" && item.id ? item.id : "legacy-report-" + index,
      source, title, body: item.body, status, receivedAt,
      origin: item.origin === "user_forwarded" ? item.origin : "user_forwarded"
    }];
  });
}

export function loadReports(storage = globalThis.localStorage) {
  try {
    if (!storage) return [];
    return normalizeReports(JSON.parse(storage.getItem(REPORT_STORAGE_KEY) || "[]"));
  } catch {
    return [];
  }
}

export function saveReports(reports, storage = globalThis.localStorage) {
  try {
    if (!storage) return false;
    storage.setItem(REPORT_STORAGE_KEY, JSON.stringify(normalizeReports(reports)));
    return true;
  } catch {
    return false;
  }
}

export function filterReports(reports, filter = "all", query = "") {
  const needle = String(query).trim().toLocaleLowerCase();
  return reports.filter(item => {
    const matchesFilter = filter === "all" || item.status === filter;
    const matchesQuery = !needle || [item.source, item.title, item.body]
      .some(value => String(value || "").toLocaleLowerCase().includes(needle));
    return matchesFilter && matchesQuery;
  });
}
