import type { Metadata, ResolvingMetadata } from "next";

import { Chat } from "@/components/chat/chat";

export async function generateMetadata(
  _props: PageProps<"/admin/assistant">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "Assistant",
    description:
      "Embedded WorkBot assistant panel in the admin console for policy lookups, calculations, and operational notes.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      url: "/admin/assistant",
      images: parentOpenGraph?.images,
    },
  };
}

export default function AdminAssistantPage() {
  return (
    <div className="flex w-full max-w-5xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Assistant
        </h1>
        <p className="text-sm text-muted-foreground">
          Ask WorkBot about company policies, run calculations, fetch public
          pages, or save operational notes without leaving the admin console.
        </p>
      </div>

      <section
        aria-label="Admin assistant chat"
        data-slot="admin-assistant-panel"
        className="flex h-[34rem] w-full flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xs md:h-[40rem]"
      >
        <Chat
          id="admin-assistant"
          emptyStateTitle="Admin Assistant"
          emptyStateDescription="Ask WorkBot about company policies, run calculations, fetch public pages, or save notes."
        />
      </section>
    </div>
  );
}
