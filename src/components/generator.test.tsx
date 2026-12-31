import type { Spec } from "@json-render/core";
import { createStateStore } from "@json-render/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const useUIStreamMock = vi.hoisted(() => vi.fn());

vi.mock("@json-render/react", async () => {
  const actual =
    await vi.importActual<typeof import("@json-render/react")>(
      "@json-render/react",
    );
  return {
    ...actual,
    useUIStream: useUIStreamMock,
  };
});

import DashboardsPage from "@/app/dashboards/page";
import {
  DASHBOARD_PRESETS,
  Generator,
  buildFollowUpSpec,
} from "@/components/generator";

function mockUIStreamState(overrides?: {
  spec?: Spec | null;
  isStreaming?: boolean;
  error?: Error | null;
}) {
  const state = {
    spec: overrides?.spec ?? null,
    isStreaming: overrides?.isStreaming ?? false,
    error: overrides?.error ?? null,
    usage: null,
    rawLines: [],
    send: vi.fn(),
    clear: vi.fn(),
  };
  useUIStreamMock.mockReturnValue(state);
  return state;
}

describe("Generator workbench and /dashboards page", () => {
  beforeEach(() => {
    useUIStreamMock.mockReset();
  });

  test("configures useUIStream with /api/generate and renders all 3 scenario presets and Textarea", () => {
    mockUIStreamState();

    const html = renderToStaticMarkup(<Generator />);

    expect(useUIStreamMock).toHaveBeenCalledWith({ api: "/api/generate" });
    expect(html).toContain('data-slot="generator"');
    expect(html).toContain('data-slot="textarea"');
    expect(DASHBOARD_PRESETS.map((preset) => preset.label)).toEqual([
      "Operations dashboard",
      "Intake form",
      "Request timeline",
    ]);
    expect(html).toContain("Operations dashboard");
    expect(html).toContain("Intake form");
    expect(html).toContain("Request timeline");
    expect(html).toContain("Generate");
  });

  test("exposes an enabled Stop / Reset escape button while streaming instead of deadlocking controls", () => {
    mockUIStreamState({
      isStreaming: true,
      spec: { root: "", elements: {} },
    });

    const html = renderToStaticMarkup(<Generator />);

    expect(html).toContain("Stop / Reset");
    const stopButtonMatch = html.match(
      /<button[^>]*aria-label="Stop and reset generation"[^>]*>/,
    );
    expect(stopButtonMatch).not.toBeNull();
    expect(stopButtonMatch?.[0]).not.toMatch(/\sdisabled(?:=|>|\s)/);
    expect(html).toContain("Generating interface...");
  });

  test("renders generated UI in follow-up edit mode and displays error alert on stream failure", () => {
    const spec: Spec = {
      root: "page",
      elements: {
        page: {
          type: "Page",
          props: { title: "Live Operations", subtitle: null },
          children: [],
        },
      },
    };
    mockUIStreamState({
      spec,
      isStreaming: false,
      error: new Error("Upstream timeout"),
    });

    const html = renderToStaticMarkup(<Generator />);

    expect(html).toContain("Live Operations");
    expect(html).toContain("Update View");
    expect(html).toContain("Generation failed");
    expect(html).toContain("Upstream timeout");
  });

  test("stays in fresh Generate mode when spec has a dangling root element", () => {
    mockUIStreamState({
      spec: {
        root: "missing",
        elements: {
          other: {
            type: "Text",
            props: { text: "Orphan", muted: null, size: null },
            children: [],
          },
        },
      },
      isStreaming: false,
    });

    const html = renderToStaticMarkup(<Generator />);
    expect(html).toContain("No page came back");
    expect(html).toContain("Generate");
    expect(html).not.toContain("Update View");
  });

  test("buildFollowUpSpec deeply clones elements and live StateStore snapshot", () => {
    const store = createStateStore({
      activeTab: "open",
      form: { title: "Draft title" },
    });
    const spec: Spec = {
      root: "page",
      elements: {
        page: {
          type: "Page",
          props: { title: "Initial", subtitle: null },
          children: [],
        },
      },
    };

    const followUp = buildFollowUpSpec(spec, store);

    expect(followUp.state).toEqual({
      activeTab: "open",
      form: { title: "Draft title" },
    });
    expect(followUp.elements).not.toBe(spec.elements);
    expect(followUp.state).not.toBe(store.getSnapshot());
    expect((followUp.state as { form: { title: string } }).form).not.toBe(
      store.get("/form"),
    );

    // Mutating the returned snapshot does not mutate the live store.
    (followUp.state as { form: { title: string } }).form.title = "Mutated";
    expect(store.get("/form/title")).toBe("Draft title");
  });

  test("DashboardsPage renders SiteHeader, heading, and Generator workbench", () => {
    mockUIStreamState();

    const html = renderToStaticMarkup(<DashboardsPage />);

    expect(html).toContain("WorkBot");
    expect(html).toContain("Dashboards");
    expect(html).toContain('data-slot="generator"');
    expect(html).toContain("Operations dashboard");
  });
});
