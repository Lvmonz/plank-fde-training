import Link from "next/link";
import { Inbox, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  Priority,
  RequestStatus,
  Team,
  WorkRequest,
} from "@/lib/requests";

const PRIORITY_BADGE_CLASSES: Record<Priority, string> = {
  high: "border-destructive/60 bg-destructive/10 text-destructive dark:border-destructive/50 dark:bg-destructive/20",
  medium:
    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
  low: "border-border bg-muted text-foreground",
};

const STATUS_BADGE_CLASSES: Record<RequestStatus, string> = {
  open: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300",
  in_progress:
    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
  done: "border-green-200 bg-green-50 text-green-700 dark:border-green-500/30 dark:bg-green-500/15 dark:text-green-300",
};

const FALLBACK_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function formatTeamLabel(team: Team): string {
  return team.charAt(0).toUpperCase() + team.slice(1);
}

export function formatCreatedAt(date: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - date.getTime();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  if (diffMs < 0 || diffMs >= sevenDaysMs) {
    return FALLBACK_DATE_FORMATTER.format(date);
  }

  const diffSeconds = Math.floor(diffMs / 1000);
  if (diffSeconds < 60) {
    return "Just now";
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return diffMinutes === 1 ? "1 min ago" : `${diffMinutes} mins ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return diffHours === 1 ? "1 hour ago" : `${diffHours} hours ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    return "Yesterday";
  }

  return `${diffDays} days ago`;
}

export interface RequestsTableProps {
  requests: WorkRequest[];
  now?: Date;
}

export function RequestsTable({ requests, now }: RequestsTableProps) {
  if (requests.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/30 px-6 py-10 text-center">
        <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground">
          <Inbox aria-hidden="true" className="size-5" />
        </div>
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">
            No requests yet
          </h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            Create your first workflow request to start tracking team operations
            in WorkBot.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="mt-1">
          <Link href="/requests/new">
            <Plus />
            Create Request
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4 text-xs text-muted-foreground sm:px-5">
              Title
            </TableHead>
            <TableHead className="px-4 text-xs text-muted-foreground">
              Team
            </TableHead>
            <TableHead className="px-4 text-xs text-muted-foreground">
              Priority
            </TableHead>
            <TableHead className="px-4 text-xs text-muted-foreground">
              Status
            </TableHead>
            <TableHead className="px-4 text-right text-xs text-muted-foreground sm:px-5">
              Created
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((request) => (
            <TableRow key={request.id}>
              <TableCell
                title={request.title}
                className="max-w-xs truncate px-4 py-3.5 font-medium text-foreground sm:max-w-sm sm:px-5"
              >
                {request.title}
              </TableCell>
              <TableCell className="px-4 py-3.5 text-muted-foreground">
                {formatTeamLabel(request.team)}
              </TableCell>
              <TableCell className="px-4 py-3.5">
                <Badge
                  variant="outline"
                  className={PRIORITY_BADGE_CLASSES[request.priority]}
                >
                  {request.priority}
                </Badge>
              </TableCell>
              <TableCell className="px-4 py-3.5">
                <Badge
                  variant="outline"
                  className={STATUS_BADGE_CLASSES[request.status]}
                >
                  {request.status}
                </Badge>
              </TableCell>
              <TableCell className="px-4 py-3.5 text-right text-muted-foreground sm:px-5">
                <time
                  dateTime={request.createdAt.toISOString()}
                  title={request.createdAt.toISOString()}
                >
                  {formatCreatedAt(request.createdAt, now)}
                </time>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
