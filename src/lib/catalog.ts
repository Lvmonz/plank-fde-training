import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";

import { PRIORITIES, TEAMS } from "@/lib/request-model";

export const TONES = [
  "neutral",
  "info",
  "success",
  "warning",
  "danger",
] as const;
export const GAPS = ["sm", "md", "lg"] as const;
export const STACK_DIRECTIONS = ["vertical", "horizontal"] as const;
export const HEADING_LEVELS = ["h2", "h3", "h4"] as const;
export const BUTTON_VARIANTS = [
  "default",
  "secondary",
  "outline",
  "destructive",
] as const;

export type Tone = (typeof TONES)[number];
export type Gap = (typeof GAPS)[number];
export type StackDirection = (typeof STACK_DIRECTIONS)[number];
export type HeadingLevel = (typeof HEADING_LEVELS)[number];
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number];

const toneSchema = z.enum(TONES);
const gapSchema = z.enum(GAPS);

const chartDatumSchema = z.object({
  label: z.string(),
  value: z.number(),
});

const tableCellSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

export const catalog = defineCatalog(schema, {
  components: {
    Page: {
      props: z.object({
        title: z.string(),
        subtitle: z.string().nullable(),
      }),
      slots: ["default"],
      description:
        "Top-level page container with a title and optional subtitle. Use as the root element of every generated view.",
    },
    Stack: {
      props: z.object({
        direction: z.enum(STACK_DIRECTIONS),
        gap: gapSchema.nullable(),
      }),
      slots: ["default"],
      description:
        "Flex layout container that stacks child elements vertically or horizontally with configurable spacing.",
    },
    Grid: {
      props: z.object({
        columns: z.number().int().min(2).max(4),
        gap: gapSchema.nullable(),
      }),
      slots: ["default"],
      description:
        "Responsive multi-column grid (2 to 4 columns) for placing metric cards, charts, or side-by-side panels.",
    },
    Card: {
      props: z.object({
        title: z.string().nullable(),
        description: z.string().nullable(),
      }),
      slots: ["default"],
      description:
        "Bordered surface container with optional title and description for grouping related content, charts, or tables.",
    },
    Heading: {
      props: z.object({
        text: z.string(),
        level: z.enum(HEADING_LEVELS).nullable(),
      }),
      description:
        "Section heading at h2, h3, or h4 level. Use to introduce subsections inside a Page or Card.",
    },
    Text: {
      props: z.object({
        text: z.string(),
        muted: z.boolean().nullable(),
      }),
      description:
        "Body paragraph or helper copy. Set muted to true for secondary notes or captions.",
    },
    Metric: {
      props: z.object({
        label: z.string(),
        value: z.union([z.string(), z.number()]),
        hint: z.string().nullable(),
      }),
      description:
        "Key performance indicator tile displaying a prominent numeric or formatted string value with a label and optional hint.",
    },
    Progress: {
      props: z.object({
        label: z.string(),
        value: z.number().min(0).max(100),
        caption: z.string().nullable(),
      }),
      description:
        "Horizontal progress bar representing a percentage from 0 to 100 with a label and optional caption.",
    },
    Badge: {
      props: z.object({
        label: z.string(),
        tone: toneSchema.nullable(),
      }),
      description:
        "Compact status or category pill with a semantic tone (neutral, info, success, warning, or danger).",
    },
    Alert: {
      props: z.object({
        title: z.string(),
        message: z.string(),
        tone: toneSchema.nullable(),
      }),
      description:
        "Callout banner for status feedback, warnings, validation errors, or submission confirmations.",
    },
    Table: {
      props: z.object({
        columns: z.array(
          z.object({
            key: z.string(),
            header: z.string(),
          }),
        ),
        rows: z.array(z.record(z.string(), tableCellSchema)),
        caption: z.string().nullable(),
      }),
      description:
        "Structured data table with explicit column keys/headers and row records for listing requests or breakdowns.",
    },
    BarChart: {
      props: z.object({
        title: z.string().nullable(),
        data: z.array(chartDatumSchema),
      }),
      description:
        "Categorical bar chart comparing counts or values across discrete labels such as teams, statuses, or priorities.",
    },
    LineChart: {
      props: z.object({
        title: z.string().nullable(),
        data: z.array(chartDatumSchema),
      }),
      description:
        "Line chart plotting ordered numeric points across time buckets or sequential steps.",
    },
    PieChart: {
      props: z.object({
        title: z.string().nullable(),
        data: z.array(chartDatumSchema),
      }),
      description:
        "Proportional donut/pie chart showing part-to-whole shares across a small set of categories.",
    },
    Timeline: {
      props: z.object({
        items: z.array(
          z.object({
            title: z.string(),
            timestamp: z.string().nullable(),
            detail: z.string().nullable(),
            badge: z.string().nullable(),
          }),
        ),
      }),
      description:
        "Vertical chronological timeline listing events or requests with timestamps, details, and optional badges.",
    },
    Tabs: {
      props: z.object({
        tabs: z.array(
          z.object({
            value: z.string(),
            label: z.string(),
          }),
        ),
        value: z.string().nullable(),
        defaultValue: z.string().nullable(),
      }),
      slots: ["default"],
      events: ["change"],
      description:
        'Tabbed switcher whose active tab value should bind to state via { "$bindState": "/activeTab" } so child panels can toggle using visible conditions.',
    },
    Form: {
      props: z.object({
        title: z.string().nullable(),
        description: z.string().nullable(),
      }),
      slots: ["default"],
      events: ["submit"],
      description:
        "Interactive form container that wraps input controls and emits a submit event when submitted.",
    },
    Input: {
      props: z.object({
        label: z.string(),
        value: z.string().nullable(),
        placeholder: z.string().nullable(),
      }),
      events: ["change"],
      description:
        'Single-line text input field. Bind value to state with { "$bindState": "/form/title" } for two-way editing.',
    },
    Textarea: {
      props: z.object({
        label: z.string(),
        value: z.string().nullable(),
        placeholder: z.string().nullable(),
        rows: z.number().int().min(2).max(12).nullable(),
      }),
      events: ["change"],
      description:
        'Multi-line text area for longer descriptions. Bind value to state with { "$bindState": "/form/details" } for two-way editing.',
    },
    Select: {
      props: z.object({
        label: z.string(),
        value: z.string().nullable(),
        options: z.array(
          z.object({
            value: z.string(),
            label: z.string(),
          }),
        ),
      }),
      events: ["change"],
      description:
        'Dropdown selector for choosing one option from a fixed list. Bind value to state with { "$bindState": "/form/team" }.',
    },
    Checkbox: {
      props: z.object({
        label: z.string(),
        checked: z.boolean().nullable(),
      }),
      events: ["change"],
      description:
        'Boolean toggle checkbox. Bind checked to state with { "$bindState": "/form/urgent" } for two-way editing.',
    },
    Button: {
      props: z.object({
        label: z.string(),
        variant: z.enum(BUTTON_VARIANTS).nullable(),
        submit: z.boolean().nullable(),
      }),
      events: ["press"],
      description:
        "Clickable action button. Set submit to true inside a Form to trigger form submission, or bind the press event to an action.",
    },
  },
  actions: {
    submit_request: {
      params: z.object({
        title: z.string().nullable(),
        details: z.string().nullable(),
        team: z.enum(TEAMS).nullable(),
        priority: z.enum(PRIORITIES).nullable(),
      }),
      description: `Submit a new WorkBot request to /api/requests. Valid team values: ${TEAMS.join(", ")}. Valid priority values: ${PRIORITIES.join(", ")}. Missing params fall back to /form/* or top-level state keys. Writes the outcome to /submitResult as { status: "success" | "error", message: string, requestId: string | null }.`,
    },
  },
});

export type WorkBotCatalog = typeof catalog;
export type WorkBotSpec = typeof catalog._specType;
