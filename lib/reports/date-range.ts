import { z } from "zod";

export const maxReportDays = 366;

export const datePresets = [
  "today",
  "yesterday",
  "last7",
  "last30",
  "thisMonth",
  "lastMonth",
  "custom",
] as const;

export type DatePreset = (typeof datePresets)[number];

export const datePresetLabels: Record<DatePreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  last7: "Last 7 days",
  last30: "Last 30 days",
  thisMonth: "This month",
  lastMonth: "Last month",
  custom: "Custom range",
};

export const bucketModes = ["hour", "day", "month"] as const;
export type BucketMode = (typeof bucketModes)[number];

export const isoDateSchema = z.iso
  .date()
  .refine((value) => !value.startsWith("0000-"), "Enter a valid date.");

export function businessToday(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    calendar: "gregory",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + delta));
  return utc.toISOString().slice(0, 10);
}

export function daysBetweenInclusive(
  startDate: string,
  endDate: string,
): number {
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
}

export function presetRange(
  preset: Exclude<DatePreset, "custom">,
  timeZone: string,
  now = new Date(),
): { startDate: string; endDate: string } {
  const today = businessToday(timeZone, now);
  if (preset === "today") return { startDate: today, endDate: today };
  if (preset === "yesterday") {
    const y = addDays(today, -1);
    return { startDate: y, endDate: y };
  }
  if (preset === "last7")
    return { startDate: addDays(today, -6), endDate: today };
  if (preset === "last30")
    return { startDate: addDays(today, -29), endDate: today };
  const [year, month] = today.split("-").map(Number);
  if (preset === "thisMonth") {
    return {
      startDate: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`,
      endDate: today,
    };
  }
  // lastMonth
  const prevMonthDate = new Date(Date.UTC(year, month - 2, 1));
  const lastDayDate = new Date(Date.UTC(year, month - 1, 0));
  return {
    startDate: prevMonthDate.toISOString().slice(0, 10),
    endDate: lastDayDate.toISOString().slice(0, 10),
  };
}

export function previousEquivalentRange(
  startDate: string,
  endDate: string,
): { startDate: string; endDate: string } {
  const span = daysBetweenInclusive(startDate, endDate);
  const prevEnd = addDays(startDate, -1);
  const prevStart = addDays(prevEnd, -(span - 1));
  return { startDate: prevStart, endDate: prevEnd };
}

export function resolveBucketMode(
  startDate: string,
  endDate: string,
): BucketMode {
  const span = daysBetweenInclusive(startDate, endDate);
  if (span === 1) return "hour";
  if (span <= 62) return "day";
  return "month";
}

export function generateTrendBuckets(
  startDate: string,
  endDate: string,
): Array<{ key: string; label: string }> {
  const mode = resolveBucketMode(startDate, endDate);
  if (mode === "hour") {
    return Array.from({ length: 24 }, (_, hour) => {
      const hh = String(hour).padStart(2, "0");
      const label =
        hour === 0
          ? "12 AM"
          : hour < 12
            ? `${hour} AM`
            : hour === 12
              ? "12 PM"
              : `${hour - 12} PM`;
      return { key: hh, label };
    });
  }
  if (mode === "day") {
    const span = daysBetweenInclusive(startDate, endDate);
    return Array.from({ length: span }, (_, idx) => {
      const key = addDays(startDate, idx);
      const [y, m, d] = key.split("-").map(Number);
      const label = new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(y, m - 1, d)));
      return { key, label };
    });
  }
  // month
  const buckets: Array<{ key: string; label: string }> = [];
  const startMonth = startDate.slice(0, 7);
  const endMonth = endDate.slice(0, 7);
  let [y, m] = startMonth.split("-").map(Number);
  while (
    `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}` <= endMonth
  ) {
    const key = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat("en-IN", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(y, m - 1, 1)));
    buckets.push({ key, label });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return buckets;
}

export function validateDateBounds(
  startDate: string,
  endDate: string,
): boolean {
  if (startDate > endDate) return false;
  return daysBetweenInclusive(startDate, endDate) <= maxReportDays;
}

export function formatShortBusinessDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
