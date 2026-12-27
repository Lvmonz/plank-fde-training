import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { PRIORITIES, TEAMS } from "@/lib/request-model";

import { RequestForm } from "./request-form";

describe("RequestForm", () => {
  test("renders title, details, team, priority fields from constants and submit button", () => {
    const html = renderToStaticMarkup(<RequestForm />);

    expect(html).toContain('name="title"');
    expect(html).toContain('name="details"');
    expect(html).toContain('name="team"');
    expect(html).toContain('name="priority"');
    expect(html).toContain('data-slot="native-select"');
    expect(html).toContain('type="submit"');
    expect(html).toContain("Submit Request");

    for (const team of TEAMS) {
      expect(html).toContain(`value="${team}"`);
    }

    for (const priority of PRIORITIES) {
      expect(html).toContain(`value="${priority}"`);
    }
  });

  test("renders field-level validation errors under corresponding inputs", () => {
    const html = renderToStaticMarkup(
      <RequestForm
        initialState={{
          fieldErrors: {
            title: ["Title must be at least 3 characters"],
            details: ["Details must be at least 10 characters"],
          },
          values: {
            title: "Hi",
            details: "Short",
            team: "support",
            priority: "high",
          },
        }}
      />,
    );

    expect(html).toContain("Title must be at least 3 characters");
    expect(html).toContain("Details must be at least 10 characters");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="title-error"');
    expect(html).toContain('aria-describedby="details-error"');
    expect(html).toContain('value="Hi"');
  });
});
