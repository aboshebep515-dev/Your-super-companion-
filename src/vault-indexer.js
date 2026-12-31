const MAX_DOCUMENT_BYTES = 12 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 350_000;
const MAX_PDF_PAGES = 120;

export const DOCUMENT_INDEX_LIMITS = Object.freeze({
  maxBytes: MAX_DOCUMENT_BYTES,
  maxCharacters: MAX_EXTRACTED_CHARS,
  maxPdfPages: MAX_PDF_PAGES
});

export function getDocumentType(file) {
  const name = String(file?.name || "").toLowerCase();
  const mime = String(file?.type || "").toLowerCase();
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".docx") || mime.includes("wordprocessingml")) return "docx";
  return null;
}

function normalizeText(value) {
  return String(value || "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS);
}

export async function extractDocumentText(file) {
  const type = getDocumentType(file);
  if (!type) return { text: "", warning: "" };
  if (file.size > MAX_DOCUMENT_BYTES) {
    return { text: "", warning: "تخطينا فهرسة المستند لأن حجمه أكبر من 12 ميجابايت؛ الملف محفوظ ويمكن تنزيله." };
  }

  try {
    if (type === "pdf") {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const worker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const data = new Uint8Array(await file.arrayBuffer());
      const pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
      const totalPages = pdf.numPages;
      const pageLimit = Math.min(totalPages, MAX_PDF_PAGES);
      const chunks = [];
      let charCount = 0;
      for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const pageText = content.items.map(item => item.str || "").join(" ");
        chunks.push(pageText);
        charCount += pageText.length;
        if (charCount >= MAX_EXTRACTED_CHARS) break;
      }
      const text = normalizeText(chunks.join("\n"));
      await pdf.destroy();
      const warning = !text
        ? "لم نعثر على نص قابل للاستخراج؛ قد يكون PDF عبارة عن صور ممسوحة ضوئيًا."
        : totalPages > MAX_PDF_PAGES
          ? "تمت فهرسة أول 120 صفحة فقط لتقليل استهلاك ذاكرة الهاتف."
          : charCount > MAX_EXTRACTED_CHARS
            ? "تم إيقاف الفهرسة عند حد النص المسموح لتقليل استهلاك الذاكرة."
            : "";
      return { text, warning };
    }

    const mammothModule = await import("mammoth/mammoth.browser");
    const mammoth = mammothModule.default || mammothModule;
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return { text: normalizeText(result.value), warning: "" };
  } catch {
    return { text: "", warning: "تعذرت فهرسة محتوى المستند، لكن الملف نفسه محفوظ ويمكن تنزيله." };
  }
}
