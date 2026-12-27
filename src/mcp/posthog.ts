import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export type FetchFn = typeof fetch;

export interface PostHogServerOptions {
  apiHost: string;
  projectId: string;
  personalKey: string;
  fetch?: FetchFn;
  now?: () => Date;
}

interface RawPostHogEvent {
  id?: string;
  event?: string;
  distinct_id?: string;
  timestamp?: string;
  properties?: Record<string, unknown>;
}

interface RawPostHogEventsResponse {
  results?: RawPostHogEvent[];
  next?: string | null;
}

interface RawPostHogEventDefinition {
  id?: string;
  name?: string;
  last_seen_at?: string | null;
}

interface RawPostHogEventDefinitionsResponse {
  results?: RawPostHogEventDefinition[];
  next?: string | null;
}

export interface CleanedPostHogEvent {
  id: string | null;
  event: string;
  distinct_id: string | null;
  timestamp: string | null;
  properties: Record<string, unknown>;
}

export interface PostHogEventDefinition {
  name: string;
  last_seen_at: string | null;
}

const DEFAULT_EVENTS_LIMIT = 20;
const MAX_EVENTS_LIMIT = 100;
const DEFAULT_DEFINITIONS_LIMIT = 100;
const MAX_DEFINITIONS_LIMIT = 200;
const DEFAULT_CHECK_MINUTES = 60;
const MAX_LOOKBACK_MINUTES = 43_200;

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function toolJsonSuccess(payload: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function toolTextSuccess(text: string) {
  return {
    content: [
      {
        type: "text" as const,
        text,
      },
    ],
  };
}

function toolError(error: unknown) {
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: formatError(error),
      },
    ],
  };
}

export function stripInternalProperties(
  properties: unknown,
): Record<string, unknown> {
  if (
    !properties ||
    typeof properties !== "object" ||
    Array.isArray(properties)
  ) {
    return {};
  }

  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (!key.startsWith("$")) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

function normalizeEvent(raw: RawPostHogEvent): CleanedPostHogEvent {
  return {
    id: typeof raw.id === "string" ? raw.id : null,
    event: typeof raw.event === "string" ? raw.event : "",
    distinct_id: typeof raw.distinct_id === "string" ? raw.distinct_id : null,
    timestamp: typeof raw.timestamp === "string" ? raw.timestamp : null,
    properties: stripInternalProperties(raw.properties),
  };
}

function normalizeDefinition(
  raw: RawPostHogEventDefinition,
): PostHogEventDefinition {
  return {
    name: typeof raw.name === "string" ? raw.name : "",
    last_seen_at:
      typeof raw.last_seen_at === "string" ? raw.last_seen_at : null,
  };
}

export function posthogServer(options: PostHogServerOptions): McpServer {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const getNow = options.now ?? (() => new Date());
  const baseUrl = `${options.apiHost.replace(/\/+$/, "")}/api/projects/${encodeURIComponent(options.projectId)}`;

  async function requestJson<T>(
    resourcePath: string,
    searchParams?: URLSearchParams,
  ): Promise<T> {
    if (!options.projectId.trim() || !options.personalKey.trim()) {
      throw new Error(
        "PostHog API configuration is incomplete: projectId and personalKey are required.",
      );
    }

    const queryString = searchParams?.toString();
    const url = queryString
      ? `${baseUrl}${resourcePath}?${queryString}`
      : `${baseUrl}${resourcePath}`;

    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${options.personalKey}`,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      let detail = "";
      try {
        const body = (await response.text()).trim();
        if (body) {
          detail = `: ${body.slice(0, 300)}`;
        }
      } catch {
        // Ignore body read failures and keep the HTTP status error.
      }
      throw new Error(
        `PostHog API request failed with status ${response.status} ${response.statusText}${detail}`,
      );
    }

    return (await response.json()) as T;
  }

  async function fetchEvents(params: {
    event?: string;
    distinct_id?: string;
    after?: string;
    before?: string;
    limit: number;
  }): Promise<{ events: CleanedPostHogEvent[]; hasMore: boolean }> {
    const searchParams = new URLSearchParams();
    searchParams.set("limit", String(params.limit));

    if (params.event?.trim()) {
      searchParams.set("event", params.event.trim());
    }
    if (params.distinct_id?.trim()) {
      searchParams.set("distinct_id", params.distinct_id.trim());
    }
    if (params.after) {
      searchParams.set("after", params.after);
    }
    if (params.before) {
      searchParams.set("before", params.before);
    }

    const data = await requestJson<RawPostHogEventsResponse>(
      "/events/",
      searchParams,
    );
    const results = Array.isArray(data.results) ? data.results : [];

    return {
      events: results.map(normalizeEvent),
      hasMore: Boolean(data.next),
    };
  }

  const server = new McpServer({
    name: "workbot-posthog",
    version: "1.0.0",
  });

  server.registerTool(
    "get-events",
    {
      title: "Get PostHog Events",
      description:
        "Fetch recent PostHog events with optional event name, distinct_id, and time-window filters. Internal $-prefixed properties are stripped before returning.",
      inputSchema: {
        event: z
          .string()
          .min(1)
          .optional()
          .describe("Filter by exact PostHog event name."),
        distinct_id: z
          .string()
          .min(1)
          .optional()
          .describe("Filter by visitor distinct_id."),
        minutes: z
          .number()
          .int()
          .min(1)
          .max(MAX_LOOKBACK_MINUTES)
          .optional()
          .describe(
            "Lookback window in minutes from now (converted to an ISO-8601 after parameter when after is omitted).",
          ),
        after: z.iso
          .datetime()
          .optional()
          .describe("ISO-8601 lower bound timestamp for events."),
        before: z.iso
          .datetime()
          .optional()
          .describe("ISO-8601 upper bound timestamp for events."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_EVENTS_LIMIT)
          .optional()
          .describe(
            "Maximum number of events to return (default 20, max 100).",
          ),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ event, distinct_id, minutes, after, before, limit }) => {
      try {
        const afterIso =
          after ??
          (minutes !== undefined
            ? new Date(getNow().getTime() - minutes * 60_000).toISOString()
            : undefined);

        const { events, hasMore } = await fetchEvents({
          event,
          distinct_id,
          after: afterIso,
          before,
          limit: limit ?? DEFAULT_EVENTS_LIMIT,
        });

        return toolJsonSuccess({
          count: events.length,
          hasMore,
          events,
        });
      } catch (error: unknown) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get-event-definitions",
    {
      title: "Get PostHog Event Definitions",
      description:
        "List all observed event names in the PostHog project along with their last_seen_at timestamps.",
      inputSchema: {
        search: z
          .string()
          .min(1)
          .optional()
          .describe("Optional substring filter for event names."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(MAX_DEFINITIONS_LIMIT)
          .optional()
          .describe(
            "Maximum number of event definitions to return (default 100, max 200).",
          ),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ search, limit }) => {
      try {
        const searchParams = new URLSearchParams();
        searchParams.set("limit", String(limit ?? DEFAULT_DEFINITIONS_LIMIT));
        if (search?.trim()) {
          searchParams.set("search", search.trim());
        }

        const data = await requestJson<RawPostHogEventDefinitionsResponse>(
          "/event_definitions/",
          searchParams,
        );
        const results = Array.isArray(data.results) ? data.results : [];
        const definitions = results
          .map(normalizeDefinition)
          .filter((definition) => definition.name.length > 0);

        return toolJsonSuccess({
          count: definitions.length,
          definitions,
        });
      } catch (error: unknown) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "check-event-fired",
    {
      title: "Check Event Fired",
      description:
        "Check whether a PostHog event fired within the last N minutes and answer in one clear sentence with the observed count.",
      inputSchema: {
        event: z.string().min(1).describe("Exact PostHog event name to check."),
        minutes: z
          .number()
          .int()
          .min(1)
          .max(MAX_LOOKBACK_MINUTES)
          .optional()
          .describe("Lookback window in minutes (default 60)."),
        distinct_id: z
          .string()
          .min(1)
          .optional()
          .describe("Optional distinct_id to narrow the check."),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ event, minutes, distinct_id }) => {
      const eventName = event.trim();
      if (!eventName) {
        return toolError(new Error("Event name must not be empty."));
      }

      const windowMinutes = minutes ?? DEFAULT_CHECK_MINUTES;
      const visitorId = distinct_id?.trim();
      const windowLabel =
        windowMinutes === 1 ? "1 minute" : `${windowMinutes} minutes`;
      const scopeSuffix = visitorId ? ` for distinct_id "${visitorId}"` : "";

      try {
        const afterIso = new Date(
          getNow().getTime() - windowMinutes * 60_000,
        ).toISOString();

        const { events, hasMore } = await fetchEvents({
          event: eventName,
          distinct_id: visitorId,
          after: afterIso,
          limit: MAX_EVENTS_LIMIT,
        });

        if (events.length === 0) {
          return toolTextSuccess(
            `No, "${eventName}" did not fire in the last ${windowLabel}${scopeSuffix}.`,
          );
        }

        const countText = hasMore
          ? `at least ${events.length} times`
          : events.length === 1
            ? "1 time"
            : `${events.length} times`;

        const latestTimestamp = events[0]?.timestamp;
        const latestSuffix = latestTimestamp
          ? ` (latest at ${latestTimestamp})`
          : "";

        return toolTextSuccess(
          `Yes, "${eventName}" fired ${countText} in the last ${windowLabel}${scopeSuffix}${latestSuffix}.`,
        );
      } catch (error: unknown) {
        return toolError(error);
      }
    },
  );

  return server;
}
