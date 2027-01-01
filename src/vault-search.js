const ARABIC_MARKS = /[\\u0610-\\u061A\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]/g;

export function normalizeVaultText(value) {
  return String(value || "")
    .toLocaleLowerCase()
    .replace(ARABIC_MARKS, "")
    .replace(/ـ/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/[ًٌٍَُِّْ]/g, "")
    .replace(/[^\\p{L}\\p{N}]+/gu, " ")
    .trim()
    .replace(/\\s+/g, " ");
}

export function searchVaultItems(items, query) {
  const normalizedQuery = normalizeVaultText(query);
  if (!normalizedQuery) {
    return [...items].sort((a, b) =>
      Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );
  }
  const terms = [...new Set(normalizedQuery.split(" ").filter(term => term.length > 1))];
  return items.map(item => {
    const title = normalizeVaultText(item.title);
    const content = normalizeVaultText([
      item.content, item.textContent, item.mime, item.kind
    ].join(" "));
    const combined = title + " " + content;
    const matched = terms.filter(term => combined.includes(term));
    const score = matched.length * 10 +
      terms.reduce((sum, term) => sum + (title.includes(term) ? 8 : 0), 0) +
      (title === normalizedQuery ? 30 : 0) +
      (title.includes(normalizedQuery) ? 12 : 0);
    return { item, score, coverage: terms.length ? matched.length / terms.length : 0 };
  }).filter(result => result.score > 0)
    .sort((a, b) =>
      b.score - a.score ||
      Number(Boolean(b.item.pinned)) - Number(Boolean(a.item.pinned)) ||
      String(b.item.createdAt || "").localeCompare(String(a.item.createdAt || ""))
    ).map(result => result.item);
}
