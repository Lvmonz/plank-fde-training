import type { Metadata, ResolvingMetadata } from "next";

import { Generator } from "@/components/generator";
import { SiteHeader } from "@/components/site-header";

export async function generateMetadata(
  _props: PageProps<"/dashboards">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "Dashboards",
    description:
      "Generate interactive operations dashboards, work request intake forms, and request timelines grounded in live WorkBot data.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      url: "/dashboards",
      images: parentOpenGraph?.images,
    },
  };
}

export default function DashboardsPage() {
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <header className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Dashboards
          </h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Generate live operations views, interactive request forms, and
            activity timelines from WorkBot data.
          </p>
        </header>

        <Generator />
      </main>
    </div>
  );
}
