"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronUp,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Settings,
  UserRound,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import { catalogOptions } from "@/components/menu/menu-client";
import { orderListOptions } from "@/components/orders/order-client";
import { dashboardOptions } from "@/components/reports/report-client";
import { Brand } from "@/components/shared/brand";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { logout } from "@/lib/auth/actions";
import {
  canAccess,
  destinations,
  landingPage,
  type Destination,
} from "@/lib/auth/policy";
import type { Staff } from "@/lib/auth/session";
import {
  WorkspaceNavigationProvider,
  useWorkspaceNavigation,
} from "./workspace-navigation";
import { ThemeToggle } from "./theme-toggle";

const icons = {
  "/dashboard": LayoutDashboard,
  "/pos": ReceiptText,
  "/orders": ClipboardList,
  "/menu": Utensils,
  "/reports": BarChart3,
  "/settings": Settings,
};

function Navigation({ staff }: { staff: Staff }) {
  const pathname = usePathname();
  const router = useRouter();
  const queries = useQueryClient();
  const canNavigate = useWorkspaceNavigation();
  const logoutForm = useRef<HTMLFormElement>(null);
  const { setOpenMobile, isMobile } = useSidebar();
  const roleLabel = staff.role === "ADMIN" ? "Admin" : "Cashier";
  const initials = staff.fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const homeHref = landingPage(staff.role);
  function prefetchData(href: Destination) {
    if (href === pathname) return;
    if (href === "/pos") void queries.prefetchQuery(catalogOptions());
    if (href === "/orders")
      void queries.prefetchQuery(orderListOptions({ search: "", page: 1 }));
    if (href === "/dashboard" && staff.role === "ADMIN")
      void queries.prefetchQuery(dashboardOptions());
  }
  const submitLogout = () => {
    toast.info("Signing out…", { id: "auth-logout", duration: 1500 });
    logoutForm.current?.requestSubmit();
  };

  return (
    <Sidebar collapsible="icon" className="overflow-x-hidden">
      <SidebarHeader className="h-16 justify-center border-b border-sidebar-border px-4 py-0 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0">
        <Link
          href={homeHref}
          onNavigate={(event) => {
            if (!canNavigate(homeHref, () => router.push(homeHref)))
              event.preventDefault();
          }}
          className="flex w-fit items-center rounded-md group-data-[collapsible=icon]:justify-center [&>span>span:last-child]:group-data-[collapsible=icon]:hidden"
          aria-label="ThaliOS home"
        >
          <Brand />
        </Link>
      </SidebarHeader>
      <SidebarContent className="py-3">
        <SidebarGroup className="px-2.5 py-0 group-data-[collapsible=icon]:px-0">
          <nav aria-label="Main navigation">
            <SidebarMenu className="gap-1 group-data-[collapsible=icon]:items-center">
              {destinations
                .filter(({ href }) => canAccess(staff.role, href))
                .map(({ href, label }) => {
                  const Icon = icons[href];
                  const active =
                    pathname === href || pathname.startsWith(href + "/");
                  return (
                    <SidebarMenuItem key={href}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={label}
                        className="group/nav h-10 gap-3 rounded-lg px-3 text-sm font-medium transition-[color,background-color,transform] duration-150 ease-out hover:bg-accent hover:text-accent-foreground active:scale-[0.98] data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground data-[active=true]:hover:bg-sidebar-accent group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0! [&>svg]:size-[18px] [&>svg]:transition-transform [&>svg]:duration-150 group-hover/nav:[&>svg]:scale-105"
                      >
                        <Link
                          href={href}
                          aria-label={label}
                          aria-current={active ? "page" : undefined}
                          onMouseEnter={() => prefetchData(href)}
                          onFocus={() => prefetchData(href)}
                          onNavigate={(event) => {
                            if (
                              canNavigate(href, () => {
                                setOpenMobile(false);
                                router.push(href);
                              })
                            )
                              setOpenMobile(false);
                            else event.preventDefault();
                          }}
                        >
                          <Icon aria-hidden="true" />
                          <span className="truncate group-data-[collapsible=icon]:hidden">
                            {label}
                          </span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:p-2">
        <form ref={logoutForm} action={logout} hidden />
        <SidebarMenu className="group-data-[collapsible=icon]:items-center">
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  tooltip={`${staff.fullName} (${roleLabel})`}
                  aria-label="Account"
                  className="h-12 gap-3 rounded-lg px-2.5 group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0!"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                    {initials}
                  </span>
                  <span className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate text-sm font-medium">
                      {staff.fullName}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {roleLabel}
                    </span>
                  </span>
                  <ChevronUp
                    aria-hidden="true"
                    className="shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden"
                  />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side={isMobile ? "top" : "right"}
                align="end"
                className="w-56"
              >
                <DropdownMenuLabel className="truncate">
                  {staff.fullName}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link
                    href="/account"
                    onNavigate={(event) => {
                      if (
                        !canNavigate("/account", () => router.push("/account"))
                      )
                        event.preventDefault();
                    }}
                  >
                    <UserRound aria-hidden="true" /> My account
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    if (canNavigate("/login", submitLogout)) submitLogout();
                  }}
                >
                  <LogOut aria-hidden="true" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

export function AppShell({
  staff,
  children,
}: {
  staff: Staff;
  children: ReactNode;
}) {
  const pos = usePathname() === "/pos";
  return (
    <WorkspaceNavigationProvider>
      <SidebarProvider
        style={{ "--sidebar-width-icon": "4rem" } as CSSProperties}
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-background focus:p-4"
        >
          Skip to content
        </a>
        <Navigation staff={staff} />
        <SidebarInset
          id="main-content"
          tabIndex={-1}
          className="min-w-0 print:bg-white"
        >
          <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b bg-sidebar px-4 sm:px-6 print:hidden">
            <SidebarTrigger
              className="size-10"
              aria-label="Toggle navigation"
            />
            <span className="text-sm font-medium text-muted-foreground">
              ThaliOS workspace
            </span>
            <div className="ml-auto">
              <ThemeToggle />
            </div>
          </header>
          <div
            className={
              "mx-auto w-full px-4 py-8 sm:px-8 sm:py-10 print:m-0 print:max-w-none print:p-0 " +
              (pos ? "max-w-[100rem]" : "max-w-6xl")
            }
          >
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </WorkspaceNavigationProvider>
  );
}
