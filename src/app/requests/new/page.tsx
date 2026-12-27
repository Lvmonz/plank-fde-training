import { Suspense } from "react";
import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Track } from "@/lib/analytics";

import { RequestForm } from "./request-form";

export async function generateMetadata(
  _props: PageProps<"/requests/new">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "New Request",
    description:
      "Submit a workflow request with team ownership and priority in WorkBot.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      url: "/requests/new",
      images: parentOpenGraph?.images,
    },
  };
}

export default function NewRequestPage() {
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-7 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-3">
          <Button asChild variant="outline" size="sm" className="w-fit">
            <Link href="/requests">
              <ArrowLeft />
              Back to Requests
            </Link>
          </Button>

          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              New Request
            </h1>
            <p className="text-sm text-muted-foreground">
              Submit a workflow request with team ownership and priority.
            </p>
          </div>
        </div>

        <Suspense fallback={null}>
          <Track event="request_form_viewed" />
        </Suspense>

        <RequestForm />
      </main>
    </div>
  );
}
