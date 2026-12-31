import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { refreshMock, visitorIdMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  visitorIdMock: vi.fn<() => Promise<string | undefined>>(),
}));

vi.mock("next/cache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/cache")>();
  return {
    ...actual,
    refresh: refreshMock,
  };
});

vi.mock("@/lib/visitor", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/visitor")>();
  return {
    ...actual,
    visitorId: visitorIdMock,
  };
});

import { query } from "@/lib/db";
import { listMemories, remember } from "@/lib/memory";

import { forgetAllMemoriesAction, forgetMemoryAction } from "./actions";
import { MemorySettingsContent, MemorySettingsView } from "./memory-settings";
import SettingsPage from "./page";

interface ElementWithProps {
  children?: ReactNode;
  action?: () => Promise<void>;
  "data-forget-id"?: string;
  "data-forget-all"?: string;
}

function collectElements(
  node: ReactNode,
  predicate: (el: ReactElement<ElementWithProps>) => boolean,
  found: Array<ReactElement<ElementWithProps>> = [],
): Array<ReactElement<ElementWithProps>> {
  if (Array.isArray(node)) {
    for (const child of node) {
      collectElements(child, predicate, found);
    }
    return found;
  }

  if (isValidElement<ElementWithProps>(node)) {
    if (predicate(node)) {
      found.push(node);
    }
    if (node.props.children) {
      collectElements(node.props.children, predicate, found);
    }
  }

  return found;
}

describe("Settings memory page and visitor-scoped forget server actions", () => {
  beforeEach(async () => {
    await query("DELETE FROM memories");
    refreshMock.mockClear();
    visitorIdMock.mockReset();
  });

  test("renders SettingsPage static shell with Memory Settings heading and /admin/settings link", () => {
    const html = renderToStaticMarkup(<SettingsPage />);

    expect(html).toContain("Memory Settings");
    expect(html).toContain("Admin Settings");
    expect(html).toContain('href="/admin/settings"');
    expect(html).toContain('href="/settings"');
  });

  test("renders empty state when visitor cookie is missing and never reads other visitors' memories", async () => {
    await remember("visitor-other", [
      {
        kind: "preference",
        text: "The person prefers concise bullet summaries.",
      },
    ]);
    visitorIdMock.mockResolvedValue(undefined);

    const element = await MemorySettingsContent();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("No saved memories yet");
    expect(html).toContain('href="/chat"');
    expect(html).not.toContain("The person prefers concise bullet summaries.");
    expect(html).not.toContain("Forget all");
  });

  test("renders only the active visitor's memories grouped by preference, entity, and case", async () => {
    const aliceMemories = await remember("visitor-alice", [
      {
        kind: "case",
        text: "The person is migrating billing webhooks to HMAC-SHA256.",
      },
      {
        kind: "preference",
        text: "The person prefers bullet-point status updates.",
      },
      {
        kind: "entity",
        text: "The person leads the platform engineering team.",
      },
    ]);
    await remember("visitor-bob", [
      {
        kind: "entity",
        text: "The person works in legal compliance.",
      },
    ]);

    visitorIdMock.mockResolvedValue("visitor-alice");

    const element = await MemorySettingsContent();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("3 saved memories");
    expect(html).toContain("Forget all");
    expect(html).toContain('data-memory-group="preference"');
    expect(html).toContain('data-memory-group="entity"');
    expect(html).toContain('data-memory-group="case"');

    // Groups render in canonical order: preference -> entity -> case.
    expect(html.indexOf('data-memory-group="preference"')).toBeLessThan(
      html.indexOf('data-memory-group="entity"'),
    );
    expect(html.indexOf('data-memory-group="entity"')).toBeLessThan(
      html.indexOf('data-memory-group="case"'),
    );

    for (const memory of aliceMemories) {
      expect(html).toContain(memory.text);
      expect(html).toContain(`data-forget-id="${memory.id}"`);
    }

    expect(html).not.toContain("The person works in legal compliance.");
  });

  test("invoking a memory Forget form action deletes only that memory and refreshes", async () => {
    const [first, second] = await remember("visitor-alice", [
      {
        kind: "preference",
        text: "The person prefers dark mode dashboards.",
      },
      {
        kind: "entity",
        text: "The person collaborates with the SRE on-call squad.",
      },
    ]);

    visitorIdMock.mockResolvedValue("visitor-alice");

    const view = MemorySettingsView({ memories: [first, second] });
    const forms = collectElements(view, (el) => el.type === "form");
    const forgetFirstForm = forms.find(
      (form) =>
        collectElements(form, (el) => el.props["data-forget-id"] === first.id)
          .length > 0,
    );

    expect(forgetFirstForm).toBeDefined();
    await forgetFirstForm?.props.action?.();

    const remaining = await listMemories("visitor-alice");
    expect(remaining.map((memory) => memory.id)).toEqual([second.id]);
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  test("forgetMemoryAction rejects invalid UUIDs, missing visitors, and cross-visitor IDs without refreshing", async () => {
    const [aliceMemory] = await remember("visitor-alice", [
      {
        kind: "entity",
        text: "The person manages quarterly SOC2 audits.",
      },
    ]);
    const [bobMemory] = await remember("visitor-bob", [
      {
        kind: "case",
        text: "The person is investigating PagerDuty webhook delays.",
      },
    ]);

    visitorIdMock.mockResolvedValue("visitor-alice");
    await forgetMemoryAction("not-a-uuid");
    await forgetMemoryAction("");
    await forgetMemoryAction(bobMemory.id);

    visitorIdMock.mockResolvedValue(undefined);
    await forgetMemoryAction(aliceMemory.id);

    expect((await listMemories("visitor-alice")).map((m) => m.id)).toEqual([
      aliceMemory.id,
    ]);
    expect((await listMemories("visitor-bob")).map((m) => m.id)).toEqual([
      bobMemory.id,
    ]);
    expect(refreshMock).not.toHaveBeenCalled();
  });

  test("forgetAllMemoriesAction deletes only the current visitor's memories and refreshes when rows were removed", async () => {
    await remember("visitor-alice", [
      {
        kind: "preference",
        text: "The person prefers UTC timestamps.",
      },
      {
        kind: "case",
        text: "The person is onboarding a new analytics pipeline.",
      },
    ]);
    const [bobMemory] = await remember("visitor-bob", [
      {
        kind: "entity",
        text: "The person belongs to the finance ops team.",
      },
    ]);

    visitorIdMock.mockResolvedValue(undefined);
    await forgetAllMemoriesAction();
    expect(refreshMock).not.toHaveBeenCalled();
    expect(await listMemories("visitor-alice")).toHaveLength(2);

    visitorIdMock.mockResolvedValue("visitor-alice");
    await forgetAllMemoriesAction();

    expect(await listMemories("visitor-alice")).toEqual([]);
    expect((await listMemories("visitor-bob")).map((m) => m.id)).toEqual([
      bobMemory.id,
    ]);
    expect(refreshMock).toHaveBeenCalledTimes(1);

    // Second call with no memories left is a no-op without calling refresh().
    await forgetAllMemoriesAction();
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });
});
