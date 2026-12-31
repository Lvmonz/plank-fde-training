"use client";

import * as React from "react";
import {
  createStateStore,
  useUIStream,
  type Spec,
  type StateStore,
} from "@json-render/react";
import {
  ClipboardList,
  Clock,
  LayoutDashboard,
  RotateCcw,
  Send,
  Sparkles,
  Square,
} from "lucide-react";

import { GeneratedUI } from "@/components/generated-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export interface DashboardPreset {
  id: "operations-dashboard" | "intake-form" | "request-timeline";
  label: string;
  description: string;
  prompt: string;
}

export const DASHBOARD_PRESETS: readonly DashboardPreset[] = [
  {
    id: "operations-dashboard",
    label: "Operations dashboard",
    description: "KPI summary, team/status charts, and latest requests table.",
    prompt:
      "Build an operations dashboard using the live WorkBot request summary. Show top KPI Metric tiles for total, open, in progress, and done requests, a BarChart of requests by team, a PieChart of requests by priority, and a Table listing the latest requests with title, team, priority, and status.",
  },
  {
    id: "intake-form",
    label: "Intake form",
    description: "Interactive work request form wired to submit_request.",
    prompt:
      "Build a WorkBot work request intake form using Form, Input, Textarea, Select (for team and priority using allowed WorkBot values), Checkbox confirmation, and a submit Button wired to the submit_request action via on.press. Bind every field with $bindState under /form/... and show an Alert bound to /submitResult/message when /submitResult/status is present.",
  },
  {
    id: "request-timeline",
    label: "Request timeline",
    description: "Chronological activity timeline and progress breakdown.",
    prompt:
      "Build a request timeline view from the live WorkBot request summary. Include Progress bars showing completion and active workload percentages, Tabs to organize status focus, and a chronological Timeline of the latest work requests with team, priority, and status tone.",
  },
] as const;

function hasUsableSpec(spec: Spec | null): spec is Spec {
  if (!spec || typeof spec.root !== "string" || spec.root.length === 0) {
    return false;
  }
  if (
    !spec.elements ||
    typeof spec.elements !== "object" ||
    Array.isArray(spec.elements)
  ) {
    return false;
  }
  if (!Object.hasOwn(spec.elements, spec.root)) {
    return false;
  }
  const rootElement = spec.elements[spec.root];
  return Boolean(
    rootElement &&
    typeof rootElement === "object" &&
    !Array.isArray(rootElement) &&
    typeof rootElement.type === "string" &&
    rootElement.type.length > 0,
  );
}

export function buildFollowUpSpec(spec: Spec, store: StateStore): Spec {
  const stateSnapshot = structuredClone(store.getSnapshot());
  const nextSpec: Spec = {
    root: spec.root,
    elements: structuredClone(spec.elements),
  };
  if (Object.keys(stateSnapshot).length > 0) {
    nextSpec.state = stateSnapshot;
  }
  return nextSpec;
}

function clearStore(store: StateStore): void {
  const prev = store.getSnapshot();
  const updates: Record<string, unknown> = {};
  for (const key of Object.keys(prev)) {
    updates[`/${key}`] = undefined;
  }
  if (Object.keys(updates).length > 0) {
    store.update(updates);
  }
}

function renderPresetIcon(id: DashboardPreset["id"]) {
  switch (id) {
    case "operations-dashboard":
      return <LayoutDashboard aria-hidden="true" className="size-4 shrink-0" />;
    case "intake-form":
      return <ClipboardList aria-hidden="true" className="size-4 shrink-0" />;
    case "request-timeline":
      return <Clock aria-hidden="true" className="size-4 shrink-0" />;
  }
}

interface GeneratorWorkbenchProps {
  prompt: string;
  onPromptChange: (value: string) => void;
  onAbortAndReset: () => void;
}

function GeneratorWorkbench({
  prompt,
  onPromptChange,
  onAbortAndReset,
}: GeneratorWorkbenchProps) {
  const [store] = React.useState<StateStore>(() => createStateStore({}));

  const { spec, isStreaming, error, send, clear } = useUIStream({
    api: "/api/generate",
  });

  const [hasSubmitted, setHasSubmitted] = React.useState(false);
  const [lastPrompt, setLastPrompt] = React.useState("");
  const retryContextRef = React.useRef({ prompt, lastPrompt, isStreaming });

  React.useEffect(() => {
    retryContextRef.current = { prompt, lastPrompt, isStreaming };
  }, [isStreaming, lastPrompt, prompt]);

  const canFollowUp = hasUsableSpec(spec);

  const runFreshGeneration = React.useCallback(
    async (nextPrompt: string) => {
      const trimmed = nextPrompt.trim();
      if (!trimmed) {
        return;
      }
      clearStore(store);
      setHasSubmitted(true);
      setLastPrompt(trimmed);
      await send(trimmed);
    },
    [send, store],
  );

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isStreaming) {
      return;
    }
    setHasSubmitted(true);
    setLastPrompt(trimmed);

    if (canFollowUp) {
      const previousSpec = buildFollowUpSpec(spec, store);
      await send(trimmed, { previousSpec });
      return;
    }

    clearStore(store);
    await send(trimmed);
  };

  const handlePresetClick = (preset: DashboardPreset) => {
    if (isStreaming) {
      return;
    }
    onPromptChange(preset.prompt);
    void runFreshGeneration(preset.prompt);
  };

  const handleStopOrReset = () => {
    clearStore(store);
    clear();
    setHasSubmitted(false);
    // Remounting the stream session aborts any in-flight fetch via useUIStream cleanup.
    onAbortAndReset();
  };

  const handleRetry = React.useCallback(() => {
    const current = retryContextRef.current;
    const retryPrompt = current.lastPrompt || current.prompt.trim();
    if (!retryPrompt || current.isStreaming) {
      return;
    }
    void runFreshGeneration(retryPrompt);
  }, [runFreshGeneration]);

  return (
    <div data-slot="generator" className="space-y-6">
      <section
        aria-label="Prompt workbench"
        className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5"
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Sparkles
                aria-hidden="true"
                className="size-4 text-muted-foreground"
              />
              <span>Start with a scenario or describe a custom view</span>
            </h2>
            {canFollowUp && !isStreaming ? (
              <span className="text-xs text-muted-foreground">
                Follow-up prompts patch the current view in place
              </span>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Dashboard presets"
            className="grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            {DASHBOARD_PRESETS.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                variant="outline"
                size="sm"
                disabled={isStreaming}
                onClick={() => handlePresetClick(preset)}
                className="h-auto justify-start px-3 py-2 text-left whitespace-normal"
              >
                <span className="flex items-start gap-2">
                  {renderPresetIcon(preset.id)}
                  <span className="min-w-0">
                    <span className="block font-medium text-foreground">
                      {preset.label}
                    </span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {preset.description}
                    </span>
                  </span>
                </span>
              </Button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="dashboard-prompt"
              className="block text-sm font-medium text-foreground"
            >
              {canFollowUp ? "Refine generated view" : "Prompt"}
            </label>
            <Textarea
              id="dashboard-prompt"
              name="prompt"
              rows={3}
              value={prompt}
              disabled={isStreaming}
              onChange={(event) => onPromptChange(event.target.value)}
              placeholder={
                canFollowUp
                  ? "Ask for a change (e.g., highlight high-priority requests or add a team filter)..."
                  : "Describe the dashboard, intake form, or timeline you want to generate..."
              }
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {isStreaming
                ? "Streaming UI patches from live WorkBot request data..."
                : "Grounded in real-time WorkBot request counts and recent records."}
            </p>
            <div className="flex items-center gap-2">
              {isStreaming ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleStopOrReset}
                  aria-label="Stop and reset generation"
                >
                  <Square aria-hidden="true" className="size-3.5" />
                  Stop / Reset
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleStopOrReset}
                  disabled={!hasSubmitted && !spec && !error}
                >
                  <RotateCcw aria-hidden="true" className="size-3.5" />
                  Reset
                </Button>
              )}

              <Button
                type="submit"
                size="sm"
                disabled={isStreaming || prompt.trim().length === 0}
              >
                <Send aria-hidden="true" className="size-3.5" />
                {canFollowUp ? "Update View" : "Generate"}
              </Button>
            </div>
          </div>
        </form>
      </section>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Generation failed</AlertTitle>
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      ) : null}

      {hasSubmitted || spec || isStreaming ? (
        <section aria-label="Generated dashboard" className="space-y-4">
          <GeneratedUI
            spec={spec}
            loading={isStreaming}
            store={store}
            onRetry={handleRetry}
          />
        </section>
      ) : (
        <section
          aria-label="Empty workbench"
          className="rounded-xl border border-dashed border-border p-8 text-center"
        >
          <p className="text-sm font-medium text-foreground">
            Choose a preset above or enter a prompt to generate a live view.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Once rendered, send follow-up prompts to iterate on the current UI
            without losing form or tab state.
          </p>
        </section>
      )}
    </div>
  );
}

export function Generator() {
  const [sessionId, setSessionId] = React.useState(0);
  const [prompt, setPrompt] = React.useState("");

  const handleAbortAndReset = React.useCallback(() => {
    setSessionId((prev) => prev + 1);
  }, []);

  return (
    <GeneratorWorkbench
      key={sessionId}
      prompt={prompt}
      onPromptChange={setPrompt}
      onAbortAndReset={handleAbortAndReset}
    />
  );
}
