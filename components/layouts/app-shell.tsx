"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, ChevronUp, ClipboardList, LayoutDashboard, LogOut, ReceiptText, Settings, UserRound, Utensils } from "lucide-react";
import { Brand } from "@/components/shared/brand";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { logout } from "@/lib/auth/actions";
import { canAccess, destinations, landingPage } from "@/lib/auth/policy";
import type { Staff } from "@/lib/auth/session";
import { WorkspaceNavigationProvider, useWorkspaceNavigation } from "./workspace-navigation";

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
  const canNavigate = useWorkspaceNavigation();
  const logoutForm = useRef<HTMLFormElement>(null);
  const { setOpenMobile, isMobile } = useSidebar();
  const roleLabel = staff.role === "ADMIN" ? "Admin" : "Cashier";
  const initials = staff.fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border p-4 group-data-[collapsible=icon]:px-2">
        <Link href={landingPage(staff.role)} onNavigate={(event) => { if (!canNavigate(landingPage(staff.role))) event.preventDefault(); }} className="w-fit rounded-md [&>span>span:last-child]:group-data-[collapsible=icon]:hidden" aria-label="ThaliOS home"><Brand /></Link>
      </SidebarHeader>
      <SidebarContent className="py-3">
        <SidebarGroup>
          <nav aria-label="Main navigation">
            <SidebarMenu>
              {destinations.filter(({ href }) => canAccess(staff.role, href)).map(({ href, label }) => {
                const Icon = icons[href];
                const active = pathname === href || pathname.startsWith(href + "/");
                return (
                  <SidebarMenuItem key={href}>
                    <SidebarMenuButton asChild size="lg" isActive={active} tooltip={label}>
                      <Link href={href} aria-current={active ? "page" : undefined} onNavigate={(event) => {
                        if (canNavigate(href)) setOpenMobile(false);
                        else event.preventDefault();
                      }}>
                        <Icon aria-hidden="true" /><span>{label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-3">
        <form ref={logoutForm} action={logout} hidden />
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" tooltip="Account" aria-label="Account">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground group-data-[collapsible=icon]:size-6">{initials}</span>
                  <span className="grid flex-1 text-left leading-tight"><span className="truncate font-medium">{staff.fullName}</span><span className="text-xs text-muted-foreground">{roleLabel}</span></span>
                  <ChevronUp aria-hidden="true" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side={isMobile ? "top" : "right"} align="end" className="w-56">
                <DropdownMenuLabel className="truncate">{staff.fullName}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/account" onNavigate={(event) => { if (!canNavigate("/account")) event.preventDefault(); }}>
                    <UserRound aria-hidden="true" /> My account
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => { if (canNavigate("/login")) logoutForm.current?.requestSubmit(); }}>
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

export function AppShell({ staff, children }: { staff: Staff; children: ReactNode }) {
  const pos = usePathname() === "/pos";
  return (
    <WorkspaceNavigationProvider>
      <SidebarProvider>
        <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-background focus:p-4">Skip to content</a>
        <Navigation staff={staff} />
        <SidebarInset id="main-content" tabIndex={-1} className="min-w-0 print:bg-white">
          <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b bg-card px-4 sm:px-6 print:hidden">
            <SidebarTrigger className="size-10" aria-label="Toggle navigation" />
            <span className="text-sm font-medium text-muted-foreground">ThaliOS workspace</span>
          </header>
          <div className={"mx-auto w-full px-4 py-8 sm:px-8 sm:py-10 print:m-0 print:max-w-none print:p-0 " + (pos ? "max-w-[100rem]" : "max-w-6xl")}>{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </WorkspaceNavigationProvider>
  );
}
