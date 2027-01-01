import { z } from "zod";

import { calculate } from "@/lib/calculator";
import { getConfig } from "@/lib/config";
import { saveNote } from "@/lib/notes";
import {
  formatSearchResults,
  readPage,
  searchWeb,
  type DnsLookupFn,
} from "@/lib/web";

export interface Tool<TSchema extends z.ZodObject = z.ZodObject> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: TSchema;
  run(input: z.infer<TSchema>): Promise<string> | string;
}

export function tool<TSchema extends z.ZodObject>(
  definition: Tool<TSchema>,
): Tool<TSchema> {
  return definition;
}

export type ToolJsonSchema = Record<string, unknown>;

export function toToolJsonSchema(schema: z.ZodType): ToolJsonSchema {
  const raw = z.toJSONSchema(schema) as Record<string, unknown>;
  const rest: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(raw)) {
    if (key === "$schema") {
      continue;
    }
    rest[key] = value;
  }

  return rest;
}

export interface GetToolsOptions {
  braveSearchKey?: string;
  fetch?: typeof globalThis.fetch;
  lookup?: DnsLookupFn;
}

export function getTools(options?: GetToolsOptions): Tool[] {
  const braveSearchKey = (
    options?.braveSearchKey ?? getConfig().braveSearchKey
  ).trim();

  const calculatorTool = tool({
    name: "calculator",
    description:
      "Evaluate an arithmetic expression supporting +, -, *, /, %, ^, unary signs, and parentheses. Always call this tool for any arithmetic or numerical calculation instead of computing in your head.",
    inputSchema: z.object({
      expression: z
        .string()
        .trim()
        .min(1, "Expression is required")
        .describe(
          "Mathematical expression to evaluate, e.g. '1234 * 5678' or '2 ^ 3 ^ 2'.",
        ),
    }),
    run({ expression }) {
      const value = calculate(expression);
      return String(value);
    },
  });

  const readUrlTool = tool({
    name: "read_url",
    description:
      "Fetch a public http:// or https:// web page and return its extracted plain text (up to 8,000 characters). Call this tool when you have a specific URL and need to read the page contents.",
    inputSchema: z.object({
      url: z
        .string()
        .trim()
        .min(1, "URL is required")
        .describe("Public http:// or https:// URL to fetch and read."),
    }),
    async run({ url }) {
      const page = await readPage(url, {
        fetch: options?.fetch,
        lookup: options?.lookup,
      });
      if (!page.content) {
        return `Fetched ${page.url}, but no readable text content was found.`;
      }
      return page.truncated
        ? `${page.content}\n\n[Truncated at 8,000 characters]`
        : page.content;
    },
  });

  const saveNoteTool = tool({
    name: "save_note",
    description:
      "Save a note with a title and body into the persistent WorkBot database. Call this tool whenever the user asks to record, store, or save a note, summary, or finding for future reference.",
    inputSchema: z.object({
      title: z
        .string()
        .trim()
        .min(1, "Title is required")
        .describe("Concise title for the note."),
      content: z
        .string()
        .trim()
        .min(1, "Content is required")
        .describe("Full text content of the note."),
    }),
    async run({ title, content }) {
      const note = await saveNote({ title, content });
      return `Saved note "${note.title}" (id: ${note.id}).`;
    },
  });

  const tools: Tool[] = [calculatorTool, readUrlTool, saveNoteTool];

  if (braveSearchKey) {
    const webSearchTool = tool({
      name: "web_search",
      description:
        "Search the public web via Brave Search for current information, external documentation, or URLs not covered by internal company policies. Call this tool when you need up-to-date external facts or sources.",
      inputSchema: z.object({
        query: z
          .string()
          .trim()
          .min(1, "Query is required")
          .describe("Focused web search query keywords."),
      }),
      async run({ query }) {
        const results = await searchWeb(query, {
          apiKey: braveSearchKey,
          fetch: options?.fetch,
        });
        return formatSearchResults(query, results);
      },
    });

    tools.push(webSearchTool);
  }

  return tools;
}
