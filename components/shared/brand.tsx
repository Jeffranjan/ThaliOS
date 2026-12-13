import { Utensils } from "lucide-react";

export function Brand() {
  return (
    <span className="flex items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
        <Utensils aria-hidden="true" className="size-5" />
      </span>
      <span className="text-xl font-semibold tracking-tight">ThaliOS</span>
    </span>
  );
}
