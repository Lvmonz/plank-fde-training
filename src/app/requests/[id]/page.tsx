import { Suspense } from "react";
import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";

import { RequestDetailContent } from "./request-detail";

export async function generateMetadata(
  _props: PageProps<"/requests/[id]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "Request Details",
    description:
      "Inspect full workflow request details, ownership, priority, and transition status in WorkBot.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      images: parentOpenGraph?.images,
    },
  };
}

function RequestDetailFallback() {
  return (
    <Card aria-busy="true" className="gap-0 py-0">
      <CardHeader className="gap-3 border-b px-4 py-5 sm:px-6 sm:py-6">
        <div className="flex flex-wrap gap-2">
          <div className="h-5 w-20 animate-pulse rounded-4xl bg-muted" />
          <div className="h-5 w-14 animate-pulse rounded-4xl bg-muted" />
          <div className="h-5 w-16 animate-pulse rounded-4xl bg-muted" />
        </div>
        <div className="h-8 w-3/4 animate-pulse rounded bg-muted" />
        <div className="h-4 w-48 animate-pulse rounded bg-muted" />
      </CardHeader>
      <CardContent className="space-y-3 px-4 py-5 sm:px-6 sm:py-6">
        <div className="h-3.5 w-16 animate-pulse rounded bg-muted" />
        <div className="space-y-2">
          <div className="h-4 w-full animate-pulse rounded bg-muted" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-muted" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
        </div>
      </CardContent>
      <CardFooter className="justify-between gap-3 px-4 py-4 sm:px-6">
        <div className="h-4 w-24 animate-pulse rounded bg-muted" />
        <div className="flex items-center gap-2">
          <div className="h-7 w-28 animate-pulse rounded-lg bg-muted" />
          <div className="h-7 w-24 animate-pulse rounded-lg bg-muted" />
        </div>
      </CardFooter>
    </Card>
  );
}

export default function RequestDetailPage({
  params,
}: PageProps<"/requests/[id]">) {
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-7 sm:px-6 sm:py-8">
        <Button asChild variant="outline" size="sm" className="w-fit">
          <Link href="/requests">
            <ArrowLeft />
            Back to Requests
          </Link>
        </Button>

        <Suspense fallback={<RequestDetailFallback />}>
          <RequestDetailContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}
