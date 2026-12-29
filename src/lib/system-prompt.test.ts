import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import * as systemPromptModule from "@/lib/system-prompt";
import { WORKBOT_SYSTEM_PROMPT } from "@/lib/system-prompt";

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

describe("WORKBOT_SYSTEM_PROMPT", () => {
  it("exports only the plain string constant without functions or conditional logic", () => {
    expect(Object.keys(systemPromptModule)).toEqual(["WORKBOT_SYSTEM_PROMPT"]);
    expect(typeof WORKBOT_SYSTEM_PROMPT).toBe("string");

    const source = readFileSync(
      path.join(process.cwd(), "src/lib/system-prompt.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/\bfunction\b|=>|\bif\b|\bswitch\b|\$\{|\+/);
  });

  it("stays strictly under 200 words as clean four-paragraph English prose", () => {
    const words = countWords(WORKBOT_SYSTEM_PROMPT);
    expect(words).toBeGreaterThan(50);
    expect(words).toBeLessThan(200);

    const paragraphs = WORKBOT_SYSTEM_PROMPT.split("\n\n").map((p) => p.trim());
    expect(paragraphs).toHaveLength(4);
    for (const paragraph of paragraphs) {
      expect(paragraph.length).toBeGreaterThan(0);
      expect(paragraph).not.toMatch(/^#|\n[-*]\s/);
    }
  });

  it("covers identity and supported teams in paragraph 1", () => {
    const [identity] = WORKBOT_SYSTEM_PROMPT.split("\n\n");
    expect(identity).toMatch(/WorkBot/);
    expect(identity).toMatch(/internal/i);
    expect(identity).toMatch(/employees/i);
    expect(identity).toMatch(/Operations/);
    expect(identity).toMatch(/Finance/);
    expect(identity).toMatch(/Support/);
    expect(identity).toMatch(/\bIT\b/);
    expect(identity).toMatch(/\bHR\b/);
  });

  it("covers company-document sourcing and fallback routing in paragraph 2", () => {
    const [, sourcing] = WORKBOT_SYSTEM_PROMPT.split("\n\n");
    expect(sourcing).toMatch(/company documents/i);
    expect(sourcing).toMatch(/name the document/i);
    expect(sourcing).toMatch(/no (company )?document covers/i);
    expect(sourcing).toMatch(/responsible team/i);
  });

  it("covers all safety rules in paragraph 3", () => {
    const [, , safety] = WORKBOT_SYSTEM_PROMPT.split("\n\n");
    expect(safety).toMatch(/never invent.*limits.*deadlines/i);
    expect(safety).toMatch(/never share.*salar/i);
    expect(safety).toMatch(/never.*approvals.*commitments/i);
    expect(safety).toMatch(/incidents.*outages/i);
    expect(safety).toMatch(/\bHR\b.*personnel/i);
    expect(safety).toMatch(/responsible team/i);
  });

  it("covers concise, direct, factual style in paragraph 4", () => {
    const [, , , style] = WORKBOT_SYSTEM_PROMPT.split("\n\n");
    expect(style).toMatch(/concise/i);
    expect(style).toMatch(/direct/i);
    expect(style).toMatch(/factual/i);
  });
});
