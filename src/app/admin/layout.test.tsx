import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { Footer } from "@/components/footer";
import Home from "@/app/page";

import { AdminNavList, isAdminNavItemActive } from "./admin-nav";
import AdminLayout from "./layout";
import AdminSettingsPage from "./settings/page";

describe("AdminLayout and admin navigation", () => {
  test("renders sidebar navigation links and nested page children", () => {
    const html = renderToStaticMarkup(
      <AdminLayout params={Promise.resolve({})}>
        <div>Child Admin Content</div>
      </AdminLayout>,
    );

    expect(html).toContain("Administration");
    expect(html).toContain("Overview");
    expect(html).toContain('href="/admin"');
    expect(html).toContain("Dashboards");
    expect(html).toContain('href="/dashboards"');
    expect(html).toContain("Assistant");
    expect(html).toContain('href="/admin/assistant"');
    expect(html).toContain("Settings");
    expect(html).toContain('href="/admin/settings"');
    expect(html).toContain("Back to WorkBot");
    expect(html).toContain('href="/"');
    expect(html).toContain("Child Admin Content");
    expect(html).not.toContain('href="/settings"');
  });

  test("marks only the matching admin navigation link as active", () => {
    expect(isAdminNavItemActive("/admin", "/admin")).toBe(true);
    expect(isAdminNavItemActive("/admin/assistant", "/admin")).toBe(false);
    expect(isAdminNavItemActive("/admin/assistant", "/admin/assistant")).toBe(
      true,
    );
    expect(isAdminNavItemActive("/admin/settings", "/admin")).toBe(false);
    expect(isAdminNavItemActive("/admin/settings", "/admin/settings")).toBe(
      true,
    );
    expect(isAdminNavItemActive(null, "/admin")).toBe(false);

    const overviewHtml = renderToStaticMarkup(
      <AdminNavList activePathname="/admin" />,
    );
    expect(overviewHtml).toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/admin"/,
    );
    expect(overviewHtml).not.toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/admin\/assistant"/,
    );
    expect(overviewHtml).not.toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/admin\/settings"/,
    );

    const assistantHtml = renderToStaticMarkup(
      <AdminNavList activePathname="/admin/assistant" />,
    );
    expect(assistantHtml).toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/admin\/assistant"/,
    );
    expect(assistantHtml).not.toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/admin"/,
    );
    expect(assistantHtml).not.toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/admin\/settings"/,
    );

    const settingsHtml = renderToStaticMarkup(
      <AdminNavList activePathname="/admin/settings" />,
    );
    expect(settingsHtml).toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/admin\/settings"/,
    );
    expect(settingsHtml).not.toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/admin"/,
    );
    expect(settingsHtml).not.toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/admin\/assistant"/,
    );
  });
});

describe("AdminSettingsPage and legacy route cleanup", () => {
  test("renders deployment settings card shell inside admin settings page", () => {
    const html = renderToStaticMarkup(<AdminSettingsPage />);

    expect(html).toContain("Settings");
    expect(html).toContain("Deployment Information");
    expect(html).toContain("Environment");
    expect(html).toContain("Commit");
  });

  test("Home and Footer link to public /settings while AdminNav keeps /admin/settings", () => {
    const homeHtml = renderToStaticMarkup(<Home />);
    const footerHtml = renderToStaticMarkup(<Footer />);

    expect(homeHtml).toContain('href="/chat"');
    expect(homeHtml).toContain('href="/dashboards"');
    expect(homeHtml).toContain('href="/settings"');
    expect(homeHtml).not.toContain('href="/admin/settings"');

    expect(footerHtml).toContain('href="/settings"');
    expect(footerHtml).not.toContain('href="/admin/settings"');
  });
});
