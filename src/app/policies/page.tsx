import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Calendar } from "lucide-react";

import { SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatPolicyDate, listPolicies } from "@/lib/policies";
import { formatTeamLabel } from "@/lib/request-display";

export async function generateMetadata(
  _props: PageProps<"/policies">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "Company Policies",
    description:
      "Browse WorkBot internal operating, finance, support, and engineering policies.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      url: "/policies",
      images: parentOpenGraph?.images,
    },
  };
}

export default async function PoliciesPage() {
  const policies = await listPolicies();

  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-7 sm:px-6 sm:py-8">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <BookOpen aria-hidden="true" className="size-3.5" />
            <span>Knowledge Base</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Company Policies
          </h1>
          <p className="text-sm text-muted-foreground">
            Official internal guidelines across Finance, Operations,
            Engineering, and Support.
          </p>
        </div>

        <section aria-label="Policy directory">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {policies.map((policy) => (
              <Link
                key={policy.slug}
                href={`/policies/${policy.slug}`}
                className="group block rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Card className="h-full transition-colors group-hover:ring-foreground/25">
                  <CardHeader className="gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">
                        {formatTeamLabel(policy.team)}
                      </Badge>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
                      />
                    </div>
                    <CardTitle className="group-hover:underline">
                      {policy.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1">
                    <CardDescription className="leading-relaxed">
                      {policy.summary}
                    </CardDescription>
                  </CardContent>
                  <CardFooter className="justify-between text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar aria-hidden="true" className="size-3.5" />
                      Updated{" "}
                      <time dateTime={policy.updatedAt}>
                        {formatPolicyDate(policy.updatedAt)}
                      </time>
                    </span>
                    <span className="font-medium text-foreground">
                      Read policy
                    </span>
                  </CardFooter>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
