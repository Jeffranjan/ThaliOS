export type Role = "ADMIN" | "CASHIER";

export const destinations = [
  { href: "/dashboard", label: "Dashboard", roles: ["ADMIN"] },
  { href: "/pos", label: "Point of Sale", roles: ["ADMIN", "CASHIER"] },
  { href: "/orders", label: "Orders", roles: ["ADMIN", "CASHIER"] },
  { href: "/menu", label: "Menu", roles: ["ADMIN"] },
  { href: "/reports", label: "Sales & Reports", roles: ["ADMIN"] },
  { href: "/settings", label: "Settings", roles: ["ADMIN"] },
] as const satisfies ReadonlyArray<{
  href: string;
  label: string;
  roles: readonly Role[];
}>;

export type Destination = (typeof destinations)[number]["href"];

export function landingPage(role: Role): Destination {
  return role === "ADMIN" ? "/dashboard" : "/pos";
}

export function canAccess(role: Role, destination: Destination): boolean {
  const entry = destinations.find(({ href }) => href === destination);
  return entry?.roles.some((allowed) => allowed === role) ?? false;
}
