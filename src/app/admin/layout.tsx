import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { SiteHeader } from "@/components/site-header";

import { AdminNav, AdminNavList } from "./admin-nav";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <SiteHeader fullWidth showAdminBadge />

      <div className="flex flex-1 flex-col md:flex-row">
        <aside
          aria-label="Admin navigation"
          className="flex w-full shrink-0 flex-col gap-3 border-b border-sidebar-border bg-sidebar px-4 py-3 text-sidebar-foreground md:w-60 md:justify-between md:border-r md:border-b-0 md:px-3.5 md:py-5"
        >
          <div className="flex flex-col gap-1.5">
            <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Administration
            </p>
            <Suspense fallback={<AdminNavList />}>
              <AdminNav />
            </Suspense>
          </div>

          <div className="border-t border-sidebar-border pt-2.5 md:pt-3">
            <Link
              href="/"
              className="inline-flex w-fit items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 md:w-full"
            >
              <ArrowLeft aria-hidden="true" className="size-3.5 shrink-0" />
              <span>Back to WorkBot</span>
            </Link>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:px-10 md:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
