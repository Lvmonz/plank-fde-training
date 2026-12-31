import Link from "next/link";
import { Brain, MessageSquare, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  MEMORY_KINDS,
  listMemories,
  type Memory,
  type MemoryKind,
} from "@/lib/memory";
import {
  formatCreatedAt,
  formatDetailedTimestamp,
} from "@/lib/request-display";
import { visitorId } from "@/lib/visitor";

import { forgetAllMemoriesAction, forgetMemoryAction } from "./actions";
import { SubmitButton } from "./submit-button";

const MEMORY_KIND_META: Record<
  MemoryKind,
  { label: string; description: string }
> = {
  preference: {
    label: "Preferences",
    description:
      "Communication, formatting, and workflow preferences you have shared.",
  },
  entity: {
    label: "People & Context",
    description:
      "Role, team, organization, tools, and recurring collaborator details.",
  },
  case: {
    label: "Active Cases",
    description:
      "Ongoing projects, tickets, incidents, and operational cases you are working on.",
  },
};

export function groupMemoriesByKind(
  memories: readonly Memory[],
): Record<MemoryKind, Memory[]> {
  const grouped: Record<MemoryKind, Memory[]> = {
    preference: [],
    entity: [],
    case: [],
  };

  for (const memory of memories) {
    grouped[memory.kind].push(memory);
  }

  return grouped;
}

export interface MemorySettingsViewProps {
  memories: readonly Memory[];
  now?: Date;
}

export function MemorySettingsView({ memories, now }: MemorySettingsViewProps) {
  if (memories.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
          <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Brain aria-hidden="true" className="size-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">
              No saved memories yet
            </h2>
            <p className="max-w-md text-sm text-muted-foreground">
              WorkBot automatically notes lasting preferences, team context, and
              active cases from your chats so you do not have to repeat
              yourself.
            </p>
          </div>
          <Button asChild size="sm">
            <Link href="/chat">
              <MessageSquare />
              Start a chat
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const grouped = groupMemoriesByKind(memories);
  const nonEmptyKinds = MEMORY_KINDS.filter((kind) => grouped[kind].length > 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 sm:px-5">
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">
            {memories.length === 1
              ? "1 saved memory"
              : `${memories.length} saved memories`}
          </p>
          <p className="text-xs text-muted-foreground">
            Stored privately for this browser visitor and injected as background
            context during chat.
          </p>
        </div>

        <form action={forgetAllMemoriesAction}>
          <SubmitButton
            variant="destructive"
            size="sm"
            pendingLabel="Forgetting..."
            data-forget-all=""
          >
            <Trash2 />
            Forget all
          </SubmitButton>
        </form>
      </div>

      {nonEmptyKinds.map((kind) => {
        const items = grouped[kind];
        const meta = MEMORY_KIND_META[kind];

        return (
          <Card key={kind} data-memory-group={kind} className="gap-0 py-0">
            <CardHeader className="flex flex-row items-start justify-between gap-3 border-b px-4 py-4 sm:px-6">
              <div className="min-w-0 space-y-1">
                <CardTitle className="text-base">{meta.label}</CardTitle>
                <CardDescription>{meta.description}</CardDescription>
              </div>
              <Badge variant="secondary" className="shrink-0">
                {items.length}
              </Badge>
            </CardHeader>

            <CardContent className="divide-y divide-border px-4 py-0 sm:px-6">
              {items.map((memory) => {
                const createdAtIso = memory.createdAt.toISOString();

                return (
                  <div
                    key={memory.id}
                    data-memory-item={memory.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm leading-relaxed break-words text-foreground">
                        {memory.text}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Saved{" "}
                        <time
                          dateTime={createdAtIso}
                          title={formatDetailedTimestamp(memory.createdAt)}
                        >
                          {formatCreatedAt(memory.createdAt, now)}
                        </time>
                      </p>
                    </div>

                    <form
                      action={forgetMemoryAction.bind(null, memory.id)}
                      className="shrink-0"
                    >
                      <SubmitButton
                        variant="outline"
                        size="sm"
                        pendingLabel="Forgetting..."
                        data-forget-id={memory.id}
                      >
                        Forget
                      </SubmitButton>
                    </form>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export async function MemorySettingsContent() {
  const visitor = await visitorId();
  const memories = visitor ? await listMemories(visitor) : [];

  return <MemorySettingsView memories={memories} />;
}
