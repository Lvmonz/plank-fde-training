import { beforeEach, describe, expect, test, vi } from "vitest";

const { redirectMock, trackMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  trackMock: vi.fn(async () => {}),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/lib/analytics", () => ({
  track: trackMock,
}));

import { query } from "@/lib/db";
import { listRequests } from "@/lib/requests";

import { submitRequestAction, type CreateRequestActionState } from "./actions";

const EMPTY_STATE: CreateRequestActionState = {
  fieldErrors: {},
  values: {
    title: "",
    details: "",
    team: "operations",
    priority: "medium",
  },
};

function buildFormData(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe("submitRequestAction", () => {
  beforeEach(async () => {
    await query("DELETE FROM requests");
    redirectMock.mockClear();
    trackMock.mockClear();
  });

  test("returns fieldErrors and does not persist or redirect on validation failure", async () => {
    const formData = buildFormData({
      title: "  Hi  ",
      details: "   short   ",
      team: "invalid-team",
      priority: "urgent",
    });

    const result = await submitRequestAction(EMPTY_STATE, formData);

    expect(result.fieldErrors.title?.[0]).toBe(
      "Title must be at least 3 characters",
    );
    expect(result.fieldErrors.details?.[0]).toBe(
      "Details must be at least 10 characters",
    );
    expect(result.fieldErrors.team?.length).toBeGreaterThan(0);
    expect(result.fieldErrors.priority?.length).toBeGreaterThan(0);
    expect(result.values).toEqual({
      title: "  Hi  ",
      details: "   short   ",
      team: "invalid-team",
      priority: "urgent",
    });

    expect(redirectMock).not.toHaveBeenCalled();
    expect(trackMock).not.toHaveBeenCalled();
    expect(await listRequests()).toHaveLength(0);
  });

  test("rejects whitespace-only title and details without persisting", async () => {
    const formData = buildFormData({
      title: "     ",
      details: "          ",
      team: "finance",
      priority: "low",
    });

    const result = await submitRequestAction(EMPTY_STATE, formData);

    expect(result.fieldErrors.title?.[0]).toBe(
      "Title must be at least 3 characters",
    );
    expect(result.fieldErrors.details?.[0]).toBe(
      "Details must be at least 10 characters",
    );
    expect(result.fieldErrors.team).toBeUndefined();
    expect(result.fieldErrors.priority).toBeUndefined();
    expect(redirectMock).not.toHaveBeenCalled();
    expect(trackMock).not.toHaveBeenCalled();
    expect(await listRequests()).toHaveLength(0);
  });

  test("persists trimmed request and redirects to /requests on valid submission", async () => {
    const formData = buildFormData({
      title: "  Automate vendor onboarding  ",
      details: "  Sync approved vendor records into ERP and notify finance.  ",
      team: "engineering",
      priority: "high",
    });

    await expect(submitRequestAction(EMPTY_STATE, formData)).rejects.toThrow(
      "NEXT_REDIRECT:/requests",
    );

    expect(redirectMock).toHaveBeenCalledTimes(1);
    expect(redirectMock).toHaveBeenCalledWith("/requests");

    const stored = await listRequests();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      title: "Automate vendor onboarding",
      details: "Sync approved vendor records into ERP and notify finance.",
      team: "engineering",
      priority: "high",
      status: "open",
    });

    expect(trackMock).toHaveBeenCalledTimes(1);
    expect(trackMock).toHaveBeenCalledWith("request_submitted", {
      requestId: stored[0]?.id,
      team: "engineering",
      priority: "high",
      status: "open",
    });
  });
});
