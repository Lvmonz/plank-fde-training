import { Suspense } from "react";
import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getConfig } from "@/lib/config";

export async function generateMetadata(
  _props: PageProps<"/settings">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const parentOpenGraph = (await parent).openGraph;

  return {
    title: "Settings",
    description: "Deployment environment and commit metadata for WorkBot.",
    openGraph: {
      siteName: parentOpenGraph?.siteName ?? "WorkBot",
      type: "website",
      url: "/settings",
      images: parentOpenGraph?.images,
    },
  };
}

type BadgeVariant = "default" | "secondary" | "outline";

function getEnvBadgeVariant(env: string): BadgeVariant {
  switch (env) {
    case "production":
      return "default";
    case "preview":
      return "secondary";
    default:
      return "outline";
  }
}

async function DeploymentMetadata() {
  await connection();
  const { env, commit } = getConfig();
  const envBadgeVariant = getEnvBadgeVariant(env);

  return (
    <dl className="divide-y divide-border">
      <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <dt className="text-sm font-medium text-muted-foreground">
          Environment
        </dt>
        <dd className="min-w-0">
          <Badge variant={envBadgeVariant}>{env}</Badge>
        </dd>
      </div>

      <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <dt className="text-sm font-medium text-muted-foreground">Commit</dt>
        <dd className="min-w-0">
          <code className="inline-block max-w-full truncate rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-foreground">
            {commit}
          </code>
        </dd>
      </div>
    </dl>
  );
}

function DeploymentMetadataFallback() {
  return (
    <dl className="divide-y divide-border" aria-busy="true">
      <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <dt className="text-sm font-medium text-muted-foreground">
          Environment
        </dt>
        <dd className="min-w-0">
          <span className="inline-block h-5 w-24 animate-pulse rounded-4xl bg-muted" />
        </dd>
      </div>

      <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <dt className="text-sm font-medium text-muted-foreground">Commit</dt>
        <dd className="min-w-0">
          <span className="inline-block h-5 w-16 animate-pulse rounded-md bg-muted" />
        </dd>
      </div>
    </dl>
  );
}

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-col gap-4">
        <Button asChild variant="outline" size="sm" className="w-fit">
          <Link href="/">
            <ArrowLeft />
            Back to Home
          </Link>
        </Button>

        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Settings
          </h1>
          <p className="text-sm text-muted-foreground">
            Deployment environment and commit metadata.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="border-b">
          <CardTitle>Deployment Information</CardTitle>
          <CardDescription>
            Runtime configuration for the current deployment.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<DeploymentMetadataFallback />}>
            <DeploymentMetadata />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
