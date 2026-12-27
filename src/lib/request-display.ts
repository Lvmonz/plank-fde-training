import type { Priority, RequestStatus, Team } from "@/lib/requests";

export const PRIORITY_BADGE_CLASSES: Record<Priority, string> = {
  high: "border-destructive/60 bg-destructive/10 text-destructive dark:border-destructive/50 dark:bg-destructive/20",
  medium:
    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
  low: "border-border bg-muted text-foreground",
};

export const STATUS_BADGE_CLASSES: Record<RequestStatus, string> = {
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

const DETAIL_DATETIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

export const STATUS_LABELS: Record<RequestStatus, string> = {
  open: "Open",
  in_progress: "In Progress",
  done: "Done",
};

export function formatTeamLabel(team: Team): string {
  return team.charAt(0).toUpperCase() + team.slice(1);
}

export function formatDetailedTimestamp(date: Date): string {
  return `${DETAIL_DATETIME_FORMATTER.format(date)} UTC`;
}

export function formatStatusLabel(status: RequestStatus): string {
  return STATUS_LABELS[status];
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
