/** Escape summary markup and URL autolinks without escaping prose periods. */
export function escapeMarkdownSummary(text) {
  // GitHub treats asterisks inside names and formulas as emphasis delimiters.
  return String(text).replace(/[\r\n]+/g, " ").replace(/([\\`[\]()<>:])/g, "\\$1").replace(/(?<=[\p{L}\p{N}])\*(?=[\p{L}\p{N}])/gu, "\\*").replace(/\b(www)\./gi, "$1\\.");
}
