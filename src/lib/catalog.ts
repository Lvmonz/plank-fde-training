import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";
import { PRIORITIES, TEAMS } from "@/lib/request-model";

const TONE_VALUES = [
  "neutral",
  "info",
  "success",
  "warning",
  "danger",
] as const;
const ToneSchema = z.enum(TONE_VALUES);

const ChartPointSchema = z.object({
  label: z.string(),
  value: z.number(),
});

const SelectOptionSchema = z.object({
  label: z.string(),
  value: z.string(),
});

const TableColumnSchema = z.object({
  key: z.string(),
  label: z.string(),
});

const TimelineItemSchema = z.object({
  title: z.string(),
  subtitle: z.string().nullable(),
  meta: z.string().nullable(),
  tone: ToneSchema.nullable(),
});

const TabItemSchema = z.object({
  value: z.string(),
  label: z.string(),
});

export const catalog = defineCatalog(schema, {
  components: {
    Page: {
      props: z.object({
        title: z.string().nullable(),
        subtitle: z.string().nullable(),
      }),
      slots: ["default"],
      description:
        "Top-level page container for a generated dashboard, form, or report view.",
    },
    Stack: {
      props: z.object({
        direction: z.enum(["vertical", "horizontal"]).nullable(),
        gap: z.enum(["sm", "md", "lg"]).nullable(),
        align: z.enum(["start", "center", "end", "stretch"]).nullable(),
      }),
      slots: ["default"],
      description:
        "Flex layout container stacking child elements vertically or horizontally. Use Grid for multi-column cards or metrics; use horizontal Stack only for inline badges or buttons.",
    },
    Grid: {
      props: z.object({
        cols: z.number().int().min(2).max(4).nullable(),
        gap: z.enum(["sm", "md", "lg"]).nullable(),
      }),
      slots: ["default"],
      description:
        "Responsive multi-column grid container supporting 2 to 4 columns.",
    },
    Card: {
      props: z.object({
        title: z.string().nullable(),
        description: z.string().nullable(),
      }),
      slots: ["default"],
      description:
        "Bordered surface container with optional header title and description.",
    },
    Heading: {
      props: z.object({
        text: z.string(),
        level: z.enum(["h2", "h3", "h4"]).nullable(),
      }),
      slots: [],
      description: "Section heading rendered at level h2, h3, or h4.",
    },
    Text: {
      props: z.object({
        text: z.string(),
        muted: z.boolean().nullable(),
        size: z.enum(["sm", "base", "lg"]).nullable(),
      }),
      slots: [],
      description:
        "Body text paragraph with optional muted styling and size scale.",
    },
    Metric: {
      props: z.object({
        label: z.string(),
        value: z.union([z.string(), z.number()]),
        hint: z.string().nullable(),
        tone: ToneSchema.nullable(),
      }),
      slots: [],
      description:
        "Single KPI metric tile displaying a label, string or numeric value, optional hint, and tone.",
    },
    Progress: {
      props: z.object({
        label: z.string().nullable(),
        value: z.number().min(0).max(100),
        caption: z.string().nullable(),
      }),
      slots: [],
      description:
        "Horizontal progress bar accepting a numeric percentage value between 0 and 100.",
    },
    Badge: {
      props: z.object({
        label: z.string(),
        tone: ToneSchema.nullable(),
      }),
      slots: [],
      description:
        "Compact status badge supporting tones: neutral, info, success, warning, danger.",
    },
    Alert: {
      props: z.object({
        title: z.string(),
        description: z.string().nullable(),
        tone: ToneSchema.nullable(),
      }),
      slots: [],
      description:
        "Callout banner for status notices or form feedback with tone neutral, info, success, warning, or danger.",
    },
    Table: {
      props: z.object({
        caption: z.string().nullable(),
        columns: z.array(TableColumnSchema),
        rows: z.array(
          z.record(
            z.string(),
            z.union([z.string(), z.number(), z.boolean(), z.null()]),
          ),
        ),
        emptyText: z.string().nullable(),
      }),
      slots: [],
      description:
        "Structured data table defined by column definitions and row objects keyed by column.key.",
    },
    BarChart: {
      props: z.object({
        title: z.string().nullable(),
        data: z.array(ChartPointSchema),
        unit: z.string().nullable(),
      }),
      slots: [],
      description:
        "Horizontal or vertical bar chart comparing numeric values across labeled categories.",
    },
    LineChart: {
      props: z.object({
        title: z.string().nullable(),
        data: z.array(ChartPointSchema),
        unit: z.string().nullable(),
      }),
      slots: [],
      description:
        "Line chart plotting an ordered series of labeled numeric data points.",
    },
    PieChart: {
      props: z.object({
        title: z.string().nullable(),
        data: z.array(ChartPointSchema),
        unit: z.string().nullable(),
      }),
      slots: [],
      description:
        "Proportional pie/donut chart displaying part-to-whole shares across labeled values.",
    },
    Timeline: {
      props: z.object({
        items: z.array(TimelineItemSchema),
        emptyText: z.string().nullable(),
      }),
      slots: [],
      description:
        'Leaf component (`slots: []`) rendering a chronological vertical timeline from `props.items` (an array or `{ "$state": "/..." }` array of `{ title, subtitle, meta, tone }`). Never use `repeat` or `$computed` with Timeline; for tab filtering, render separate Timeline elements with `visible: { "$state": "/activeTab", "eq": "..." }`.',
    },
    Tabs: {
      props: z.object({
        value: z.string().nullable(),
        defaultValue: z.string().nullable(),
        tabs: z.array(TabItemSchema),
      }),
      slots: ["default"],
      events: ["change"],
      description:
        'Tabbed switcher emitting "change". Bind `value` with `{ "$bindState": "/activeTab" }` and initialize `/state/activeTab` in `state` to match `defaultValue` so child panels can react to the active tab.',
    },
    Form: {
      props: z.object({
        title: z.string().nullable(),
        description: z.string().nullable(),
      }),
      slots: ["default"],
      description:
        "Form container grouping bound inputs, select fields, checkboxes, and a submit button.",
    },
    Input: {
      props: z.object({
        label: z.string(),
        value: z.string().nullable(),
        placeholder: z.string().nullable(),
        type: z.enum(["text", "email", "number", "date"]).nullable(),
        required: z.boolean().nullable(),
      }),
      slots: [],
      description:
        'Single-line text input. Use two-way state binding on `value` via `{ "$bindState": "/form/title" }`.',
    },
    Textarea: {
      props: z.object({
        label: z.string(),
        value: z.string().nullable(),
        placeholder: z.string().nullable(),
        rows: z.number().int().min(2).max(12).nullable(),
        required: z.boolean().nullable(),
      }),
      slots: [],
      description:
        'Multi-line text input. Use two-way state binding on `value` via `{ "$bindState": "/form/details" }`.',
    },
    Select: {
      props: z.object({
        label: z.string(),
        value: z.string().nullable(),
        placeholder: z.string().nullable(),
        options: z.array(SelectOptionSchema),
        required: z.boolean().nullable(),
      }),
      slots: [],
      description:
        'Native dropdown selector. Use two-way state binding on `value` via `{ "$bindState": "/form/team" }` or `{ "$bindState": "/form/priority" }`.',
    },
    Checkbox: {
      props: z.object({
        label: z.string(),
        checked: z.boolean().nullable(),
        description: z.string().nullable(),
      }),
      slots: [],
      description:
        'Boolean checkbox control. Use two-way state binding on `checked` via `{ "$bindState": "/form/confirm" }`.',
    },
    Button: {
      props: z.object({
        label: z.string(),
        variant: z
          .enum(["default", "secondary", "outline", "destructive", "ghost"])
          .nullable(),
        type: z.enum(["button", "submit"]).nullable(),
        disabled: z.boolean().nullable(),
      }),
      slots: [],
      events: ["press"],
      description:
        'Interactive button emitting "press" when clicked. Wire `on.press` to catalog actions such as `submit_request`.',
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
      description: `Submit a new WorkBot request to /api/requests. Allowed team values: ${TEAMS.join(", ")}. Allowed priority values: ${PRIORITIES.join(", ")}. Bind form inputs with { "$bindState": "/form/..." }, pass them with { "$state": "/form/..." } in params, and read the submission outcome written to /submitResult (e.g. /submitResult/status, /submitResult/message, /submitResult/requestId).`,
    },
  },
});

export type WorkBotCatalog = typeof catalog;
export type CatalogComponentName = keyof typeof catalog.data.components;
export type CatalogActionName = keyof typeof catalog.data.actions;
export type CatalogTone = (typeof TONE_VALUES)[number];
