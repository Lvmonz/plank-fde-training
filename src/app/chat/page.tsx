import { Suspense } from "react";
import type { Metadata, ResolvingMetadata } from "next";

import { SiteHeader } from "@/components/site-header";

import { ChatWorkspace } from "./chat-workspace";

export async function generateMetadata(
  _props: PageProps<"/chat">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "Chat",
    description:
      "Chat with WorkBot to search company policies, run calculations, fetch web pages, and save notes.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      url: "/chat",
      images: parentOpenGraph?.images,
    },
  };
}

function ChatWorkspaceFallback() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading chat workspace"
      className="flex min-h-0 flex-1 flex-col md:flex-row"
    >
      <aside className="hidden w-64 shrink-0 flex-col gap-3 border-r border-sidebar-border bg-sidebar p-3 md:flex">
        <div className="h-8 w-full animate-pulse rounded-lg bg-muted" />
        <div className="space-y-2 pt-2">
          <div className="h-8 w-full animate-pulse rounded-lg bg-muted" />
          <div className="h-8 w-5/6 animate-pulse rounded-lg bg-muted" />
        </div>
      </aside>

      <div className="flex min-h-0 flex-1 flex-col justify-between p-6">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-3 py-16">
          <div className="h-6 w-48 animate-pulse rounded bg-muted" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded bg-muted" />
        </div>
        <div className="mx-auto h-10 w-full max-w-3xl animate-pulse rounded-lg bg-muted" />
      </div>
    </div>
  );
}

export default function ChatPage() {
  return (
    <div className="flex h-[calc(100dvh)] min-h-[32rem] flex-col bg-background text-foreground">
      <SiteHeader fullWidth />

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <Suspense fallback={<ChatWorkspaceFallback />}>
          <ChatWorkspace />
        </Suspense>
      </main>
    </div>
  );
}
