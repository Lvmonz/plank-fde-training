import { Suspense } from "react";
import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { Shield } from "lucide-react";

import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

import { MemorySettingsContent } from "./memory-settings";

export async function generateMetadata(
  _props: PageProps<"/settings">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "Settings",
    description:
      "Review and manage long-term memories WorkBot has noted for your conversations.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      url: "/settings",
      images: parentOpenGraph?.images,
    },
  };
}

function MemorySettingsFallback() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 sm:px-5">
        <div className="space-y-1.5">
          <div className="h-4 w-32 animate-pulse rounded bg-muted" />
          <div className="h-3 w-56 animate-pulse rounded bg-muted" />
        </div>
        <div className="h-7 w-24 animate-pulse rounded-lg bg-muted" />
      </div>

      <Card className="gap-0 py-0">
        <CardHeader className="gap-2 border-b px-4 py-4 sm:px-6">
          <div className="h-5 w-28 animate-pulse rounded bg-muted" />
          <div className="h-3.5 w-64 animate-pulse rounded bg-muted" />
        </CardHeader>
        <CardContent className="space-y-4 px-4 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
            <div className="h-7 w-16 animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-7 w-16 animate-pulse rounded-lg bg-muted" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Memory Settings
            </h1>
            <p className="text-sm text-muted-foreground">
              Facts WorkBot remembers from your conversations. You can forget
              individual entries or clear everything at any time.
            </p>
          </div>

          <Button asChild variant="outline" size="sm" className="w-fit">
            <Link href="/admin/settings">
              <Shield />
              Admin Settings
            </Link>
          </Button>
        </header>

        <Suspense fallback={<MemorySettingsFallback />}>
          <MemorySettingsContent />
        </Suspense>
      </main>
    </div>
  );
}
