import test from "node:test";
import assert from "node:assert/strict";
import { normalizeVaultText, searchVaultItems } from "../src/vault-search.js";

test("normalizes Arabic diacritics and alef variants", () => {
  assert.equal(normalizeVaultText("إِدارةُ المَلَفّات"), "اداره الملفات");
});

test("ranks title matches above body-only matches", () => {
  const items = [
    { id: "body", title: "ملاحظة عامة", content: "مشروع رفيقك الخارق", createdAt: "2026-01-01" },
    { id: "title", title: "مشروع رفيقك الخارق", content: "تفاصيل", createdAt: "2025-01-01" }
  ];
  assert.equal(searchVaultItems(items, "رفيقك الخارق")[0].id, "title");
});

test("returns pinned items first when query is empty", () => {
  const items = [
    { id: "old", title: "قديم", createdAt: "2025-01-01" },
    { id: "pin", title: "مثبت", pinned: true, createdAt: "2024-01-01" }
  ];
  assert.equal(searchVaultItems(items, "")[0].id, "pin");
});
