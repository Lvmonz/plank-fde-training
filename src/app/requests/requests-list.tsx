import { track } from "@/lib/analytics";
import { listRequests, parseRequestFilters } from "@/lib/requests";

import { RequestFilters } from "./request-filters";
import { RequestsTable } from "./requests-table";

export interface RequestsListProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export async function RequestsList({ searchParams }: RequestsListProps = {}) {
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const filters = parseRequestFilters(resolvedSearchParams);
  const requests = await listRequests(filters);
  const hasActiveFilters =
    filters.team !== undefined || filters.status !== undefined;

  await track("request_list_viewed", {
    ...(filters.team ? { team: filters.team } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    hasActiveFilters,
    resultCount: requests.length,
  });

  return (
    <div className="flex flex-col gap-4">
      <RequestFilters activeTeam={filters.team} activeStatus={filters.status} />
      <RequestsTable requests={requests} hasActiveFilters={hasActiveFilters} />
    </div>
  );
}
