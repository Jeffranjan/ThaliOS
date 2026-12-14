import { Suspense } from "react";
import { Construction } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { destinations, type Destination } from "@/lib/auth/policy";
import { requirePageAccess } from "@/lib/auth/session";

async function AuthorizedModule({ destination }: { destination: Destination }) {
  const staff = await requirePageAccess(destination);
  const title = destinations.find(({ href }) => href === destination)?.label;
  const dashboard = destination === "/dashboard";

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {title}
        </h1>
        {dashboard && (
          <p className="text-muted-foreground">Welcome, {staff.fullName}.</p>
        )}
      </div>
      <Card>
        <CardContent className="flex flex-col items-start gap-4 py-3 sm:flex-row sm:gap-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
            <Construction className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-2">
            <Badge variant="secondary">Coming in a later phase</Badge>
            <p className="text-sm text-muted-foreground">
              {dashboard
                ? "Sales and order summaries will appear here once those modules are available."
                : "This module is not available in the foundation release."}
            </p>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

export function ModulePage({ destination }: { destination: Destination }) {
  return (
    <Suspense fallback={null}>
      <AuthorizedModule destination={destination} />
    </Suspense>
  );
}
