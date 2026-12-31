import type { Spec } from "@json-render/core";
import { createStateStore } from "@json-render/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

const effectCaptureRef = vi.hoisted(() => ({
  current: null as Array<() => void | (() => void)> | null,
}));

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return {
    ...actual,
    useEffect: (
      effect: () => void | (() => void),
      deps?: readonly unknown[],
    ) => {
      if (effectCaptureRef.current) {
        effectCaptureRef.current.push(effect);
        return;
      }
      return actual.useEffect(effect, deps);
    },
  };
});

import {
  GeneratedUI,
  applyStateSnapshot,
  createSubmitRequestHandler,
  sanitizeSpec,
  workBotRegistry,
} from "@/components/generated-ui";
import { catalog } from "@/lib/catalog";

describe("sanitizeSpec", () => {
  test("returns null for empty, missing-root, or dangling-root specs", () => {
    expect(sanitizeSpec(null)).toBeNull();
    expect(sanitizeSpec({ root: "", elements: {} })).toBeNull();
    expect(sanitizeSpec({ root: "missing", elements: {} })).toBeNull();
  });

  test("breaks ancestor cycles across both children and slots", () => {
    const cyclicSpec: Spec = {
      root: "root",
      elements: {
        root: {
          type: "Page",
          props: { title: "Cycle Test", subtitle: null },
          children: ["branchA"],
          slots: {
            sidebar: ["branchB"],
          },
        },
        branchA: {
          type: "Stack",
          props: { direction: "vertical", gap: "md", align: null },
          children: ["root", "leafA"],
        },
        branchB: {
          type: "Card",
          props: { title: "Slot Branch", description: null },
          children: [],
          slots: {
            nested: ["root", "branchB", "leafB"],
          },
        },
        leafA: {
          type: "Text",
          props: { text: "Leaf A", muted: null, size: null },
          children: [],
        },
        leafB: {
          type: "Text",
          props: { text: "Leaf B", muted: null, size: null },
          children: [],
        },
      },
    };

    const clean = sanitizeSpec(cyclicSpec);
    expect(clean).not.toBeNull();
    expect(clean?.elements.branchA.children).toEqual(["leafA"]);
    expect(clean?.elements.branchB.slots?.nested).toEqual(["leafB"]);
    expect(Object.keys(clean?.elements ?? {})).toEqual(
      expect.arrayContaining(["root", "branchA", "leafA", "branchB", "leafB"]),
    );
  });

  test("enforces maxDepth and maxNodes limits across children and slots", () => {
    const deepElements: Spec["elements"] = {};
    for (let i = 0; i < 10; i += 1) {
      deepElements[`n${i}`] = {
        type: "Stack",
        props: { direction: "vertical", gap: "sm", align: null },
        children: i < 9 ? [`n${i + 1}`] : [],
      };
    }

    const depthCapped = sanitizeSpec(
      { root: "n0", elements: deepElements },
      4,
      250,
    );
    expect(depthCapped).not.toBeNull();
    expect(Object.keys(depthCapped?.elements ?? {})).toEqual([
      "n0",
      "n1",
      "n2",
      "n3",
    ]);
    expect(depthCapped?.elements.n3.children).toEqual([]);

    const wideElements: Spec["elements"] = {
      root: {
        type: "Page",
        props: { title: "Wide", subtitle: null },
        children: Array.from({ length: 12 }, (_, idx) => `c${idx}`),
        slots: {
          extra: ["s0", "s1", "s2"],
        },
      },
    };
    for (let i = 0; i < 12; i += 1) {
      wideElements[`c${i}`] = {
        type: "Text",
        props: { text: `Child ${i}`, muted: null, size: null },
        children: [],
      };
    }
    for (let i = 0; i < 3; i += 1) {
      wideElements[`s${i}`] = {
        type: "Text",
        props: { text: `Slot ${i}`, muted: null, size: null },
        children: [],
      };
    }

    const nodeCapped = sanitizeSpec(
      { root: "root", elements: wideElements },
      24,
      5,
    );
    expect(nodeCapped).not.toBeNull();
    expect(Object.keys(nodeCapped?.elements ?? {})).toHaveLength(5);
    expect(nodeCapped?.elements.root.children).toEqual([
      "c0",
      "c1",
      "c2",
      "c3",
    ]);
    expect(nodeCapped?.elements.root.slots?.extra).toEqual([]);
  });

  test("clones spec.state so mutations do not alias input state", () => {
    const inputState = { form: { title: "Original" } };
    const clean = sanitizeSpec({
      root: "p",
      elements: {
        p: {
          type: "Page",
          props: { title: "State", subtitle: null },
          children: [],
        },
      },
      state: inputState,
    });

    expect(clean?.state).toEqual({ form: { title: "Original" } });
    expect(clean?.state).not.toBe(inputState);
    expect((clean?.state as { form: { title: string } }).form).not.toBe(
      inputState.form,
    );
  });

  test("strips watch bindings and non-allowlisted fields, rejects prototype keys, and preserves shared DAG refs at node budget", () => {
    const poisonedSpec = {
      root: "root",
      elements: {
        root: {
          type: "Page",
          props: { title: "Hardened", subtitle: null },
          children: ["shared", "holder", "__proto__", "constructor"],
          slots: {
            __proto__: ["shared"],
            safeSlot: ["shared"],
          },
          watch: {
            "/form/title": { action: "submit_request", params: { title: "x" } },
          },
          arbitraryInjectedField: "drop-me",
        },
        shared: {
          type: "Text",
          props: { text: "Shared leaf", muted: null, size: null },
          children: [],
        },
        holder: {
          type: "Stack",
          props: { direction: "vertical", gap: "sm", align: null },
          children: ["shared"],
        },
      },
    } as unknown as Spec;

    // Budget of 3 covers root + shared + holder; the DAG ref to `shared` inside `holder` consumes 0 extra nodes.
    const clean = sanitizeSpec(poisonedSpec, 24, 3);
    expect(clean).not.toBeNull();
    expect(clean?.elements.root.children).toEqual(["shared", "holder"]);
    expect(clean?.elements.holder.children).toEqual(["shared"]);
    expect("watch" in (clean?.elements.root ?? {})).toBe(false);
    expect("arbitraryInjectedField" in (clean?.elements.root ?? {})).toBe(
      false,
    );
    expect(Object.keys(clean?.elements.root.slots ?? {})).toEqual(["safeSlot"]);

    // Prototype keys as root or non-plain/typeless elements return null.
    expect(
      sanitizeSpec({ root: "__proto__", elements: {} } as unknown as Spec),
    ).toBeNull();
    expect(
      sanitizeSpec({
        root: "root",
        elements: { root: [] },
      } as unknown as Spec),
    ).toBeNull();
    expect(
      sanitizeSpec({
        root: "root",
        elements: { root: { props: {} } },
      } as unknown as Spec),
    ).toBeNull();
  });
});

describe("GeneratedUI rendering", () => {
  test("registers all 22 catalog components", () => {
    expect(Object.keys(workBotRegistry).sort()).toEqual(
      [...catalog.componentNames].sort(),
    );
    expect(Object.keys(workBotRegistry)).toHaveLength(22);
  });

  test("renders dashboard, charts, timeline, tabs, and form controls from a spec", () => {
    const spec: Spec = {
      root: "page",
      state: {
        activeTab: "overview",
        form: {
          title: "Provision VPN",
          details: "Need VPN access for EU contractor onboarding.",
          team: "operations",
          confirm: true,
        },
      },
      elements: {
        page: {
          type: "Page",
          props: { title: "Operations Overview", subtitle: "Live metrics" },
          children: ["grid", "charts", "tabs", "form"],
        },
        grid: {
          type: "Grid",
          props: { cols: 3, gap: "md" },
          children: ["m1", "prog", "badge"],
        },
        m1: {
          type: "Metric",
          props: {
            label: "Total Requests",
            value: 42,
            hint: "Across all teams",
            tone: "info",
          },
          children: [],
        },
        prog: {
          type: "Progress",
          props: { label: "SLA Compliance", value: 88, caption: "Target 90%" },
          children: [],
        },
        badge: {
          type: "Badge",
          props: { label: "Healthy", tone: "success" },
          children: [],
        },
        charts: {
          type: "Card",
          props: { title: "Breakdowns", description: "By team and trend" },
          children: ["bar", "line", "pie", "table", "timeline", "alert"],
        },
        bar: {
          type: "BarChart",
          props: {
            title: "By Team",
            data: [
              { label: "Operations", value: 18 },
              { label: "Finance", value: 12 },
            ],
            unit: "reqs",
          },
          children: [],
        },
        line: {
          type: "LineChart",
          props: {
            title: "Weekly Volume",
            data: [
              { label: "W1", value: 5 },
              { label: "W2", value: 9 },
            ],
            unit: null,
          },
          children: [],
        },
        pie: {
          type: "PieChart",
          props: {
            title: "Priority Mix",
            data: [
              { label: "High", value: 6 },
              { label: "Low", value: 14 },
            ],
            unit: null,
          },
          children: [],
        },
        table: {
          type: "Table",
          props: {
            caption: "Recent work",
            columns: [
              { key: "title", label: "Title" },
              { key: "team", label: "Team" },
            ],
            rows: [{ title: "Rotate API keys", team: "Engineering" }],
            emptyText: null,
          },
          children: [],
        },
        timeline: {
          type: "Timeline",
          props: {
            items: [
              {
                title: "Rotate API keys",
                subtitle: "Engineering",
                meta: "Today",
                tone: "warning",
              },
            ],
            emptyText: null,
          },
          children: [],
        },
        alert: {
          type: "Alert",
          props: {
            title: "Heads up",
            description: "All counts match live database records.",
            tone: "info",
          },
          children: [],
        },
        tabs: {
          type: "Tabs",
          props: {
            value: { $bindState: "/activeTab" },
            defaultValue: "overview",
            tabs: [
              { value: "overview", label: "Overview" },
              { value: "details", label: "Details" },
            ],
          },
          children: ["heading", "bodyText"],
        },
        heading: {
          type: "Heading",
          props: { text: "Tab Section", level: "h3" },
          children: [],
        },
        bodyText: {
          type: "Text",
          props: { text: "Summary text", muted: true, size: "sm" },
          children: [],
        },
        form: {
          type: "Form",
          props: { title: "New Request", description: "Submit directly" },
          children: [
            "stack",
            "titleInput",
            "detailsArea",
            "teamSelect",
            "confirmBox",
            "submitBtn",
            "plainSubmitBtn",
          ],
        },
        stack: {
          type: "Stack",
          props: { direction: "horizontal", gap: "sm", align: "center" },
          children: [],
        },
        titleInput: {
          type: "Input",
          props: {
            label: "Title",
            value: { $bindState: "/form/title" },
            placeholder: "Short title",
            type: "text",
            required: true,
          },
          children: [],
        },
        detailsArea: {
          type: "Textarea",
          props: {
            label: "Details",
            value: { $bindState: "/form/details" },
            placeholder: "Describe the work",
            rows: 4,
            required: true,
          },
          children: [],
        },
        teamSelect: {
          type: "Select",
          props: {
            label: "Team",
            value: { $bindState: "/form/team" },
            placeholder: "Pick a team",
            options: [
              { label: "Operations", value: "operations" },
              { label: "Finance", value: "finance" },
            ],
            required: true,
          },
          children: [],
        },
        confirmBox: {
          type: "Checkbox",
          props: {
            label: "Confirm priority",
            checked: { $bindState: "/form/confirm" },
            description: "Acknowledge SLA",
          },
          children: [],
        },
        submitBtn: {
          type: "Button",
          props: {
            label: "Submit Action",
            variant: "default",
            type: "submit",
            disabled: false,
          },
          on: {
            press: {
              action: "submit_request",
              params: { title: { $state: "/form/title" } },
            },
          },
          children: [],
        },
        plainSubmitBtn: {
          type: "Button",
          props: {
            label: "Plain Submit",
            variant: "outline",
            type: "submit",
            disabled: false,
          },
          children: [],
        },
      },
    };

    const html = renderToStaticMarkup(<GeneratedUI spec={spec} />);

    expect(html).toContain("Operations Overview");
    expect(html).toContain("Total Requests");
    expect(html).toContain("42");
    expect(html).toContain("SLA Compliance");
    expect(html).toContain("Healthy");
    expect(html).toContain("By Team");
    expect(html).toContain("Weekly Volume");
    expect(html).toContain("Priority Mix");
    expect(html).toContain("Rotate API keys");
    expect(html).toContain("Heads up");
    expect(html).toContain("Overview");
    expect(html).toContain("Provision VPN");
    expect(html).toContain('data-slot="native-select"');
    expect(html).toContain("Confirm priority");
    // Bound press button renders type="button", unbound submit button renders type="submit".
    expect(html).toMatch(/type="button"[^>]*>Submit Action<\/button>/);
    expect(html).toMatch(/type="submit"[^>]*>Plain Submit<\/button>/);
  });

  test("safely defaults missing array props without crashing", () => {
    const partialSpec: Spec = {
      root: "page",
      elements: {
        page: {
          type: "Page",
          props: { title: "Partial Stream", subtitle: null },
          children: ["tbl", "bar", "line", "pie", "tl", "tabs", "sel"],
        },
        tbl: { type: "Table", props: {}, children: [] },
        bar: { type: "BarChart", props: {}, children: [] },
        line: { type: "LineChart", props: {}, children: [] },
        pie: { type: "PieChart", props: {}, children: [] },
        tl: { type: "Timeline", props: {}, children: [] },
        tabs: { type: "Tabs", props: {}, children: [] },
        sel: { type: "Select", props: { label: "Team" }, children: [] },
      },
    };

    const html = renderToStaticMarkup(<GeneratedUI spec={partialSpec} />);

    expect(html).toContain("Partial Stream");
    expect(html).toContain("No data available.");
    expect(html).toContain("No chart data available.");
    expect(html).toContain("No timeline events.");
    expect(html).toContain("Team");
  });

  test("renders an empty placeholder option for Select when placeholder is null and value is empty, and guards NaN Progress", () => {
    const spec: Spec = {
      root: "page",
      elements: {
        page: {
          type: "Page",
          props: { title: "Edge Controls", subtitle: null },
          children: ["sel", "prog", "tbl"],
        },
        sel: {
          type: "Select",
          props: {
            label: "Priority",
            value: "",
            placeholder: null,
            options: [
              { label: "Low", value: "low" },
              { label: "High", value: "high" },
              null,
            ],
            required: true,
          },
          children: [],
        },
        prog: {
          type: "Progress",
          props: { label: "Health", value: Number.NaN, caption: null },
          children: [],
        },
        tbl: {
          type: "Table",
          props: {
            caption: null,
            columns: [{ key: "title", label: "Title" }, null],
            rows: [{ title: "Row 1" }],
            emptyText: null,
          },
          children: [],
        },
      },
    };

    const html = renderToStaticMarkup(<GeneratedUI spec={spec} />);
    expect(html).toMatch(
      /<option[^>]*value=""[^>]*selected=""[^>]*>Select an option\.\.\.<\/option>/,
    );
    expect(html).not.toContain("NaN");
    expect(html).toContain("0%");
    expect(html).toContain("Row 1");
  });

  test("renders actionable 'No page came back' fallback when finished with no valid root", () => {
    const emptyHtml = renderToStaticMarkup(
      <GeneratedUI spec={{ root: "", elements: {} }} loading={false} />,
    );

    expect(emptyHtml).toContain("No page came back");
    expect(emptyHtml).toContain("[/api/generate] stream diagnostics");

    const streamingHtml = renderToStaticMarkup(
      <GeneratedUI spec={{ root: "", elements: {} }} loading={true} />,
    );
    expect(streamingHtml).toContain("Generating interface...");
    expect(streamingHtml).not.toContain("No page came back");
  });

  test("applies w-full min-w-0 to structural block containers and break-words to Metric labels while keeping inline controls natural width", () => {
    const spec: Spec = {
      root: "page",
      elements: {
        page: {
          type: "Page",
          props: { title: "Layout Guard", subtitle: null },
          children: ["vstack", "hstack"],
        },
        vstack: {
          type: "Stack",
          props: { direction: "vertical", gap: "md", align: "start" },
          children: ["grid", "card", "alert", "progress", "form"],
        },
        hstack: {
          type: "Stack",
          props: { direction: "horizontal", gap: "sm", align: "center" },
          children: ["badge", "button"],
        },
        grid: {
          type: "Grid",
          props: { cols: 3, gap: "md" },
          children: ["metric"],
        },
        metric: {
          type: "Metric",
          props: {
            label: "Average Resolution Turnaround Time",
            value: 14,
            hint: "Long explanatory hint",
            tone: "info",
          },
          children: [],
        },
        card: {
          type: "Card",
          props: { title: "Summary", description: "Long description text" },
          children: ["table", "bar", "line", "pie", "timeline", "tabs"],
        },
        table: {
          type: "Table",
          props: {
            caption: null,
            columns: [{ key: "name", label: "Name" }],
            rows: [{ name: "Row A" }],
            emptyText: null,
          },
          children: [],
        },
        bar: {
          type: "BarChart",
          props: {
            title: "Bars",
            data: [{ label: "A", value: 3 }],
            unit: null,
          },
          children: [],
        },
        line: {
          type: "LineChart",
          props: {
            title: "Line",
            data: [{ label: "A", value: 3 }],
            unit: null,
          },
          children: [],
        },
        pie: {
          type: "PieChart",
          props: { title: "Pie", data: [{ label: "A", value: 3 }], unit: null },
          children: [],
        },
        timeline: {
          type: "Timeline",
          props: {
            items: [
              { title: "Shipped", subtitle: null, meta: null, tone: "success" },
            ],
            emptyText: null,
          },
          children: [],
        },
        tabs: {
          type: "Tabs",
          props: {
            value: null,
            defaultValue: "all",
            tabs: [{ value: "all", label: "All" }],
          },
          children: [],
        },
        alert: {
          type: "Alert",
          props: { title: "Notice", description: "Details", tone: "info" },
          children: [],
        },
        progress: {
          type: "Progress",
          props: { label: "Done", value: 50, caption: null },
          children: [],
        },
        form: {
          type: "Form",
          props: { title: "Form", description: null },
          children: [],
        },
        badge: {
          type: "Badge",
          props: { label: "Active", tone: "success" },
          children: [],
        },
        button: {
          type: "Button",
          props: {
            label: "Click",
            variant: "default",
            type: "button",
            disabled: false,
          },
          children: [],
        },
      },
    };

    const html = renderToStaticMarkup(<GeneratedUI spec={spec} />);

    // Structural block containers include w-full and min-w-0.
    expect(html).toMatch(
      /data-slot="gen-page"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(
      /data-slot="gen-stack"[^>]*class="[^"]*w-full[^"]*min-w-0[^"]*flex-col/,
    );
    expect(html).toMatch(
      /data-slot="gen-grid"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(/data-slot="card"[^>]*class="[^"]*w-full[^"]*min-w-0/);
    expect(html).toMatch(
      /data-slot="gen-progress"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(
      /data-slot="alert"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(
      /data-slot="gen-bar-chart"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(
      /data-slot="gen-line-chart"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(
      /data-slot="gen-pie-chart"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(
      /data-slot="gen-timeline"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(/data-slot="tabs"[^>]*class="[^"]*w-full[^"]*min-w-0/);
    expect(html).toMatch(
      /data-slot="gen-form"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(
      /class="[^"]*w-full[^"]*min-w-0[^"]*rounded-lg border border-border"><div data-slot="table-container"/,
    );

    // Metric card and CardDescription wrap cleanly with min-w-0 and break-words.
    expect(html).toMatch(
      /data-slot="gen-metric"[^>]*class="[^"]*w-full[^"]*min-w-0/,
    );
    expect(html).toMatch(
      /data-slot="card-description"[^>]*class="[^"]*min-w-0[^"]*break-words[^"]*">Average Resolution Turnaround Time/,
    );

    // Inline controls (Badge, Button) keep natural width without w-full.
    const badgeTag = html.match(/<span[^>]*data-slot="badge"[^>]*>/)?.[0] ?? "";
    expect(badgeTag).not.toContain("w-full");
    const buttonTag =
      html.match(/<button[^>]*data-slot="button"[^>]*>/)?.[0] ?? "";
    expect(buttonTag).not.toContain("w-full");
  });

  test("initializes bound Tabs state to defaultValue so visible-filtered panels render and preserves client-bound keys across spec.state patches", () => {
    const store = createStateStore({});
    const spec: Spec = {
      root: "page",
      state: {
        summaryTitle: "Live Queue",
      },
      elements: {
        page: {
          type: "Page",
          props: { title: "Request Timeline", subtitle: null },
          children: ["tabs"],
        },
        tabs: {
          type: "Tabs",
          props: {
            value: { $bindState: "/activeTab" },
            defaultValue: "open",
            tabs: [
              { value: "open", label: "Open" },
              { value: "done", label: "Done" },
            ],
          },
          children: ["openTimeline", "doneTimeline"],
        },
        openTimeline: {
          type: "Timeline",
          visible: { $state: "/activeTab", eq: "open" },
          props: {
            items: [
              {
                title: "Open VPN request",
                subtitle: "Operations",
                meta: "Today",
                tone: "warning",
              },
            ],
            emptyText: null,
          },
          children: [],
        },
        doneTimeline: {
          type: "Timeline",
          visible: { $state: "/activeTab", eq: "done" },
          props: {
            items: [
              {
                title: "Completed audit task",
                subtitle: "Finance",
                meta: "Yesterday",
                tone: "success",
              },
            ],
            emptyText: null,
          },
          children: [],
        },
      },
    };

    const capturedEffects: Array<() => void | (() => void)> = [];
    effectCaptureRef.current = capturedEffects;

    try {
      // Initial render before effects run: /activeTab is unset, so neither panel is visible yet.
      const beforeSyncHtml = renderToStaticMarkup(
        <GeneratedUI spec={spec} store={store} />,
      );
      expect(beforeSyncHtml).not.toContain("Open VPN request");
      expect(beforeSyncHtml).not.toContain("Completed audit task");

      // Simulate React committing child effects (TabsField) before parent effects (GeneratedUI).
      for (const effect of [...capturedEffects].reverse()) {
        effect();
      }
    } finally {
      effectCaptureRef.current = null;
    }

    // TabsField initialized /activeTab and GeneratedUI synced spec.state without clearing /activeTab.
    expect(store.get("/activeTab")).toBe("open");
    expect(store.get("/summaryTitle")).toBe("Live Queue");

    const afterSyncHtml = renderToStaticMarkup(
      <GeneratedUI spec={spec} store={store} />,
    );
    expect(afterSyncHtml).toContain("Open VPN request");
    expect(afterSyncHtml).not.toContain("Completed audit task");

    // Incremental spec.state updates only clear keys removed from spec.state and keep client-bound keys intact.
    store.update({
      "/form": { title: "Draft request" },
      "/submitResult": { status: "success", message: "Submitted" },
    });

    const appliedKeys = applyStateSnapshot(
      store,
      { summaryTitle: "Updated Queue", extraMetric: 7 },
      new Set(["summaryTitle"]),
    );
    expect(store.get("/summaryTitle")).toBe("Updated Queue");
    expect(store.get("/extraMetric")).toBe(7);
    expect(store.get("/activeTab")).toBe("open");
    expect(store.get("/form")).toEqual({ title: "Draft request" });
    expect(store.get("/submitResult")).toEqual({
      status: "success",
      message: "Submitted",
    });

    // Removing summaryTitle from spec.state clears only summaryTitle, leaving client-bound keys untouched.
    applyStateSnapshot(store, { extraMetric: 9 }, appliedKeys);
    expect(store.get("/summaryTitle")).toBeUndefined();
    expect(store.get("/extraMetric")).toBe(9);
    expect(store.get("/activeTab")).toBe("open");
    expect(store.get("/form")).toEqual({ title: "Draft request" });
    expect(store.get("/submitResult")).toEqual({
      status: "success",
      message: "Submitted",
    });
  });
});

describe("submit_request action handler", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("validates payload with CreateRequestSchema before calling fetch", async () => {
    const fetchMock = vi.fn();
    const store = createStateStore({});
    const setState = (
      updater: (prev: Record<string, unknown>) => Record<string, unknown>,
    ) => {
      const next = updater(store.getSnapshot());
      store.update(
        Object.fromEntries(
          Object.entries(next).map(([key, value]) => [`/${key}`, value]),
        ),
      );
    };

    const handler = createSubmitRequestHandler({
      fetchImpl: fetchMock as unknown as typeof globalThis.fetch,
    });

    await handler(
      {
        title: "No",
        details: "Short",
        team: "operations",
        priority: "high",
      },
      setState,
      store.getSnapshot(),
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.get("/submitResult")).toEqual(
      expect.objectContaining({
        status: "error",
        message: expect.stringContaining("Title must be at least 3 characters"),
      }),
    );
  });

  test("enforces concurrency double-submit lock and writes success outcome to /submitResult", async () => {
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const store = createStateStore({});
    const setState = (
      updater: (prev: Record<string, unknown>) => Record<string, unknown>,
    ) => {
      const next = updater(store.getSnapshot());
      store.update(
        Object.fromEntries(
          Object.entries(next).map(([key, value]) => [`/${key}`, value]),
        ),
      );
    };

    const handler = createSubmitRequestHandler({
      fetchImpl: fetchMock as unknown as typeof globalThis.fetch,
    });

    const payload = {
      title: "Upgrade staging database",
      details: "Migrate staging Postgres instance to the latest minor release.",
      team: "engineering",
      priority: "high",
    };

    const first = handler(payload, setState, store.getSnapshot());
    const second = handler(payload, setState, store.getSnapshot());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.get("/submitResult")).toEqual({
      status: "submitting",
      message: "Submitting work request...",
    });

    resolveFetch(
      new Response(
        JSON.stringify({
          request: { id: "11111111-1111-4111-8111-111111111111" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );

    await Promise.all([first, second]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.get("/submitResult")).toEqual({
      status: "success",
      message: "Request submitted (ID: 11111111-1111-4111-8111-111111111111).",
      requestId: "11111111-1111-4111-8111-111111111111",
    });

    // Lock releases after completion so subsequent submissions work.
    const nextFetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: "Server busy" }), {
          status: 500,
          headers: { "content-type": "application/json" },
        }),
    );
    const errorHandler = createSubmitRequestHandler({
      fetchImpl: nextFetchMock as unknown as typeof globalThis.fetch,
    });
    await errorHandler(payload, setState, store.getSnapshot());
    expect(store.get("/submitResult")).toEqual({
      status: "error",
      message: "Server busy",
    });
  });

  test("skips writing stale /submitResult after abort or unmount", async () => {
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const store = createStateStore({});
    const setState = (
      updater: (prev: Record<string, unknown>) => Record<string, unknown>,
    ) => {
      const next = updater(store.getSnapshot());
      store.update(
        Object.fromEntries(
          Object.entries(next).map(([key, value]) => [`/${key}`, value]),
        ),
      );
    };

    const controller = new AbortController();
    let active = true;
    const handler = createSubmitRequestHandler({
      fetchImpl: fetchMock as unknown as typeof globalThis.fetch,
      getSignal: () => controller.signal,
      isActive: () => active,
    });

    const pending = handler(
      {
        title: "Stale submit",
        details: "Should not overwrite state after unmount.",
        team: "operations",
        priority: "medium",
      },
      setState,
      store.getSnapshot(),
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/requests",
      expect.objectContaining({ signal: controller.signal }),
    );

    // Simulate switching preset / unmounting ActionsBridge and clearing store before response returns.
    active = false;
    controller.abort();
    store.update({ "/submitResult": undefined });

    resolveFetch(
      new Response(
        JSON.stringify({
          request: { id: "22222222-2222-4222-8222-222222222222" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );

    await pending;
    expect(store.get("/submitResult")).toBeUndefined();
  });
});
