// Sketch Order — ATOM07 central CSV export safety.
//
// ONE builder for every CSV exporter (admin orders/coupons/
// analytics/customers/audit, portal orders/customers): UTF-8 BOM
// so Excel renders Arabic, RFC 4180 quoting (quote fields holding
// comma/quote/CR/LF or edge whitespace, double internal quotes),
// CRLF line endings, and spreadsheet formula-injection
// neutralization — a cell whose first non-whitespace/control
// character is = + - @ | % (tab/CR-prefixed formulas included,
// e.g. "\t=cmd", "  @SUM(...)") is prefixed with a single quote
// so Excel/Sheets render it as text, never execute it. Finite
// numbers pass through unquoted and unprefixed: a typed number
// cannot be a formula string, and -5 must stay numeric.

export const CSV_BOM = '\uFEFF';

export type CsvValue = string | number | null | undefined;

export function csvCell(value: CsvValue): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[\s\u0000-\u001f]*[=+\-@|%]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text) || /^\s|\s$/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Build a CSV string with UTF-8 BOM + CRLF line endings. */
export function buildCsv(headers: string[], rows: CsvValue[][]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  return CSV_BOM + lines.join('\r\n') + '\r\n';
}
