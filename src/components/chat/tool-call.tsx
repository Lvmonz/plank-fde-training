"use client";

import { useState } from "react";
import {
  getToolName,
  isToolUIPart,
  type DynamicToolUIPart,
  type ToolUIPart,
} from "ai";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type AnyToolUIPart = ToolUIPart | DynamicToolUIPart;

export interface ToolCallProps {
  part: AnyToolUIPart;
  defaultOpen?: boolean;
}

interface ToolLabels {
  running: string;
  done: string;
  failed: string;
  displayName: string;
}

const TOOL_LABELS: Record<string, ToolLabels> = {
  calculator: {
    running: "Calculating...",
    done: "Calculated",
    failed: "Calculation failed",
    displayName: "Calculator",
  },
  read_url: {
    running: "Reading page...",
    done: "Read page",
    failed: "Failed to read page",
    displayName: "Read URL",
  },
  web_search: {
    running: "Searching the web...",
    done: "Searched the web",
    failed: "Web search failed",
    displayName: "Web Search",
  },
  save_note: {
    running: "Saving note...",
    done: "Saved note",
    failed: "Failed to save note",
    displayName: "Save Note",
  },
};

function getToolLabels(name: string): ToolLabels {
  return (
    TOOL_LABELS[name] ?? {
      running: `Running ${name}...`,
      done: `Ran ${name}`,
      failed: `${name} failed`,
      displayName: name,
    }
  );
}

function formatPayload(value: unknown): string {
  if (value === undefined) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function truncateInline(value: string, maxLength = 88): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function summarizeInput(name: string, input: unknown): string {
  if (!input || typeof input !== "object") {
    return input === undefined ? "" : truncateInline(String(input));
  }

  const record = input as Record<string, unknown>;
  if (name === "calculator" && typeof record.expression === "string") {
    return truncateInline(record.expression);
  }
  if (name === "read_url" && typeof record.url === "string") {
    return truncateInline(record.url);
  }
  if (name === "web_search" && typeof record.query === "string") {
    return truncateInline(record.query);
  }
  if (name === "save_note" && typeof record.title === "string") {
    return truncateInline(record.title);
  }

  return truncateInline(formatPayload(input));
}

function summarizeOutput(output: unknown): string {
  if (output === undefined || output === null) {
    return "";
  }
  if (typeof output === "string") {
    return truncateInline(output);
  }
  return truncateInline(formatPayload(output));
}

export function ToolCall({ part, defaultOpen = false }: ToolCallProps) {
  const [open, setOpen] = useState(defaultOpen);

  if (!isToolUIPart(part)) {
    return null;
  }

  const name = getToolName(part);
  const labels = getToolLabels(name);

  let statusLabel: string;
  let summaryText = "";
  let toneClass = "border-border bg-muted/40 text-foreground";
  let statusIcon: React.ReactNode;
  let errorDetail: string | undefined;
  let outputDetail: string | undefined;

  switch (part.state) {
    case "input-streaming":
    case "input-available": {
      statusLabel = labels.running;
      const streamingInput =
        part.input !== undefined
          ? part.input
          : part.state === "input-streaming"
            ? part.rawInput
            : undefined;
      summaryText = summarizeInput(name, streamingInput);
      statusIcon = (
        <Loader2
          aria-hidden="true"
          className="size-3.5 shrink-0 animate-spin text-muted-foreground"
        />
      );
      break;
    }
    case "approval-requested": {
      statusLabel = `Approval requested · ${labels.displayName}`;
      summaryText =
        part.approval.requestReason ?? summarizeInput(name, part.input);
      toneClass = "border-amber-500/30 bg-amber-500/5 text-foreground";
      statusIcon = (
        <ShieldAlert
          aria-hidden="true"
          className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
        />
      );
      break;
    }
    case "approval-responded": {
      statusLabel = part.approval.approved
        ? `Approval granted · ${labels.displayName}`
        : `Approval denied · ${labels.displayName}`;
      summaryText = part.approval.reason ?? summarizeInput(name, part.input);
      toneClass = part.approval.approved
        ? "border-border bg-muted/40 text-foreground"
        : "border-destructive/40 bg-destructive/5 text-destructive";
      statusIcon = part.approval.approved ? (
        <ShieldCheck
          aria-hidden="true"
          className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
        />
      ) : (
        <Ban
          aria-hidden="true"
          className="size-3.5 shrink-0 text-destructive"
        />
      );
      break;
    }
    case "output-available": {
      statusLabel = labels.done;
      summaryText = summarizeOutput(part.output);
      outputDetail = formatPayload(part.output);
      statusIcon = (
        <CheckCircle2
          aria-hidden="true"
          className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
        />
      );
      break;
    }
    case "output-error": {
      statusLabel = labels.failed;
      summaryText = part.errorText || "Tool execution failed.";
      errorDetail = summaryText;
      toneClass = "border-destructive/40 bg-destructive/5 text-destructive";
      statusIcon = (
        <AlertCircle
          aria-hidden="true"
          className="size-3.5 shrink-0 text-destructive"
        />
      );
      break;
    }
    case "output-denied": {
      statusLabel = `${labels.displayName} denied`;
      summaryText = part.approval.reason ?? "Tool execution was denied.";
      errorDetail = summaryText;
      toneClass = "border-destructive/40 bg-destructive/5 text-destructive";
      statusIcon = (
        <Ban
          aria-hidden="true"
          className="size-3.5 shrink-0 text-destructive"
        />
      );
      break;
    }
  }

  const inputDetail = formatPayload(
    part.input !== undefined
      ? part.input
      : part.state === "input-streaming"
        ? part.rawInput
        : undefined,
  );

  return (
    <div
      data-slot="tool-call"
      data-tool-name={name}
      data-tool-state={part.state}
      className={cn("rounded-lg border text-xs transition-colors", toneClass)}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {statusIcon}
        <span className="shrink-0 font-medium">{statusLabel}</span>
        {summaryText ? (
          <span
            className={cn(
              "min-w-0 flex-1 truncate font-mono text-[11px]",
              part.state === "output-error" || part.state === "output-denied"
                ? "text-destructive"
                : "text-muted-foreground",
            )}
          >
            {summaryText}
          </span>
        ) : (
          <span className="flex-1" />
        )}
        {open ? (
          <ChevronDown
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        ) : (
          <ChevronRight
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        )}
      </button>

      {open ? (
        <div className="space-y-2.5 border-t border-border/70 px-3 py-2.5 text-foreground">
          {inputDetail ? (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground uppercase">
                Input
              </p>
              <pre className="overflow-x-auto rounded-md bg-background/80 p-2 font-mono text-[11px] leading-relaxed text-foreground">
                {inputDetail}
              </pre>
            </div>
          ) : null}

          {outputDetail ? (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground uppercase">
                Output
              </p>
              <pre className="max-h-60 overflow-auto rounded-md bg-background/80 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-foreground">
                {outputDetail}
              </pre>
            </div>
          ) : null}

          {errorDetail ? (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-destructive uppercase">
                Error
              </p>
              <pre className="overflow-x-auto rounded-md bg-destructive/10 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-destructive">
                {errorDetail}
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
