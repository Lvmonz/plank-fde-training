import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

import * as db from "@/lib/db";

import { GET } from "./route";
import { HealthDegradedResponseSchema, HealthOkResponseSchema } from "./types";

describe("/api/health route handler", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("returns 200 with database ok when SELECT 1 succeeds", async () => {
    const querySpy = vi.spyOn(db, "query");

    const response = await GET();

    expect(response.status).toBe(200);
    expect(querySpy).toHaveBeenCalledWith("SELECT 1");

    const json: unknown = await response.json();
    const parsed = HealthOkResponseSchema.parse(json);

    expect(parsed.status).toBe("ok");
    expect(parsed.database).toBe("ok");
    expect(parsed.commit.length).toBeGreaterThan(0);
  });

  test("returns 503 with database unreachable when database query throws", async () => {
    vi.spyOn(db, "query").mockRejectedValueOnce(
      new Error("connection refused"),
    );

    const response = await GET();

    expect(response.status).toBe(503);

    const json: unknown = await response.json();
    const parsed = HealthDegradedResponseSchema.parse(json);

    expect(parsed.status).toBe("error");
    expect(parsed.database).toBe("unreachable");
    expect(parsed.commit.length).toBeGreaterThan(0);
  });
});
