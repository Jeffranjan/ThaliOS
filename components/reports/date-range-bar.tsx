"use client";

import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  datePresetLabels,
  datePresets,
  formatShortBusinessDate,
  presetRange,
  validateDateBounds,
  type DatePreset,
} from "@/lib/reports/date-range";

export type DateSelection = {
  preset: DatePreset;
  startDate?: string;
  endDate?: string;
};

export function isValidSelection(selection: DateSelection): boolean {
  if (!selection.startDate && !selection.endDate) return true;
  if (!selection.startDate || !selection.endDate) return false;
  return validateDateBounds(selection.startDate, selection.endDate);
}

export function DateRangeBar({
  selection,
  displayRange,
  timezone,
  refreshing,
  onChange,
  onRefresh,
}: {
  selection: DateSelection;
  displayRange?: { startDate: string; endDate: string };
  timezone: string;
  refreshing: boolean;
  onChange: (next: DateSelection) => void;
  onRefresh: () => void;
}) {
  const startDate = selection.startDate ?? displayRange?.startDate ?? "";
  const endDate = selection.endDate ?? displayRange?.endDate ?? "";
  const valid = isValidSelection(selection);

  function pickPreset(preset: DatePreset) {
    if (preset === "custom") {
      onChange({ preset: "custom", startDate, endDate });
      return;
    }
    const range = presetRange(preset, timezone);
    onChange({ preset, ...range });
  }

  return (
    <section
      aria-label="Reporting date range"
      className="space-y-3 rounded-xl border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="Date presets"
        >
          {datePresets
            .filter((item) => item !== "custom")
            .map((preset) => (
              <Button
                key={preset}
                type="button"
                size="sm"
                variant={selection.preset === preset ? "default" : "outline"}
                aria-pressed={selection.preset === preset}
                onClick={() => pickPreset(preset)}
              >
                {datePresetLabels[preset]}
              </Button>
            ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{timezone}</Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RefreshCw
              aria-hidden="true"
              className={refreshing ? "animate-spin" : undefined}
            />
            {refreshing ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-medium">
          From date
          <Input
            type="date"
            value={startDate}
            onChange={(event) =>
              onChange({
                preset: "custom",
                startDate: event.target.value,
                endDate,
              })
            }
          />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          To date
          <Input
            type="date"
            value={endDate}
            onChange={(event) =>
              onChange({
                preset: "custom",
                startDate,
                endDate: event.target.value,
              })
            }
          />
        </label>
        <p className="pb-2 text-xs text-muted-foreground">
          {!valid
            ? "Enter a valid range (start on or before end, max 366 days)."
            : startDate && endDate
              ? `Showing ${formatShortBusinessDate(startDate)} – ${formatShortBusinessDate(endDate)}`
              : "Loading business date…"}
        </p>
      </div>
    </section>
  );
}
