import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  CircleDot,
  Clock,
  Inbox,
  Plus,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import {
  STATUSES,
  listRequests,
  type RequestStatus,
  type WorkRequest,
} from "@/lib/requests";

export const RECENT_REQUESTS_LIMIT = 5;

const STATUS_DESCRIPTIONS: Record<RequestStatus, string> = {
  open: "Awaiting triage or assignment",
  in_progress: "Currently handled by teams",
  done: "Completed workflow requests",
};

function renderStatusIcon(status: RequestStatus) {
  switch (status) {
    case "open":
      return (
        <CircleDot
          aria-hidden="true"
          className="size-4.5 shrink-0 text-blue-600 dark:text-blue-400"
        />
      );
    case "in_progress":
      return (
        <Clock
          aria-hidden="true"
          className="size-4.5 shrink-0 text-amber-600 dark:text-amber-400"
        />
      );
    case "done":
      return (
        <CheckCircle2
          aria-hidden="true"
          className="size-4.5 shrink-0 text-green-600 dark:text-green-400"
        />
      );
  }
}

export interface RequestOverviewSummary {
  statusCounts: Record<RequestStatus, number>;
  recentRequests: WorkRequest[];
}

export function summarizeRequests(
  requests: readonly WorkRequest[],
): RequestOverviewSummary {
  const statusCounts = Object.fromEntries(
    STATUSES.map((status) => [status, 0]),
  ) as Record<RequestStatus, number>;

  for (const request of requests) {
    statusCounts[request.status] += 1;
  }

  return {
    statusCounts,
    recentRequests: requests.slice(0, RECENT_REQUESTS_LIMIT),
  };
}

export interface AdminOverviewViewProps {
  requests: WorkRequest[];
  now?: Date;
}

export function AdminOverviewView({ requests, now }: AdminOverviewViewProps) {
  const { statusCounts, recentRequests } = summarizeRequests(requests);

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Request status summary">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {STATUSES.map((status) => (
            <Card
              key={status}
              data-status-card={status}
              className="gap-3 py-4.5"
            >
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <Badge
                  variant="outline"
                  className={STATUS_BADGE_CLASSES[status]}
                >
                  {status}
                </Badge>
                {renderStatusIcon(status)}
              </CardHeader>
              <CardContent className="flex flex-col gap-0.5">
                <p
                  data-status-count={status}
                  className="text-3xl leading-tight font-bold tracking-tight text-foreground tabular-nums"
                >
                  {statusCounts[status]}
                </p>
                <p className="text-xs text-muted-foreground">
                  {STATUS_DESCRIPTIONS[status]}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section aria-label="Recent requests">
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-3.5 sm:px-5">
            <CardTitle>Recent Requests</CardTitle>
            <CardDescription>
              Showing the latest {RECENT_REQUESTS_LIMIT} submitted workflow
              requests.
            </CardDescription>
            <CardAction>
              <Button asChild variant="outline" size="sm">
                <Link href="/requests">
                  View all
                  <ArrowUpRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>

          {recentRequests.length === 0 ? (
            <CardContent className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center">
              <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground">
                <Inbox aria-hidden="true" className="size-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-foreground">
                  No requests yet
                </h2>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Submitted workflow requests will appear here along with live
                  status metrics.
                </p>
              </div>
              <Button asChild variant="outline" size="sm" className="mt-1">
                <Link href="/requests/new">
                  <Plus />
                  Create Request
                </Link>
              </Button>
            </CardContent>
          ) : (
            <CardContent className="p-0">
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
                  {recentRequests.map((request) => (
                    <TableRow key={request.id} data-recent-request-row="">
                      <TableCell
                        title={request.title}
                        className="max-w-xs truncate px-4 py-3 font-medium text-foreground sm:max-w-sm sm:px-5"
                      >
                        {request.title}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-muted-foreground">
                        {formatTeamLabel(request.team)}
                      </TableCell>
                      <TableCell className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className={PRIORITY_BADGE_CLASSES[request.priority]}
                        >
                          {request.priority}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className={STATUS_BADGE_CLASSES[request.status]}
                        >
                          {request.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-right text-muted-foreground sm:px-5">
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
            </CardContent>
          )}
        </Card>
      </section>
    </div>
  );
}

export async function AdminOverviewContent() {
  const requests = await listRequests();

  return <AdminOverviewView requests={requests} />;
}
