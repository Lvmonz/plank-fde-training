import type { Metadata } from "next";
import Link from "next/link";
import { Activity, Settings } from "lucide-react";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "WorkBot",
  description:
    "An enterprise AI workflow platform that automates repetitive operations, connects internal tools, and keeps team processes reliable at scale.",
  openGraph: {
    siteName: "WorkBot",
    type: "website",
    url: "/",
  },
};

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="text-base font-semibold tracking-tight text-foreground"
          >
            WorkBot
          </Link>
          <nav aria-label="Primary">
            <Button asChild variant="ghost" size="sm">
              <Link href="/settings">Settings</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-8 px-4 py-16 text-center sm:px-6 sm:py-24">
        <div className="space-y-4">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">
            WorkBot
          </h1>
          <p className="mx-auto max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            An enterprise AI workflow platform that automates repetitive
            operations, connects internal tools, and keeps team processes
            reliable at scale.
          </p>
        </div>

        <div className="flex w-full max-w-xs flex-col items-stretch justify-center gap-3 sm:max-w-none sm:flex-row sm:items-center">
          <Button asChild size="lg" className="w-full sm:w-auto">
            <Link href="/settings">
              <Settings />
              Settings
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="w-full sm:w-auto"
          >
            <Link
              href="/api/health"
              target="_blank"
              rel="noopener noreferrer"
              prefetch={false}
            >
              <Activity />
              Health Check
            </Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
