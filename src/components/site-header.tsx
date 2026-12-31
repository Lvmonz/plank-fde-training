import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface SiteHeaderProps {
  fullWidth?: boolean;
  showAdminBadge?: boolean;
}

export function SiteHeader({
  fullWidth = false,
  showAdminBadge = false,
}: SiteHeaderProps = {}) {
  return (
    <header className="border-b border-border bg-background">
      <div
        className={cn(
          "flex min-h-14 w-full flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-4 py-2 sm:h-14 sm:flex-nowrap sm:gap-4 sm:px-6 sm:py-0",
          !fullWidth && "mx-auto max-w-4xl",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            className="text-base font-semibold tracking-tight text-foreground"
          >
            WorkBot
          </Link>
          {showAdminBadge ? (
            <Badge variant="secondary" className="border-border">
              Admin
            </Badge>
          ) : null}
        </div>
        <nav
          aria-label="Primary"
          className="flex flex-wrap items-center gap-1 sm:shrink-0"
        >
          <Button asChild variant="ghost" size="sm">
            <Link href="/chat">Chat</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboards">Dashboards</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/requests">Requests</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/policies">Policies</Link>
          </Button>
          <Button
            asChild
            variant={showAdminBadge ? "secondary" : "ghost"}
            size="sm"
          >
            <Link href={showAdminBadge ? "/admin/settings" : "/settings"}>
              Settings
            </Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}
