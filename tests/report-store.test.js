import test from "node:test";
import assert from "node:assert/strict";
import { filterReports, loadReports, normalizeReports, REPORT_STORAGE_KEY, saveReports } from "../src/report-store.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
    values
  };
}

test("normalizes malformed and legacy report records safely", () => {
  const reports = normalizeReports([
    null,
    { body: "تقرير قديم" },
    { id: "2", source: 17, title: null, body: "نص", status: "unexpected", receivedAt: "bad-date" },
    { body: 42 }
  ]);
  assert.equal(reports.length, 2);
  assert.equal(reports[0].source, "مصدر آخر");
  assert.equal(reports[0].status, "new");
  assert.equal(reports[1].receivedAt, new Date(0).toISOString());
});

test("loads saved reports from the existing storage key", () => {
  const storage = memoryStorage({
    [REPORT_STORAGE_KEY]: JSON.stringify([{ id: "a", source: "Claude", title: "فحص", body: "نجح", status: "reviewed" }])
  });
  assert.equal(loadReports(storage)[0].status, "reviewed");
});

test("returns an empty list when storage contains invalid JSON", () => {
  assert.deepEqual(loadReports(memoryStorage({ [REPORT_STORAGE_KEY]: "{" })), []);
});

test("does not report a successful save when storage is unavailable", () => {
  const storage = { setItem() { throw new Error("quota"); } };
  assert.equal(saveReports([{ body: "x" }], storage), false);
});

test("persists normalized records", () => {
  const storage = memoryStorage();
  assert.equal(saveReports([{ body: "تقرير" }], storage), true);
  const saved = JSON.parse(storage.getItem(REPORT_STORAGE_KEY));
  assert.equal(saved[0].body, "تقرير");
  assert.equal(saved[0].status, "new");
});

test("filters reports by status and case-insensitive text", () => {
  const reports = normalizeReports([
    { id: "1", source: "Claude", title: "Build", body: "APK passed", status: "new" },
    { id: "2", source: "Gemini", title: "Review", body: "Need changes", status: "reviewed" }
  ]);
  assert.equal(filterReports(reports, "new", "apk").length, 1);
  assert.equal(filterReports(reports, "reviewed", "apk").length, 0);
  assert.equal(filterReports(reports, "all", "GEMINI").length, 1);
});
