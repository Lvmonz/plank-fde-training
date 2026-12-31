import { describe, expect, it } from "vitest";
import { z } from "zod";

import { catalog } from "@/lib/catalog";
import { PRIORITIES, TEAMS } from "@/lib/request-model";

const EXPECTED_COMPONENTS = [
  "Page",
  "Stack",
  "Grid",
  "Card",
  "Heading",
  "Text",
  "Metric",
  "Progress",
  "Badge",
  "Alert",
  "Table",
  "BarChart",
  "LineChart",
  "PieChart",
  "Timeline",
  "Tabs",
  "Form",
  "Input",
  "Textarea",
  "Select",
  "Checkbox",
  "Button",
] as const;

describe("catalog", () => {
  it("defines exactly 22 components and the submit_request action", () => {
    expect(catalog.componentNames.length).toBeGreaterThanOrEqual(15);
    expect(catalog.componentNames).toHaveLength(22);
    expect(catalog.componentNames).toEqual([...EXPECTED_COMPONENTS]);
    expect(catalog.actionNames).toEqual(["submit_request"]);
  });

  it("includes core components, two-way binding hints, and submit_request in catalog.prompt()", () => {
    const prompt = catalog.prompt();

    for (const name of EXPECTED_COMPONENTS) {
      expect(prompt).toContain(name);
    }

    expect(prompt).toContain("submit_request");
    expect(prompt).toContain("/submitResult");
    expect(prompt).toContain("$bindState");
    for (const team of TEAMS) {
      expect(prompt).toContain(team);
    }
    for (const priority of PRIORITIES) {
      expect(prompt).toContain(priority);
    }
  });

  it("uses nullable rather than optional on every top-level component prop and action param", () => {
    const assertNoOptionalFields = (schema: z.ZodObject<z.ZodRawShape>) => {
      for (const fieldSchema of Object.values(schema.shape)) {
        expect(fieldSchema).not.toBeInstanceOf(z.ZodOptional);
      }
    };

    for (const component of Object.values(catalog.data.components)) {
      assertNoOptionalFields(component.props);
    }

    for (const action of Object.values(catalog.data.actions)) {
      assertNoOptionalFields(action.params);
    }
  });

  it("validates Metric string and number values, Grid column bounds, and Progress range", () => {
    const metricProps = catalog.data.components.Metric.props;
    expect(
      metricProps.safeParse({
        label: "Total Spend",
        value: "$1,240",
        hint: null,
      }).success,
    ).toBe(true);
    expect(
      metricProps.safeParse({
        label: "Open Requests",
        value: 17,
        hint: "Today",
      }).success,
    ).toBe(true);

    const gridProps = catalog.data.components.Grid.props;
    expect(gridProps.safeParse({ columns: 2, gap: "md" }).success).toBe(true);
    expect(gridProps.safeParse({ columns: 4, gap: null }).success).toBe(true);
    expect(gridProps.safeParse({ columns: 1, gap: null }).success).toBe(false);
    expect(gridProps.safeParse({ columns: 5, gap: null }).success).toBe(false);

    const progressProps = catalog.data.components.Progress.props;
    expect(
      progressProps.safeParse({ label: "SLA", value: 0, caption: null })
        .success,
    ).toBe(true);
    expect(
      progressProps.safeParse({ label: "SLA", value: 100, caption: "Met" })
        .success,
    ).toBe(true);
    expect(
      progressProps.safeParse({ label: "SLA", value: -1, caption: null })
        .success,
    ).toBe(false);
    expect(
      progressProps.safeParse({ label: "SLA", value: 101, caption: null })
        .success,
    ).toBe(false);
  });

  it("validates submit_request action parameters against WorkBot team and priority enums", () => {
    const params = catalog.data.actions.submit_request.params;

    expect(
      params.safeParse({
        title: "Reset VPN access",
        details: "Need access restored before Monday standup.",
        team: "engineering",
        priority: "high",
      }).success,
    ).toBe(true);

    expect(
      params.safeParse({
        title: null,
        details: null,
        team: null,
        priority: null,
      }).success,
    ).toBe(true);

    expect(
      params.safeParse({
        title: "Bad team",
        details: "Details here",
        team: "legal",
        priority: "low",
      }).success,
    ).toBe(false);

    expect(
      params.safeParse({
        title: "Bad priority",
        details: "Details here",
        team: "support",
        priority: "urgent",
      }).success,
    ).toBe(false);
  });

  it("validates a complete spec using catalog.validate()", () => {
    const result = catalog.validate({
      root: "page",
      elements: {
        page: {
          type: "Page",
          props: { title: "Operations", subtitle: "Live overview" },
          children: ["grid"],
        },
        grid: {
          type: "Grid",
          props: { columns: 2, gap: "md" },
          children: ["metric", "badge"],
        },
        metric: {
          type: "Metric",
          props: { label: "Open", value: 12, hint: null },
          children: [],
        },
        badge: {
          type: "Badge",
          props: { label: "Healthy", tone: "success" },
          children: [],
        },
      },
    });

    expect(result.success).toBe(true);
  });
});
