import type { Metadata } from "next";
import Link from "next/link";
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

export const metadata: Metadata = {
  title: "Settings | WorkBot",
  description: "Deployment environment and commit metadata for WorkBot.",
};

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

export default function SettingsPage() {
  const { env, commit } = getConfig();
  const envBadgeVariant = getEnvBadgeVariant(env);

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
            Deployment environment and build metadata.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="border-b">
          <CardTitle>Deployment Information</CardTitle>
          <CardDescription>
            Build-time configuration for the current deployment.
          </CardDescription>
        </CardHeader>
        <CardContent>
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
              <dt className="text-sm font-medium text-muted-foreground">
                Commit
              </dt>
              <dd className="min-w-0">
                <code className="inline-block max-w-full truncate rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-foreground">
                  {commit}
                </code>
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </main>
  );
}
