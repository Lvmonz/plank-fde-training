import { describe, expect, it } from "vitest";
import { PRIORITIES, TEAMS } from "@/lib/request-model";
import { catalog } from "./catalog";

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

describe("WorkBot generative UI catalog", () => {
  it("defines at least 15 components and exactly the 22 controlled components", () => {
    expect(catalog.componentNames.length).toBeGreaterThanOrEqual(15);
    expect(catalog.componentNames).toHaveLength(22);
    expect(catalog.componentNames).toEqual([...EXPECTED_COMPONENTS]);
  });

  it("defines the submit_request action with nullable team/priority enums", () => {
    expect(catalog.actionNames).toEqual(["submit_request"]);

    const paramsSchema = catalog.data.actions.submit_request.params;
    expect(
      paramsSchema.safeParse({
        title: "Provision laptop",
        details: "New hire starts Monday and needs a workstation.",
        team: TEAMS[0],
        priority: PRIORITIES[2],
      }).success,
    ).toBe(true);

    expect(
      paramsSchema.safeParse({
        title: null,
        details: null,
        team: null,
        priority: null,
      }).success,
    ).toBe(true);

    expect(
      paramsSchema.safeParse({
        title: "Bad team",
        details: "Invalid team enum should be rejected",
        team: "marketing",
        priority: "high",
      }).success,
    ).toBe(false);

    expect(
      paramsSchema.safeParse({
        title: "Bad priority",
        details: "Invalid priority enum should be rejected",
        team: "operations",
        priority: "urgent",
      }).success,
    ).toBe(false);
  });

  it("enforces key component prop bounds and narrow enums", () => {
    const { Grid, Heading, Metric, Progress, Badge, Alert, Tabs, Button } =
      catalog.data.components;

    expect(Grid.props.safeParse({ cols: 2, gap: "md" }).success).toBe(true);
    expect(Grid.props.safeParse({ cols: 4, gap: null }).success).toBe(true);
    expect(Grid.props.safeParse({ cols: 1, gap: null }).success).toBe(false);
    expect(Grid.props.safeParse({ cols: 5, gap: null }).success).toBe(false);

    expect(
      Heading.props.safeParse({ text: "Overview", level: "h2" }).success,
    ).toBe(true);
    expect(
      Heading.props.safeParse({ text: "Overview", level: "h1" }).success,
    ).toBe(false);

    expect(
      Metric.props.safeParse({
        label: "Open Requests",
        value: 12,
        hint: null,
        tone: "info",
      }).success,
    ).toBe(true);
    expect(
      Metric.props.safeParse({
        label: "SLA",
        value: "98.4%",
        hint: "Last 30 days",
        tone: "success",
      }).success,
    ).toBe(true);

    expect(
      Progress.props.safeParse({ label: "Done", value: 0, caption: null })
        .success,
    ).toBe(true);
    expect(
      Progress.props.safeParse({ label: "Done", value: 100, caption: null })
        .success,
    ).toBe(true);
    expect(
      Progress.props.safeParse({ label: "Done", value: -1, caption: null })
        .success,
    ).toBe(false);
    expect(
      Progress.props.safeParse({ label: "Done", value: 101, caption: null })
        .success,
    ).toBe(false);

    expect(
      Badge.props.safeParse({ label: "High", tone: "danger" }).success,
    ).toBe(true);
    expect(
      Badge.props.safeParse({ label: "High", tone: "purple" }).success,
    ).toBe(false);

    expect(
      Alert.props.safeParse({
        title: "Notice",
        description: null,
        tone: "warning",
      }).success,
    ).toBe(true);
    expect(
      Alert.props.safeParse({
        title: "Notice",
        description: null,
        tone: "critical",
      }).success,
    ).toBe(false);

    expect(Tabs.events).toContain("change");
    expect(Button.events).toContain("press");
  });

  it("generates a prompt listing core components, binding guidance, and submit_request", () => {
    const prompt = catalog.prompt({ editModes: ["patch"] });

    for (const componentName of EXPECTED_COMPONENTS) {
      expect(prompt).toContain(componentName);
    }

    expect(prompt).toContain("submit_request");
    expect(prompt).toContain("$bindState");
    expect(prompt).toContain("/submitResult");

    for (const team of TEAMS) {
      expect(prompt).toContain(team);
    }
    for (const priority of PRIORITIES) {
      expect(prompt).toContain(priority);
    }
  });
});
