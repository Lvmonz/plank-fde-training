import Link from "next/link";

import { Button } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="text-base font-semibold tracking-tight text-foreground"
        >
          WorkBot
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-1">
          <Button asChild variant="ghost" size="sm">
            <Link href="/requests">Requests</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/settings">Settings</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}
