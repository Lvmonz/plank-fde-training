import Link from "next/link";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatStatusLabel, formatTeamLabel } from "@/lib/request-display";
import {
  STATUSES,
  TEAMS,
  type RequestListFilters,
  type RequestStatus,
  type Team,
} from "@/lib/request-model";

export function buildRequestsFilterHref(filters: RequestListFilters): string {
  const params = new URLSearchParams();

  if (filters.team) {
    params.set("team", filters.team);
  }

  if (filters.status) {
    params.set("status", filters.status);
  }

  const query = params.toString();
  return query ? `/requests?${query}` : "/requests";
}

export interface RequestFiltersProps {
  activeTeam?: Team;
  activeStatus?: RequestStatus;
}

export function RequestFilters({
  activeTeam,
  activeStatus,
}: RequestFiltersProps) {
  const hasActiveFilters =
    activeTeam !== undefined || activeStatus !== undefined;

  return (
    <nav
      aria-label="Filter requests"
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 min-w-12 text-xs font-medium text-muted-foreground">
          Team
        </span>
        <Button
          asChild
          variant={activeTeam === undefined ? "default" : "outline"}
          size="xs"
        >
          <Link
            href={buildRequestsFilterHref({ status: activeStatus })}
            aria-current={activeTeam === undefined ? "true" : undefined}
          >
            All
          </Link>
        </Button>
        {TEAMS.map((team) => {
          const isActive = activeTeam === team;

          return (
            <Button
              key={team}
              asChild
              variant={isActive ? "default" : "outline"}
              size="xs"
            >
              <Link
                href={buildRequestsFilterHref({ team, status: activeStatus })}
                aria-current={isActive ? "true" : undefined}
              >
                {formatTeamLabel(team)}
              </Link>
            </Button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 min-w-12 text-xs font-medium text-muted-foreground">
            Status
          </span>
          <Button
            asChild
            variant={activeStatus === undefined ? "default" : "outline"}
            size="xs"
          >
            <Link
              href={buildRequestsFilterHref({ team: activeTeam })}
              aria-current={activeStatus === undefined ? "true" : undefined}
            >
              All
            </Link>
          </Button>
          {STATUSES.map((status) => {
            const isActive = activeStatus === status;

            return (
              <Button
                key={status}
                asChild
                variant={isActive ? "default" : "outline"}
                size="xs"
              >
                <Link
                  href={buildRequestsFilterHref({ team: activeTeam, status })}
                  aria-current={isActive ? "true" : undefined}
                >
                  {formatStatusLabel(status)}
                </Link>
              </Button>
            );
          })}
        </div>

        {hasActiveFilters ? (
          <Button asChild variant="ghost" size="xs" className="w-fit">
            <Link href="/requests">
              <X aria-hidden="true" />
              Clear filters
            </Link>
          </Button>
        ) : null}
      </div>
    </nav>
  );
}
