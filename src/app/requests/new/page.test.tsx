import {
  Suspense,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { describe, expect, test } from "vitest";

import { Track, type TrackProps } from "@/lib/analytics";

import NewRequestPage from "./page";

interface GenericProps {
  children?: ReactNode;
  fallback?: ReactNode;
  event?: string;
}

function findTrackInsideSuspense(
  node: ReactNode,
  insideNullFallbackSuspense = false,
): ReactElement<TrackProps> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findTrackInsideSuspense(child, insideNullFallbackSuspense);
      if (found) {
        return found;
      }
    }
    return null;
  }

  if (!isValidElement<GenericProps>(node)) {
    return null;
  }

  if (node.type === Track && insideNullFallbackSuspense) {
    return node as ReactElement<TrackProps>;
  }

  const nextInside =
    insideNullFallbackSuspense ||
    (node.type === Suspense && node.props.fallback === null);

  return findTrackInsideSuspense(node.props.children, nextInside);
}

describe("NewRequestPage", () => {
  test("renders Track for request_form_viewed inside a Suspense boundary with null fallback", () => {
    const tree = NewRequestPage();
    const trackElement = findTrackInsideSuspense(tree);

    expect(trackElement).not.toBeNull();
    expect(trackElement?.props.event).toBe("request_form_viewed");
    expect(trackElement?.props.properties).toBeUndefined();
  });
});
