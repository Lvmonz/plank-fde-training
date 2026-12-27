import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Calendar } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatPolicyDate, getPolicy, listPolicies } from "@/lib/policies";
import { formatTeamLabel } from "@/lib/request-display";

export async function generateStaticParams() {
  const policies = await listPolicies();

  return policies.map((policy) => ({
    slug: policy.slug,
  }));
}

export async function generateMetadata(
  { params }: PageProps<"/policies/[slug]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { slug } = await params;
  const policy = await getPolicy(slug);

  if (!policy) {
    return {
      title: "Policy not found",
      description: "The requested company policy could not be found.",
    };
  }

  const parentOpenGraph = (await parent).openGraph;

  return {
    title: policy.title,
    description: policy.summary,
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "article",
      url: `/policies/${policy.slug}`,
      images: parentOpenGraph?.images,
    },
  };
}

export default async function PolicyDetailPage({
  params,
}: PageProps<"/policies/[slug]">) {
  const { slug } = await params;
  const policy = await getPolicy(slug);

  if (!policy) {
    notFound();
  }

  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-4 py-7 sm:px-6 sm:py-8">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2.5">
            <Link href="/policies">
              <ArrowLeft />
              All Policies
            </Link>
          </Button>
        </div>

        <Card className="gap-0 py-0">
          <CardHeader className="gap-3 border-b px-5 py-6 sm:px-8">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
              <Badge variant="secondary">{formatTeamLabel(policy.team)}</Badge>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar aria-hidden="true" className="size-3.5" />
                Last updated{" "}
                <time dateTime={policy.updatedAt}>
                  {formatPolicyDate(policy.updatedAt)}
                </time>
              </span>
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {policy.title}
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                {policy.summary}
              </p>
            </div>
          </CardHeader>

          <CardContent className="px-5 py-6 sm:px-8 sm:py-8">
            <article className="prose prose-neutral max-w-none dark:prose-invert">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  table: ({ children, ...props }) => (
                    <div className="my-6 w-full overflow-x-auto">
                      <table {...props}>{children}</table>
                    </div>
                  ),
                }}
              >
                {policy.content}
              </ReactMarkdown>
            </article>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
