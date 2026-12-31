import test from "node:test";
import assert from "node:assert/strict";
import { DOCUMENT_INDEX_LIMITS, extractDocumentText, getDocumentType } from "../src/vault-indexer.js";

test("detects PDF and DOCX files by extension and MIME type", () => {
  assert.equal(getDocumentType({ name: "report.PDF", type: "" }), "pdf");
  assert.equal(getDocumentType({ name: "notes.docx", type: "" }), "docx");
  assert.equal(getDocumentType({ name: "word-file.bin", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), "docx");
  assert.equal(getDocumentType({ name: "photo.png", type: "image/png" }), null);
});

test("keeps document indexing within explicit mobile limits", () => {
  assert.equal(DOCUMENT_INDEX_LIMITS.maxBytes, 12 * 1024 * 1024);
  assert.equal(DOCUMENT_INDEX_LIMITS.maxPdfPages, 120);
  assert.equal(DOCUMENT_INDEX_LIMITS.maxCharacters, 350_000);
});

test("does not try to parse unsupported files", async () => {
  const result = await extractDocumentText({ name: "photo.png", type: "image/png", size: 100, arrayBuffer: async () => new ArrayBuffer(0) });
  assert.deepEqual(result, { text: "", warning: "" });
});

test("skips oversized PDF extraction but leaves the original file intact", async () => {
  let readCalled = false;
  const result = await extractDocumentText({
    name: "large.pdf",
    type: "application/pdf",
    size: DOCUMENT_INDEX_LIMITS.maxBytes + 1,
    arrayBuffer: async () => { readCalled = true; return new ArrayBuffer(0); }
  });
  assert.equal(result.text, "");
  assert.match(result.warning, /12 ميجابايت/);
  assert.equal(readCalled, false);
});
