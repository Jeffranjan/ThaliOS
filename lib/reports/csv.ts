const formulaPrefixes = new Set(["=", "+", "-", "@", "\t", "\r"]);

export function sanitizeCsvText(value: string | null | undefined): string {
  if (!value) return "";
  const normalized = value.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const safe = formulaPrefixes.has(normalized[0]) ? "'" + normalized : normalized;
  if (/[",\n]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function formatCsvInr(paise: number): string {
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

export function buildCsv(headers: string[], rows: Array<Array<string | number>>): string {
  const encodeRow = (cells: Array<string | number>) =>
    cells.map((cell) => typeof cell === "number" ? String(cell) : sanitizeCsvText(cell)).join(",");
  return "\uFEFF" + [encodeRow(headers), ...rows.map(encodeRow)].join("\r\n") + "\r\n";
}

export function csvFilename(reportType: string, startDate: string, endDate: string): string {
  const names: Record<string, string> = {
    daily: "daily-sales",
    items: "item-sales",
    categories: "category-sales",
    payments: "payment-collections",
    taxes: "tax-summary",
    cancellations: "cancellation-summary",
  };
  const slug = names[reportType] ?? "report";
  return `thalios-${slug}-${startDate}-to-${endDate}.csv`;
}
