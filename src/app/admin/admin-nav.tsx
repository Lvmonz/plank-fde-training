"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, LayoutDashboard, LayoutGrid, Settings } from "lucide-react";

import { cn } from "@/lib/utils";

export const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "Overview", icon: "overview" },
  { href: "/dashboards", label: "Dashboards", icon: "dashboards" },
  { href: "/admin/assistant", label: "Assistant", icon: "assistant" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
] as const;

type AdminNavIcon = (typeof ADMIN_NAV_ITEMS)[number]["icon"];

function renderNavIcon(icon: AdminNavIcon) {
  switch (icon) {
    case "overview":
      return <LayoutGrid aria-hidden="true" className="size-4 shrink-0" />;
    case "dashboards":
      return <LayoutDashboard aria-hidden="true" className="size-4 shrink-0" />;
    case "assistant":
      return <Bot aria-hidden="true" className="size-4 shrink-0" />;
    case "settings":
      return <Settings aria-hidden="true" className="size-4 shrink-0" />;
  }
}

export function isAdminNavItemActive(
  pathname: string | null | undefined,
  href: string,
): boolean {
  if (!pathname) {
    return false;
  }

  if (href === "/admin") {
    return pathname === "/admin";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

export interface AdminNavListProps {
  activePathname?: string | null;
}

export function AdminNavList({ activePathname }: AdminNavListProps) {
  return (
    <nav
      aria-label="Admin sections"
      className="flex flex-wrap items-center gap-1.5 md:flex-col md:items-stretch"
    >
      {ADMIN_NAV_ITEMS.map((item) => {
        const isActive = isAdminNavItemActive(activePathname, item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 md:w-full",
              isActive
                ? "bg-sidebar-primary font-medium text-sidebar-primary-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            {renderNavIcon(item.icon)}
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminNav() {
  const pathname = usePathname();

  return <AdminNavList activePathname={pathname} />;
}
