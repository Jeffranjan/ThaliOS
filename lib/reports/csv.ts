const formulaPrefix = /^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\n]/u;

export function sanitizeCsvText(value: string | null | undefined): string {
  if (!value) return "";
  const normalized = value.replace(/\r\n?/g, "\n").replace(/\u0000/g, "");
  const safe = formulaPrefix.test(normalized) ? "'" + normalized : normalized;
  if (/[",;\n\t]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function formatCsvInr(paise: number): string {
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

type CsvCell = string | number | { paise: number };
export const csvInr = (paise: number): CsvCell => ({ paise });

export function buildCsv(headers: string[], rows: CsvCell[][]): string {
  const encodeRow = (cells: CsvCell[]) =>
    cells
      .map((cell) => {
        if (typeof cell === "number") return String(cell);
        if (typeof cell === "object") return formatCsvInr(cell.paise);
        return sanitizeCsvText(cell);
      })
      .join(",");
  return (
    "\uFEFF" +
    [encodeRow(headers), ...rows.map(encodeRow)].join("\r\n") +
    "\r\n"
  );
}

export function csvFilename(
  reportType: string,
  startDate: string,
  endDate: string,
): string {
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
