import { describe, expect, test } from "vitest";

import { GET } from "./route";
import { ErrorResponseSchema, ListPoliciesResponseSchema } from "./types";

const POLICIES_URL = "http://localhost/api/policies";

describe("/api/policies route handler", () => {
  test("GET returns 200 with all policies sorted by updatedAt descending", async () => {
    const response = await GET(new Request(POLICIES_URL, { method: "GET" }));

    expect(response.status).toBe(200);

    const json: unknown = await response.json();
    const parsed = ListPoliciesResponseSchema.parse(json);

    expect(parsed.policies.length).toBeGreaterThanOrEqual(9);
    expect(parsed.policies.map((policy) => policy.slug)).toContain(
      "office-visitor-and-access-control",
    );

    for (let i = 0; i < parsed.policies.length - 1; i += 1) {
      expect(
        parsed.policies[i].updatedAt >= parsed.policies[i + 1].updatedAt,
      ).toBe(true);
    }
  });

  test("GET returns 200 with policies filtered by team query parameter", async () => {
    const response = await GET(
      new Request(`${POLICIES_URL}?team=operations`, { method: "GET" }),
    );

    expect(response.status).toBe(200);

    const json: unknown = await response.json();
    const parsed = ListPoliciesResponseSchema.parse(json);

    expect(parsed.policies.length).toBeGreaterThanOrEqual(3);
    expect(
      parsed.policies.every((policy) => policy.team === "operations"),
    ).toBe(true);
    expect(parsed.policies.map((policy) => policy.slug)).toContain(
      "office-visitor-and-access-control",
    );
  });

  test("GET returns 400 with validation issues for invalid team query parameter", async () => {
    for (const invalidTeam of ["marketing", ""]) {
      const response = await GET(
        new Request(`${POLICIES_URL}?team=${encodeURIComponent(invalidTeam)}`, {
          method: "GET",
        }),
      );

      expect(response.status).toBe(400);

      const json: unknown = await response.json();
      const parsed = ErrorResponseSchema.parse(json);

      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues.map((issue) => issue.path.join("."))).toContain(
        "team",
      );
    }
  });
});
