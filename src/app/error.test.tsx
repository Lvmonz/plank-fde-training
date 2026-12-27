import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

import ErrorPage from "./error";

describe("Root ErrorPage", () => {
  test("renders fallback heading, retry button, home link, and optional digest", () => {
    const errorWithDigest = Object.assign(new Error("Database unavailable"), {
      digest: "digest-abc-123",
    });

    const html = renderToStaticMarkup(
      <ErrorPage error={errorWithDigest} retry={vi.fn()} />,
    );

    expect(html).toContain("WorkBot");
    expect(html).toContain("Something went wrong");
    expect(html).toContain("Try again");
    expect(html).toContain("Back to Home");
    expect(html).toContain('href="/"');
    expect(html).toContain("Reference: digest-abc-123");
    expect(html).not.toContain("Database unavailable");
  });

  test("omits digest line for plain errors without a digest", () => {
    const html = renderToStaticMarkup(
      <ErrorPage error={new Error("Unexpected crash")} retry={vi.fn()} />,
    );

    expect(html).toContain("Something went wrong");
    expect(html).not.toContain("Reference:");
    expect(html).not.toContain("Unexpected crash");
  });
});
