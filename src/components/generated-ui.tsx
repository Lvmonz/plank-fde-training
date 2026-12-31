"use client";

import * as React from "react";
import {
  ActionProvider,
  Renderer,
  StateProvider,
  ValidationProvider,
  VisibilityProvider,
  createStateStore,
  defineRegistry,
  useBoundProp,
  useStateStore,
  type SetState,
  type Spec,
  type StateModel,
  type StateStore,
} from "@json-render/react";
import type { UIElement } from "@json-render/core";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { catalog, type CatalogTone } from "@/lib/catalog";
import { CreateRequestSchema } from "@/lib/request-model";
import { cn } from "@/lib/utils";

const DEFAULT_MAX_DEPTH = 24;
const DEFAULT_MAX_NODES = 250;

const CHART_COLORS = [
  "#2563eb",
  "#0d9488",
  "#d97706",
  "#7c3aed",
  "#e11d48",
  "#0284c7",
] as const;

const TONE_BADGE_CLASSES: Record<CatalogTone, string> = {
  neutral: "border-border bg-muted text-foreground",
  info: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300",
  success:
    "border-green-200 bg-green-50 text-green-700 dark:border-green-500/30 dark:bg-green-500/15 dark:text-green-300",
  warning:
    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
  danger:
    "border-destructive/60 bg-destructive/10 text-destructive dark:border-destructive/50 dark:bg-destructive/20",
};

const TONE_ALERT_CLASSES: Record<CatalogTone, string> = {
  neutral: "",
  info: "border-blue-200 bg-blue-50/70 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200 [&_[data-slot=alert-description]]:text-blue-800/90 dark:[&_[data-slot=alert-description]]:text-blue-200/80",
  success:
    "border-green-200 bg-green-50/70 text-green-900 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-200 [&_[data-slot=alert-description]]:text-green-800/90 dark:[&_[data-slot=alert-description]]:text-green-200/80",
  warning:
    "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 [&_[data-slot=alert-description]]:text-amber-800/90 dark:[&_[data-slot=alert-description]]:text-amber-200/80",
  danger:
    "border-destructive/40 bg-destructive/5 text-destructive dark:border-destructive/50 dark:bg-destructive/15",
};

const TONE_METRIC_ACCENT: Record<CatalogTone, string> = {
  neutral: "text-foreground",
  info: "text-blue-600 dark:text-blue-400",
  success: "text-green-600 dark:text-green-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-destructive",
};

const TONE_DOT_CLASSES: Record<CatalogTone, string> = {
  neutral: "bg-muted-foreground",
  info: "bg-blue-500",
  success: "bg-green-500",
  warning: "bg-amber-500",
  danger: "bg-destructive",
};

function resolveTone(tone: CatalogTone | null | undefined): CatalogTone {
  if (
    tone === "info" ||
    tone === "success" ||
    tone === "warning" ||
    tone === "danger" ||
    tone === "neutral"
  ) {
    return tone;
  }
  return "neutral";
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isSafeKey(key: string): boolean {
  return key.length > 0 && !FORBIDDEN_KEYS.has(key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneValue<T>(value: T): T {
  return structuredClone(value);
}

function serializeStateSnapshot(
  state: Record<string, unknown> | undefined,
): string | null {
  if (!state) {
    return null;
  }
  try {
    return JSON.stringify(state);
  } catch {
    return null;
  }
}

export function sanitizeSpec(
  spec: Spec | null | undefined,
  maxDepth: number = DEFAULT_MAX_DEPTH,
  maxNodes: number = DEFAULT_MAX_NODES,
): Spec | null {
  if (!spec || typeof spec.root !== "string" || !isSafeKey(spec.root)) {
    return null;
  }
  if (!isPlainRecord(spec.elements)) {
    return null;
  }

  const rawElements = spec.elements as Record<string, UIElement | undefined>;
  if (!Object.hasOwn(rawElements, spec.root)) {
    return null;
  }
  const rootElement = rawElements[spec.root];
  if (
    !isPlainRecord(rootElement) ||
    typeof rootElement.type !== "string" ||
    rootElement.type.length === 0
  ) {
    return null;
  }

  const sanitizedElements: Record<string, UIElement> = Object.create(
    null,
  ) as Record<string, UIElement>;
  const depthLimit = Math.max(1, maxDepth);
  const nodeLimit = Math.max(1, maxNodes);
  let remainingNodes = nodeLimit;
  const ancestors = new Set<string>();

  const visit = (key: string, depth: number): boolean => {
    if (!isSafeKey(key) || depth > depthLimit || ancestors.has(key)) {
      return false;
    }

    if (!Object.hasOwn(rawElements, key)) {
      return false;
    }

    const source = rawElements[key];
    if (
      !isPlainRecord(source) ||
      typeof source.type !== "string" ||
      source.type.length === 0
    ) {
      return false;
    }

    if (Object.hasOwn(sanitizedElements, key)) {
      return true;
    }

    if (remainingNodes <= 0) {
      return false;
    }

    remainingNodes -= 1;
    ancestors.add(key);

    // Explicitly allowlist UIElement fields and strip `watch` to prevent silent state-triggered actions.
    const sanitized: UIElement = {
      type: source.type,
      props: isPlainRecord(source.props) ? { ...source.props } : {},
    };
    if (source.visible !== undefined) {
      sanitized.visible = source.visible as UIElement["visible"];
    }
    if (isPlainRecord(source.on)) {
      sanitized.on = source.on as UIElement["on"];
    }
    if (isPlainRecord(source.repeat)) {
      sanitized.repeat = source.repeat as UIElement["repeat"];
    }

    // Reserve slot in map before recursing so shared DAG refs do not double-count.
    sanitizedElements[key] = sanitized;

    const rawChildren = Array.isArray(source.children) ? source.children : [];
    const safeChildren: string[] = [];
    for (const childKey of rawChildren) {
      if (typeof childKey !== "string") {
        continue;
      }
      if (visit(childKey, depth + 1)) {
        safeChildren.push(childKey);
      }
    }
    sanitized.children = safeChildren;

    if (isPlainRecord(source.slots)) {
      const safeSlots: Record<string, string[]> = Object.create(null) as Record<
        string,
        string[]
      >;
      for (const [slotName, slotKeys] of Object.entries(source.slots)) {
        if (!isSafeKey(slotName) || !Array.isArray(slotKeys)) {
          continue;
        }
        const safeSlotKeys: string[] = [];
        for (const childKey of slotKeys) {
          if (typeof childKey !== "string") {
            continue;
          }
          if (visit(childKey, depth + 1)) {
            safeSlotKeys.push(childKey);
          }
        }
        safeSlots[slotName] = safeSlotKeys;
      }
      sanitized.slots = { ...safeSlots };
    }

    ancestors.delete(key);
    return true;
  };

  if (!visit(spec.root, 1)) {
    return null;
  }

  const nextSpec: Spec = {
    root: spec.root,
    elements: { ...sanitizedElements },
  };

  if (isPlainRecord(spec.state)) {
    nextSpec.state = cloneValue(spec.state);
  }

  return nextSpec;
}

export interface SubmitRequestResult {
  status: "submitting" | "success" | "error";
  message: string;
  requestId?: string;
}

interface SubmitRequestActionOptions {
  fetchImpl?: typeof globalThis.fetch;
  inFlightRef?: { current: boolean };
  getSignal?: () => AbortSignal | undefined;
  isActive?: () => boolean;
}

function readFormFallback(
  state: StateModel,
  field: "title" | "details" | "team" | "priority",
): unknown {
  const form = isPlainRecord(state.form) ? state.form : undefined;
  return form?.[field];
}

export function createSubmitRequestHandler(
  options: SubmitRequestActionOptions = {},
) {
  const lockRef = options.inFlightRef ?? { current: false };

  return async (
    params:
      | {
          title?: string | null;
          details?: string | null;
          team?: string | null;
          priority?: string | null;
        }
      | undefined,
    setState: SetState,
    state: StateModel,
  ): Promise<void> => {
    if (lockRef.current) {
      return;
    }
    lockRef.current = true;

    const signal = options.getSignal?.();
    const canWrite = () =>
      (options.isActive ? options.isActive() : true) && !signal?.aborted;

    const writeResult = (result: SubmitRequestResult) => {
      if (!canWrite()) {
        return;
      }
      setState((prev) => ({
        ...prev,
        submitResult: result,
      }));
    };

    try {
      const candidate = {
        title: params?.title ?? readFormFallback(state, "title") ?? "",
        details: params?.details ?? readFormFallback(state, "details") ?? "",
        team: params?.team ?? readFormFallback(state, "team") ?? "",
        priority: params?.priority ?? readFormFallback(state, "priority") ?? "",
      };

      const parsed = CreateRequestSchema.safeParse(candidate);
      if (!parsed.success) {
        const message = parsed.error.issues
          .map((issue) => issue.message)
          .join("; ");
        writeResult({
          status: "error",
          message: message || "Please fill in all required request fields.",
        });
        return;
      }

      writeResult({
        status: "submitting",
        message: "Submitting work request...",
      });

      const fetchFn = options.fetchImpl ?? globalThis.fetch;
      const response = await fetchFn("/api/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.data),
        ...(signal ? { signal } : {}),
      });

      if (!canWrite()) {
        return;
      }

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        let errorMessage = `Request submission failed (${response.status}).`;
        if (isPlainRecord(payload)) {
          const issues = asArray<{ message?: unknown }>(payload.issues)
            .map((item) =>
              typeof item?.message === "string" ? item.message : "",
            )
            .filter(Boolean);
          if (issues.length > 0) {
            errorMessage = issues.join("; ");
          } else if (typeof payload.error === "string") {
            errorMessage = payload.error;
          }
        }
        writeResult({
          status: "error",
          message: errorMessage,
        });
        return;
      }

      const createdRecord =
        isPlainRecord(payload) && isPlainRecord(payload.request)
          ? payload.request
          : null;
      const requestId =
        createdRecord && typeof createdRecord.id === "string"
          ? createdRecord.id
          : undefined;

      writeResult({
        status: "success",
        message: requestId
          ? `Request submitted (ID: ${requestId}).`
          : "Request submitted successfully.",
        ...(requestId ? { requestId } : {}),
      });
    } catch (error) {
      if (!canWrite()) {
        return;
      }
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Network error while submitting request.";
      writeResult({
        status: "error",
        message,
      });
    } finally {
      lockRef.current = false;
    }
  };
}

function formatNumber(value: number, unit?: string | null): string {
  const formatted = Number.isFinite(value)
    ? value.toLocaleString("en-US")
    : "0";
  return unit ? `${formatted} ${unit}` : formatted;
}

const GAP_CLASSES: Record<"sm" | "md" | "lg", string> = {
  sm: "gap-2",
  md: "gap-4",
  lg: "gap-6",
};

const ALIGN_CLASSES: Record<"start" | "center" | "end" | "stretch", string> = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  stretch: "items-stretch",
};

const GRID_COL_CLASSES: Record<2 | 3 | 4, string> = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};

function TabsField({
  value,
  defaultValue,
  tabs,
  bindingPath,
  onChangeEvent,
  children,
}: {
  value: string | null | undefined;
  defaultValue: string | null | undefined;
  tabs: Array<{ value: string; label: string }>;
  bindingPath: string | undefined;
  onChangeEvent: () => void;
  children?: React.ReactNode;
}) {
  const safeTabs = tabs.filter(
    (tab): tab is { value: string; label: string } =>
      isPlainRecord(tab) &&
      typeof tab.value === "string" &&
      typeof tab.label === "string",
  );
  const hasBinding = Boolean(bindingPath);
  const [boundValue, setBoundValue] = useBoundProp<string | null>(
    value ?? undefined,
    hasBinding ? bindingPath : undefined,
  );
  const fallbackValue = defaultValue ?? safeTabs[0]?.value ?? "";
  const [uncontrolledValue, setUncontrolledValue] = React.useState<string>(
    value ?? fallbackValue,
  );

  React.useEffect(() => {
    if (
      hasBinding &&
      fallbackValue.length > 0 &&
      (boundValue === undefined || boundValue === null || boundValue === "")
    ) {
      setBoundValue(fallbackValue);
    }
  }, [boundValue, fallbackValue, hasBinding, setBoundValue]);

  const activeValue = hasBinding
    ? boundValue || fallbackValue
    : uncontrolledValue || fallbackValue;

  return (
    <Tabs
      value={activeValue}
      onValueChange={(next) => {
        if (hasBinding) {
          setBoundValue(next);
        } else {
          setUncontrolledValue(next);
        }
        onChangeEvent();
      }}
      className="w-full min-w-0"
    >
      {safeTabs.length > 0 ? (
        <TabsList className="flex-wrap">
          {safeTabs.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      ) : null}
      {children ? <div className="pt-2">{children}</div> : null}
    </Tabs>
  );
}

function InputField({
  label,
  value,
  placeholder,
  type,
  required,
  bindingPath,
}: {
  label: string;
  value: string | null | undefined;
  placeholder: string | null | undefined;
  type: "text" | "email" | "number" | "date" | null | undefined;
  required: boolean | null | undefined;
  bindingPath: string | undefined;
}) {
  const id = React.useId();
  const [boundValue, setBoundValue] = useBoundProp<string | null>(
    value ?? undefined,
    bindingPath,
  );
  const [localValue, setLocalValue] = React.useState<string>(value ?? "");
  const currentValue =
    bindingPath !== undefined ? (boundValue ?? "") : localValue;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
        {required ? (
          <span className="ml-0.5 text-destructive" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <Input
        id={id}
        type={type ?? "text"}
        value={currentValue}
        placeholder={placeholder ?? undefined}
        required={Boolean(required)}
        onChange={(event) => {
          const next = event.target.value;
          if (bindingPath) {
            setBoundValue(next);
          } else {
            setLocalValue(next);
          }
        }}
      />
    </div>
  );
}

function TextareaField({
  label,
  value,
  placeholder,
  rows,
  required,
  bindingPath,
}: {
  label: string;
  value: string | null | undefined;
  placeholder: string | null | undefined;
  rows: number | null | undefined;
  required: boolean | null | undefined;
  bindingPath: string | undefined;
}) {
  const id = React.useId();
  const [boundValue, setBoundValue] = useBoundProp<string | null>(
    value ?? undefined,
    bindingPath,
  );
  const [localValue, setLocalValue] = React.useState<string>(value ?? "");
  const currentValue =
    bindingPath !== undefined ? (boundValue ?? "") : localValue;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
        {required ? (
          <span className="ml-0.5 text-destructive" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <Textarea
        id={id}
        rows={rows ?? 4}
        value={currentValue}
        placeholder={placeholder ?? undefined}
        required={Boolean(required)}
        onChange={(event) => {
          const next = event.target.value;
          if (bindingPath) {
            setBoundValue(next);
          } else {
            setLocalValue(next);
          }
        }}
      />
    </div>
  );
}

function SelectField({
  label,
  value,
  placeholder,
  options,
  required,
  bindingPath,
}: {
  label: string;
  value: string | null | undefined;
  placeholder: string | null | undefined;
  options: Array<{ label: string; value: string }>;
  required: boolean | null | undefined;
  bindingPath: string | undefined;
}) {
  const id = React.useId();
  const safeOptions = options.filter(
    (option): option is { label: string; value: string } =>
      isPlainRecord(option) &&
      typeof option.value === "string" &&
      typeof option.label === "string",
  );
  const hasBinding = Boolean(bindingPath);
  const [boundValue, setBoundValue] = useBoundProp<string | null>(
    value ?? undefined,
    hasBinding ? bindingPath : undefined,
  );
  const [localValue, setLocalValue] = React.useState<string>(value ?? "");
  const currentValue = hasBinding ? (boundValue ?? "") : localValue;
  const hasMatchingOption = safeOptions.some(
    (option) => option.value === currentValue,
  );
  const showEmptyOption = Boolean(placeholder) || !hasMatchingOption;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
        {required ? (
          <span className="ml-0.5 text-destructive" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <NativeSelect
        id={id}
        className="w-full"
        value={currentValue}
        required={Boolean(required)}
        onChange={(event) => {
          const next = event.target.value;
          if (hasBinding) {
            setBoundValue(next);
          } else {
            setLocalValue(next);
          }
        }}
      >
        {showEmptyOption ? (
          <NativeSelectOption value="">
            {placeholder || "Select an option..."}
          </NativeSelectOption>
        ) : null}
        {safeOptions.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

function CheckboxField({
  label,
  checked,
  description,
  bindingPath,
}: {
  label: string;
  checked: boolean | null | undefined;
  description: string | null | undefined;
  bindingPath: string | undefined;
}) {
  const id = React.useId();
  const [boundChecked, setBoundChecked] = useBoundProp<boolean | null>(
    checked ?? undefined,
    bindingPath,
  );
  const [localChecked, setLocalChecked] = React.useState<boolean>(
    Boolean(checked),
  );
  const isChecked =
    bindingPath !== undefined ? Boolean(boundChecked) : localChecked;

  return (
    <div className="flex items-start gap-2.5">
      <Checkbox
        id={id}
        checked={isChecked}
        className="mt-0.5"
        onCheckedChange={(next) => {
          const nextBool = next === true;
          if (bindingPath) {
            setBoundChecked(nextBool);
          } else {
            setLocalChecked(nextBool);
          }
        }}
      />
      <div className="space-y-0.5">
        <label
          htmlFor={id}
          className="cursor-pointer text-sm leading-snug font-medium text-foreground"
        >
          {label}
        </label>
        {description ? (
          <p className="text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
    </div>
  );
}

const defaultSubmitLock = { current: false };

const {
  registry: workBotRegistry,
  handlers: workBotHandlers,
  executeAction: executeWorkBotAction,
} = defineRegistry(catalog, {
  components: {
    Page: ({ props, children }) => (
      <section data-slot="gen-page" className="w-full min-w-0 space-y-6">
        {props.title || props.subtitle ? (
          <header className="space-y-1">
            {props.title ? (
              <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                {props.title}
              </h2>
            ) : null}
            {props.subtitle ? (
              <p className="text-sm text-muted-foreground">{props.subtitle}</p>
            ) : null}
          </header>
        ) : null}
        <div className="w-full min-w-0 space-y-5">{children}</div>
      </section>
    ),

    Stack: ({ props, children }) => {
      const direction =
        props.direction === "horizontal" ? "horizontal" : "vertical";
      const gap = GAP_CLASSES[props.gap ?? "md"] ?? GAP_CLASSES.md;
      const align =
        ALIGN_CLASSES[props.align ?? "stretch"] ?? ALIGN_CLASSES.stretch;

      return (
        <div
          data-slot="gen-stack"
          className={cn(
            "flex",
            direction === "horizontal"
              ? "flex-row flex-wrap"
              : "w-full min-w-0 flex-col",
            gap,
            align,
          )}
        >
          {children}
        </div>
      );
    },

    Grid: ({ props, children }) => {
      const colKey: 2 | 3 | 4 =
        props.cols === 2 || props.cols === 3 || props.cols === 4
          ? props.cols
          : 2;
      const gap = GAP_CLASSES[props.gap ?? "md"] ?? GAP_CLASSES.md;

      return (
        <div
          data-slot="gen-grid"
          className={cn("grid w-full min-w-0", GRID_COL_CLASSES[colKey], gap)}
        >
          {children}
        </div>
      );
    },

    Card: ({ props, children }) => (
      <Card className="w-full min-w-0">
        {props.title || props.description ? (
          <CardHeader className="min-w-0">
            {props.title ? (
              <CardTitle className="min-w-0 break-words">
                {props.title}
              </CardTitle>
            ) : null}
            {props.description ? (
              <CardDescription className="min-w-0 break-words">
                {props.description}
              </CardDescription>
            ) : null}
          </CardHeader>
        ) : null}
        {children ? (
          <CardContent className="min-w-0">{children}</CardContent>
        ) : null}
      </Card>
    ),

    Heading: ({ props }) => {
      if (props.level === "h4") {
        return (
          <h4 className="text-sm font-semibold tracking-tight text-foreground">
            {props.text}
          </h4>
        );
      }
      if (props.level === "h3") {
        return (
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            {props.text}
          </h3>
        );
      }
      return (
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          {props.text}
        </h2>
      );
    },

    Text: ({ props }) => {
      const sizeClass =
        props.size === "sm"
          ? "text-xs"
          : props.size === "lg"
            ? "text-base"
            : "text-sm";
      return (
        <p
          className={cn(
            "leading-relaxed",
            sizeClass,
            props.muted ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {props.text}
        </p>
      );
    },

    Metric: ({ props }) => {
      const tone = resolveTone(props.tone);
      const displayValue =
        typeof props.value === "number"
          ? props.value.toLocaleString("en-US")
          : String(props.value ?? "");

      return (
        <Card size="sm" data-slot="gen-metric" className="w-full min-w-0">
          <CardHeader className="min-w-0 pb-0">
            <CardDescription className="min-w-0 break-words text-xs font-medium uppercase tracking-wide">
              {props.label}
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 space-y-1">
            <div
              className={cn(
                "min-w-0 break-words text-2xl font-semibold tracking-tight tabular-nums",
                TONE_METRIC_ACCENT[tone],
              )}
            >
              {displayValue}
            </div>
            {props.hint ? (
              <p className="min-w-0 break-words text-xs text-muted-foreground">
                {props.hint}
              </p>
            ) : null}
          </CardContent>
        </Card>
      );
    },

    Progress: ({ props }) => {
      const numeric =
        typeof props.value === "number" && Number.isFinite(props.value)
          ? props.value
          : 0;
      const clamped = Math.max(0, Math.min(100, numeric));
      return (
        <div data-slot="gen-progress" className="w-full min-w-0 space-y-1.5">
          {props.label ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">{props.label}</span>
              <span className="tabular-nums text-muted-foreground">
                {Math.round(clamped)}%
              </span>
            </div>
          ) : null}
          <Progress value={clamped} className="h-2" />
          {props.caption ? (
            <p className="text-xs text-muted-foreground">{props.caption}</p>
          ) : null}
        </div>
      );
    },

    Badge: ({ props }) => {
      const tone = resolveTone(props.tone);
      return (
        <Badge
          variant="outline"
          className={cn("border", TONE_BADGE_CLASSES[tone])}
        >
          {props.label}
        </Badge>
      );
    },

    Alert: ({ props }) => {
      const tone = resolveTone(props.tone);
      return (
        <Alert
          variant={tone === "danger" ? "destructive" : "default"}
          className={cn("w-full min-w-0", TONE_ALERT_CLASSES[tone])}
        >
          <AlertTitle>{props.title}</AlertTitle>
          {props.description ? (
            <AlertDescription>{props.description}</AlertDescription>
          ) : null}
        </Alert>
      );
    },

    Table: ({ props }) => {
      const columns = asArray<{ key: string; label: string }>(
        props.columns,
      ).filter(
        (column): column is { key: string; label: string } =>
          isPlainRecord(column) &&
          typeof column.key === "string" &&
          typeof column.label === "string",
      );
      const rows = asArray<Record<string, string | number | boolean | null>>(
        props.rows,
      );

      if (columns.length === 0) {
        return (
          <p className="w-full min-w-0 rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            {props.emptyText ?? "No data available."}
          </p>
        );
      }

      return (
        <div className="w-full min-w-0 rounded-lg border border-border">
          <Table>
            {props.caption ? (
              <TableCaption>{props.caption}</TableCaption>
            ) : null}
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead key={column.key}>{column.label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="py-6 text-center text-muted-foreground"
                  >
                    {props.emptyText ?? "No matching records."}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row, rowIndex) => (
                  <TableRow key={rowIndex}>
                    {columns.map((column) => {
                      const cellValue = row?.[column.key];
                      const text =
                        cellValue === null || cellValue === undefined
                          ? "—"
                          : String(cellValue);
                      return <TableCell key={column.key}>{text}</TableCell>;
                    })}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      );
    },

    BarChart: ({ props }) => {
      const data = asArray<{ label: string; value: number }>(props.data);
      const max = data.reduce(
        (acc, point) => Math.max(acc, Math.max(0, Number(point?.value) || 0)),
        0,
      );

      return (
        <div data-slot="gen-bar-chart" className="w-full min-w-0 space-y-3">
          {props.title ? (
            <h3 className="text-sm font-medium text-foreground">
              {props.title}
            </h3>
          ) : null}
          {data.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No chart data available.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.map((point, index) => {
                const value = Math.max(0, Number(point?.value) || 0);
                const widthPct = max > 0 ? Math.max(2, (value / max) * 100) : 0;
                const color = CHART_COLORS[index % CHART_COLORS.length];

                return (
                  <div
                    key={`${point?.label ?? index}-${index}`}
                    className="space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground">
                        {point?.label ?? "—"}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {formatNumber(value, props.unit)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    },

    LineChart: ({ props }) => {
      const data = asArray<{ label: string; value: number }>(props.data);
      const width = 420;
      const height = 160;
      const padX = 24;
      const padY = 20;
      const plotW = width - padX * 2;
      const plotH = height - padY * 2;

      const numericValues = data.map((point) => Number(point?.value) || 0);
      const minVal =
        numericValues.length > 0 ? Math.min(0, ...numericValues) : 0;
      const maxVal =
        numericValues.length > 0 ? Math.max(...numericValues, 1) : 1;
      const span = maxVal - minVal || 1;

      const coords = data.map((point, index) => {
        const value = Number(point?.value) || 0;
        const x =
          data.length <= 1
            ? padX + plotW / 2
            : padX + (index / (data.length - 1)) * plotW;
        const y = padY + plotH - ((value - minVal) / span) * plotH;
        return { x, y, label: point?.label ?? "", value };
      });

      const polylinePoints = coords.map((p) => `${p.x},${p.y}`).join(" ");

      return (
        <div data-slot="gen-line-chart" className="w-full min-w-0 space-y-2.5">
          {props.title ? (
            <h3 className="text-sm font-medium text-foreground">
              {props.title}
            </h3>
          ) : null}
          {data.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No chart data available.
            </p>
          ) : (
            <div className="space-y-2">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                role="img"
                aria-label={props.title ?? "Line chart"}
                className="h-40 w-full overflow-visible"
              >
                <line
                  x1={padX}
                  y1={padY + plotH}
                  x2={padX + plotW}
                  y2={padY + plotH}
                  stroke="currentColor"
                  strokeOpacity={0.15}
                />
                {coords.length > 1 ? (
                  <polyline
                    fill="none"
                    stroke={CHART_COLORS[0]}
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={polylinePoints}
                  />
                ) : null}
                {coords.map((pt, index) => (
                  <g key={`${pt.label}-${index}`}>
                    <circle cx={pt.x} cy={pt.y} r={4} fill={CHART_COLORS[0]} />
                    <title>
                      {`${pt.label}: ${formatNumber(pt.value, props.unit)}`}
                    </title>
                  </g>
                ))}
              </svg>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                {coords.map((pt, index) => (
                  <span key={`${pt.label}-${index}`} className="tabular-nums">
                    {pt.label}: {formatNumber(pt.value, props.unit)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    },

    PieChart: ({ props }) => {
      const data = asArray<{ label: string; value: number }>(props.data);
      const safeData = data.map((point) => ({
        label: point?.label ?? "—",
        value: Math.max(0, Number(point?.value) || 0),
      }));
      const total = safeData.reduce((sum, item) => sum + item.value, 0);

      const radius = 56;
      const circumference = 2 * Math.PI * radius;
      let cumulative = 0;

      const segments = safeData.map((item, index) => {
        const fraction = total > 0 ? item.value / total : 0;
        const length = fraction * circumference;
        const offset = -cumulative * circumference;
        cumulative += fraction;
        return {
          ...item,
          fraction,
          length,
          offset,
          color: CHART_COLORS[index % CHART_COLORS.length],
        };
      });

      return (
        <div data-slot="gen-pie-chart" className="w-full min-w-0 space-y-3">
          {props.title ? (
            <h3 className="text-sm font-medium text-foreground">
              {props.title}
            </h3>
          ) : null}
          {safeData.length === 0 || total === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No chart data available.
            </p>
          ) : (
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <svg
                viewBox="0 0 160 160"
                role="img"
                aria-label={props.title ?? "Pie chart"}
                className="size-36 shrink-0"
              >
                <g transform="rotate(-90 80 80)">
                  {segments.map((segment, index) => (
                    <circle
                      key={`${segment.label}-${index}`}
                      cx={80}
                      cy={80}
                      r={radius}
                      fill="transparent"
                      stroke={segment.color}
                      strokeWidth={24}
                      strokeDasharray={`${segment.length} ${circumference}`}
                      strokeDashoffset={segment.offset}
                    >
                      <title>
                        {`${segment.label}: ${formatNumber(segment.value, props.unit)} (${Math.round(segment.fraction * 100)}%)`}
                      </title>
                    </circle>
                  ))}
                </g>
                <text
                  x={80}
                  y={84}
                  textAnchor="middle"
                  className="fill-foreground text-sm font-semibold tabular-nums"
                >
                  {formatNumber(total)}
                </text>
              </svg>
              <ul className="w-full space-y-1.5 text-xs">
                {segments.map((segment, index) => (
                  <li
                    key={`${segment.label}-${index}`}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: segment.color }}
                      />
                      <span className="truncate font-medium text-foreground">
                        {segment.label}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatNumber(segment.value, props.unit)} (
                      {Math.round(segment.fraction * 100)}%)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    },

    Timeline: ({ props }) => {
      const items = asArray<{
        title: string;
        subtitle: string | null;
        meta: string | null;
        tone: CatalogTone | null;
      }>(props.items);

      if (items.length === 0) {
        return (
          <p className="w-full min-w-0 rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            {props.emptyText ?? "No timeline events."}
          </p>
        );
      }

      return (
        <ol
          data-slot="gen-timeline"
          className="relative w-full min-w-0 space-y-4 border-l border-border pl-5"
        >
          {items.map((item, index) => {
            const tone = resolveTone(item?.tone);
            return (
              <li key={`${item?.title ?? index}-${index}`} className="relative">
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-background",
                    TONE_DOT_CLASSES[tone],
                  )}
                />
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <p className="text-sm font-medium text-foreground">
                    {item?.title ?? "—"}
                  </p>
                  {item?.meta ? (
                    <span className="text-xs text-muted-foreground">
                      {item.meta}
                    </span>
                  ) : null}
                </div>
                {item?.subtitle ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {item.subtitle}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      );
    },

    Tabs: ({ props, bindings, emit, children }) => {
      const tabs = asArray<{ value: string; label: string }>(props.tabs);
      return (
        <TabsField
          value={props.value}
          defaultValue={props.defaultValue}
          tabs={tabs}
          bindingPath={bindings?.value}
          onChangeEvent={() => emit("change")}
        >
          {children}
        </TabsField>
      );
    },

    Form: ({ props, children }) => (
      <form
        data-slot="gen-form"
        onSubmit={(event) => {
          event.preventDefault();
        }}
        className="w-full min-w-0 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5"
      >
        {props.title || props.description ? (
          <div className="space-y-1">
            {props.title ? (
              <h3 className="text-base font-semibold text-foreground">
                {props.title}
              </h3>
            ) : null}
            {props.description ? (
              <p className="text-sm text-muted-foreground">
                {props.description}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="space-y-4">{children}</div>
      </form>
    ),

    Input: ({ props, bindings }) => (
      <InputField
        label={props.label}
        value={props.value}
        placeholder={props.placeholder}
        type={props.type}
        required={props.required}
        bindingPath={bindings?.value}
      />
    ),

    Textarea: ({ props, bindings }) => (
      <TextareaField
        label={props.label}
        value={props.value}
        placeholder={props.placeholder}
        rows={props.rows}
        required={props.required}
        bindingPath={bindings?.value}
      />
    ),

    Select: ({ props, bindings }) => {
      const options = asArray<{ label: string; value: string }>(props.options);
      return (
        <SelectField
          label={props.label}
          value={props.value}
          placeholder={props.placeholder}
          options={options}
          required={props.required}
          bindingPath={bindings?.value}
        />
      );
    },

    Checkbox: ({ props, bindings }) => (
      <CheckboxField
        label={props.label}
        checked={props.checked}
        description={props.description}
        bindingPath={bindings?.checked}
      />
    ),

    Button: ({ props, on }) => {
      const press = on("press");
      const buttonType = press.bound
        ? "button"
        : props.type === "submit"
          ? "submit"
          : "button";

      return (
        <Button
          type={buttonType}
          variant={props.variant ?? "default"}
          disabled={Boolean(props.disabled)}
          onClick={(event) => {
            if (press.shouldPreventDefault) {
              event.preventDefault();
            }
            if (press.bound) {
              press.emit();
            }
          }}
        >
          {props.label}
        </Button>
      );
    },
  },
  actions: {
    submit_request: createSubmitRequestHandler({
      inFlightRef: defaultSubmitLock,
    }),
  },
});

export { workBotRegistry, workBotHandlers, executeWorkBotAction };

export function applyStateSnapshot(
  store: StateStore,
  nextState: Record<string, unknown> | undefined,
  appliedKeys: ReadonlySet<string>,
): Set<string> {
  const prev = store.getSnapshot();
  const target = nextState ?? {};
  const updates: Record<string, unknown> = {};

  for (const key of appliedKeys) {
    if (!Object.hasOwn(target, key) && Object.hasOwn(prev, key)) {
      updates[`/${key}`] = undefined;
    }
  }
  for (const [key, value] of Object.entries(target)) {
    updates[`/${key}`] = value;
  }

  if (Object.keys(updates).length > 0) {
    store.update(updates);
  }

  return new Set(Object.keys(target));
}

function ActionsBridge({ children }: { children: React.ReactNode }) {
  const { update, getSnapshot } = useStateStore();
  const isMountedRef = React.useRef(true);
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const submitHandlerRef = React.useRef<ReturnType<
    typeof createSubmitRequestHandler
  > | null>(null);

  React.useEffect(() => {
    isMountedRef.current = true;
    submitHandlerRef.current = createSubmitRequestHandler({
      getSignal: () => {
        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;
        return controller.signal;
      },
      isActive: () => isMountedRef.current,
    });
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const actionHandlers = React.useMemo(() => {
    const setState: SetState = (updater) => {
      if (!isMountedRef.current) {
        return;
      }
      const prev = getSnapshot();
      const next = updater(prev);
      const updates: Record<string, unknown> = {};
      for (const key of Object.keys(prev)) {
        if (!(key in next)) {
          updates[`/${key}`] = undefined;
        }
      }
      for (const [key, value] of Object.entries(next)) {
        if (prev[key] !== value) {
          updates[`/${key}`] = value;
        }
      }
      if (Object.keys(updates).length > 0) {
        update(updates);
      }
    };

    return {
      submit_request: async (params: Record<string, unknown>) => {
        const handler = submitHandlerRef.current;
        if (!handler) {
          return;
        }
        await handler(
          params as {
            title?: string | null;
            details?: string | null;
            team?: string | null;
            priority?: string | null;
          },
          setState,
          getSnapshot(),
        );
      },
    };
  }, [getSnapshot, update]);

  return <ActionProvider handlers={actionHandlers}>{children}</ActionProvider>;
}

export interface GeneratedUIProps {
  spec: Spec | null;
  loading?: boolean;
  store?: StateStore;
  onRetry?: () => void;
}

export const GeneratedUI = React.memo(function GeneratedUI({
  spec,
  loading = false,
  store: externalStore,
  onRetry,
}: GeneratedUIProps) {
  const [internalStore] = React.useState<StateStore>(() =>
    createStateStore(isPlainRecord(spec?.state) ? cloneValue(spec.state) : {}),
  );
  const activeStore = externalStore ?? internalStore;

  const sanitizedSpec = React.useMemo(() => sanitizeSpec(spec), [spec]);

  const lastSpecStateKeyRef = React.useRef<string | null>(null);
  const appliedSpecStateKeysRef = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    const nextStateKey = serializeStateSnapshot(sanitizedSpec?.state);
    if (nextStateKey === lastSpecStateKeyRef.current) {
      return;
    }
    const hadPreviousState = lastSpecStateKeyRef.current !== null;
    lastSpecStateKeyRef.current = nextStateKey;
    if (sanitizedSpec?.state) {
      appliedSpecStateKeysRef.current = applyStateSnapshot(
        activeStore,
        sanitizedSpec.state,
        appliedSpecStateKeysRef.current,
      );
    } else if (hadPreviousState && sanitizedSpec) {
      appliedSpecStateKeysRef.current = applyStateSnapshot(
        activeStore,
        undefined,
        appliedSpecStateKeysRef.current,
      );
    }
  }, [activeStore, sanitizedSpec]);

  if (!sanitizedSpec) {
    if (loading) {
      return (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground"
        >
          Generating interface...
        </div>
      );
    }

    return (
      <Alert data-slot="gen-empty-fallback">
        <AlertTitle>No page came back</AlertTitle>
        <AlertDescription className="space-y-2">
          <p>
            The model finished without returning a valid root element. Try
            rephrasing your prompt, clicking Retry, or checking server logs for{" "}
            <code>[/api/generate] stream diagnostics</code>.
          </p>
          {onRetry ? (
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
              >
                Retry
              </Button>
            </div>
          ) : null}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <StateProvider store={activeStore}>
      <VisibilityProvider>
        <ValidationProvider>
          <ActionsBridge>
            <Renderer
              spec={sanitizedSpec}
              registry={workBotRegistry}
              loading={loading}
            />
          </ActionsBridge>
        </ValidationProvider>
      </VisibilityProvider>
    </StateProvider>
  );
});
