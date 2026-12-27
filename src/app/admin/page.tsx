import { Suspense } from "react";
import type { Metadata, ResolvingMetadata } from "next";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { STATUSES } from "@/lib/request-model";

import { AdminOverviewContent } from "./admin-overview";

export async function generateMetadata(
  _props: PageProps<"/admin">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "Overview",
    description:
      "Live request status metrics and the 5 most recent workflow submissions in WorkBot.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      url: "/admin",
      images: parentOpenGraph?.images,
    },
  };
}

function AdminOverviewFallback() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {STATUSES.map((status) => (
          <Card key={status} className="gap-3 py-4.5">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="h-5 w-16 animate-pulse rounded-4xl bg-muted" />
              <div className="size-4.5 animate-pulse rounded-full bg-muted" />
            </CardHeader>
            <CardContent className="flex flex-col gap-1.5">
              <div className="h-9 w-12 animate-pulse rounded bg-muted" />
              <div className="h-3.5 w-36 animate-pulse rounded bg-muted" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-3.5 sm:px-5">
          <div className="h-5 w-32 animate-pulse rounded bg-muted" />
          <div className="h-4 w-64 max-w-full animate-pulse rounded bg-muted" />
        </CardHeader>
        <CardContent className="divide-y divide-border p-0">
          {[0, 1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5"
            >
              <div className="h-4 w-56 max-w-full animate-pulse rounded bg-muted" />
              <div className="h-5 w-16 shrink-0 animate-pulse rounded-4xl bg-muted" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminOverviewPage() {
  return (
    <div className="flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Overview
        </h1>
        <p className="text-sm text-muted-foreground">
          Live request status metrics and the 5 most recent workflow
          submissions.
        </p>
      </div>

      <Suspense fallback={<AdminOverviewFallback />}>
        <AdminOverviewContent />
      </Suspense>
    </div>
  );
}
