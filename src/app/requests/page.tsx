import { Suspense } from "react";
import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";

import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";

import { RequestsList } from "./requests-list";

export async function generateMetadata(
  _props: PageProps<"/requests">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "Requests",
    description:
      "Track and manage internal workflow requests across teams in WorkBot.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      url: "/requests",
      images: parentOpenGraph?.images,
    },
  };
}

function RequestsListFallback() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="mr-1 h-4 w-12 animate-pulse rounded bg-muted" />
          {[0, 1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="h-6 w-16 animate-pulse rounded-md bg-muted"
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="mr-1 h-4 w-12 animate-pulse rounded bg-muted" />
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-6 w-16 animate-pulse rounded-md bg-muted"
            />
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border bg-muted/50 px-4 py-3 sm:px-5">
          <div className="h-4 w-48 animate-pulse rounded bg-muted" />
        </div>
        <div className="divide-y divide-border">
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5"
            >
              <div className="h-4 w-56 max-w-full animate-pulse rounded bg-muted" />
              <div className="h-5 w-16 shrink-0 animate-pulse rounded-4xl bg-muted" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function RequestsPage(props: PageProps<"/requests">) {
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-4 py-7 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Requests
            </h1>
            <p className="text-sm text-muted-foreground">
              Track and manage internal workflow requests across teams.
            </p>
          </div>

          <Button asChild className="w-fit">
            <Link href="/requests/new">
              <Plus />
              New Request
            </Link>
          </Button>
        </div>

        <Suspense fallback={<RequestsListFallback />}>
          <RequestsList searchParams={props.searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
