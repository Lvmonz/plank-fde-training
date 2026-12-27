import { notFound } from "next/navigation";
import { Calendar } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  PRIORITY_BADGE_CLASSES,
  STATUS_BADGE_CLASSES,
  formatCreatedAt,
  formatDetailedTimestamp,
  formatTeamLabel,
} from "@/lib/request-display";
import { getRequest, type WorkRequest } from "@/lib/requests";

export interface RequestDetailCardProps {
  request: WorkRequest;
  now?: Date;
}

export function RequestDetailCard({ request, now }: RequestDetailCardProps) {
  const createdAtIso = request.createdAt.toISOString();

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="gap-3 border-b px-4 py-5 sm:px-6 sm:py-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" data-request-team={request.team}>
            {formatTeamLabel(request.team)}
          </Badge>
          <Badge
            variant="outline"
            data-request-priority={request.priority}
            className={PRIORITY_BADGE_CLASSES[request.priority]}
          >
            {request.priority}
          </Badge>
          <Badge
            variant="outline"
            data-request-status={request.status}
            className={STATUS_BADGE_CLASSES[request.status]}
          >
            {request.status}
          </Badge>
        </div>

        <CardTitle>
          <h1 className="text-2xl font-semibold tracking-tight break-words text-foreground sm:text-3xl">
            {request.title}
          </h1>
        </CardTitle>

        <CardDescription className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
          <Calendar aria-hidden="true" className="size-3.5 shrink-0" />
          <span>Created</span>
          <time dateTime={createdAtIso} title={createdAtIso}>
            {formatCreatedAt(request.createdAt, now)} (
            {formatDetailedTimestamp(request.createdAt)})
          </time>
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-2 px-4 py-5 sm:px-6 sm:py-6">
        <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Details
        </h2>
        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground sm:text-base">
          {request.details}
        </p>
      </CardContent>
    </Card>
  );
}

export interface RequestDetailContentProps {
  params: Promise<{ id: string }>;
}

export async function RequestDetailContent({
  params,
}: RequestDetailContentProps) {
  const { id } = await params;
  const request = await getRequest(id);

  if (!request) {
    notFound();
  }

  return <RequestDetailCard request={request} />;
}
