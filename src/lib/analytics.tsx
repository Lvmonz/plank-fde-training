import { cookies } from "next/headers";
import { after } from "next/server";

import { getConfig } from "@/lib/config";
import { VISITOR_COOKIE_NAME } from "@/lib/visitor";

const ANONYMOUS_DISTINCT_ID = "anonymous";

export type AnalyticsPropertyValue =
  string | number | boolean | null | undefined;

export type AnalyticsProperties = Record<string, AnalyticsPropertyValue>;

export interface TrackProps {
  event: string;
  properties?: AnalyticsProperties;
}

export async function track(
  event: string,
  properties?: AnalyticsProperties,
): Promise<void> {
  const { posthogKey, posthogHost } = getConfig();
  if (!posthogKey) {
    return;
  }

  const cookieStore = await cookies();
  const distinctId =
    cookieStore.get(VISITOR_COOKIE_NAME)?.value?.trim() ||
    ANONYMOUS_DISTINCT_ID;
  const endpoint = `${posthogHost.replace(/\/+$/, "")}/i/v0/e/`;
  const payload = {
    api_key: posthogKey,
    event,
    distinct_id: distinctId,
    properties: {
      ...properties,
    },
    timestamp: new Date().toISOString(),
  };

  after(async () => {
    try {
      await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    } catch {
      // Analytics is best-effort and must never fail application requests.
    }
  });
}

export async function Track({ event, properties }: TrackProps) {
  await track(event, properties);
  return null;
}
