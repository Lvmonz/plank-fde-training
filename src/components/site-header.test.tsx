import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { SiteHeader } from "@/components/site-header";

test("SiteHeader renders brand and primary navigation links", () => {
  const html = renderToStaticMarkup(<SiteHeader />);

  expect(html).toContain("WorkBot");
  expect(html).toContain('href="/"');
  expect(html).toContain("Chat");
  expect(html).toContain('href="/chat"');
  expect(html).toContain("Dashboards");
  expect(html).toContain('href="/dashboards"');
  expect(html).toContain("Requests");
  expect(html).toContain('href="/requests"');
  expect(html).toContain("Policies");
  expect(html).toContain('href="/policies"');
  expect(html).toContain("Settings");
  expect(html).toContain('href="/admin/settings"');
  expect(html).not.toContain('href="/settings"');
});
