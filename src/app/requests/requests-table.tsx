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
import {
  PRIORITY_BADGE_CLASSES,
  STATUS_BADGE_CLASSES,
  formatCreatedAt,
  formatTeamLabel,
} from "@/lib/request-display";
import type { WorkRequest } from "@/lib/request-model";

export { formatCreatedAt, formatTeamLabel };

export interface RequestsTableProps {
  requests: WorkRequest[];
  now?: Date;
  hasActiveFilters?: boolean;
}

export function RequestsTable({
  requests,
  now,
  hasActiveFilters = false,
}: RequestsTableProps) {
  if (requests.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/30 px-6 py-10 text-center">
        <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground">
          <Inbox aria-hidden="true" className="size-5" />
        </div>
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">
            {hasActiveFilters ? "No matching requests" : "No requests yet"}
          </h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            {hasActiveFilters
              ? "No workflow requests match the selected team and status filters."
              : "Create your first workflow request to start tracking team operations in WorkBot."}
          </p>
        </div>
        {hasActiveFilters ? (
          <Button asChild variant="outline" size="sm" className="mt-1">
            <Link href="/requests">Clear filters</Link>
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm" className="mt-1">
            <Link href="/requests/new">
              <Plus />
              Create Request
            </Link>
          </Button>
        )}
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
                <Link
                  href={`/requests/${request.id}`}
                  className="block truncate underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  {request.title}
                </Link>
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
