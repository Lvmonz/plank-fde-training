"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { PRIORITIES, TEAMS } from "@/lib/requests";

import { submitRequestAction, type CreateRequestActionState } from "./actions";

const INITIAL_FORM_STATE: CreateRequestActionState = {
  fieldErrors: {},
  values: {
    title: "",
    details: "",
    team: TEAMS[0],
    priority: PRIORITIES[1],
  },
};

function formatOptionLabel(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export interface RequestFormProps {
  initialState?: CreateRequestActionState;
}

export function RequestForm({
  initialState = INITIAL_FORM_STATE,
}: RequestFormProps) {
  const [state, formAction, isPending] = useActionState(
    submitRequestAction,
    initialState,
  );

  const titleError = state.fieldErrors.title?.[0];
  const detailsError = state.fieldErrors.details?.[0];
  const teamError = state.fieldErrors.team?.[0];
  const priorityError = state.fieldErrors.priority?.[0];

  return (
    <form action={formAction} noValidate>
      <Card className="sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="border-b">
          <CardTitle>Request Details</CardTitle>
          <CardDescription>
            Fields marked with * are required before submission.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="title"
              className="flex items-center gap-1 text-sm font-medium text-foreground"
            >
              <span>Title</span>
              <span aria-hidden="true" className="text-destructive">
                *
              </span>
            </label>
            <div className="relative">
              <Input
                id="title"
                name="title"
                type="text"
                defaultValue={state.values.title}
                placeholder="Summarize the workflow request"
                aria-required="true"
                aria-invalid={titleError ? true : undefined}
                aria-describedby={titleError ? "title-error" : undefined}
                className={titleError ? "pr-8" : undefined}
              />
              {titleError ? (
                <AlertCircle
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-destructive"
                />
              ) : null}
            </div>
            {titleError ? (
              <p
                id="title-error"
                role="alert"
                className="text-xs font-medium text-destructive"
              >
                {titleError}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="details"
              className="flex items-center gap-1 text-sm font-medium text-foreground"
            >
              <span>Details</span>
              <span aria-hidden="true" className="text-destructive">
                *
              </span>
            </label>
            <Textarea
              id="details"
              name="details"
              rows={4}
              defaultValue={state.values.details}
              placeholder="Describe the workflow trigger, expected outcome, systems involved, and any relevant ticket or runbook links..."
              aria-required="true"
              aria-invalid={detailsError ? true : undefined}
              aria-describedby={detailsError ? "details-error" : undefined}
              className="min-h-24"
            />
            {detailsError ? (
              <p
                id="details-error"
                role="alert"
                className="text-xs font-medium text-destructive"
              >
                {detailsError}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="team"
                className="flex items-center gap-1 text-sm font-medium text-foreground"
              >
                <span>Team</span>
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </label>
              <NativeSelect
                key={state.values.team}
                id="team"
                name="team"
                defaultValue={state.values.team}
                aria-required="true"
                aria-invalid={teamError ? true : undefined}
                aria-describedby={teamError ? "team-error" : undefined}
                className="w-full"
              >
                {TEAMS.map((team) => (
                  <NativeSelectOption key={team} value={team}>
                    {formatOptionLabel(team)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {teamError ? (
                <p
                  id="team-error"
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
                  {teamError}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="priority"
                className="flex items-center gap-1 text-sm font-medium text-foreground"
              >
                <span>Priority</span>
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </label>
              <NativeSelect
                key={state.values.priority}
                id="priority"
                name="priority"
                defaultValue={state.values.priority}
                aria-required="true"
                aria-invalid={priorityError ? true : undefined}
                aria-describedby={priorityError ? "priority-error" : undefined}
                className="w-full"
              >
                {PRIORITIES.map((priority) => (
                  <NativeSelectOption key={priority} value={priority}>
                    {formatOptionLabel(priority)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {priorityError ? (
                <p
                  id="priority-error"
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
                  {priorityError}
                </p>
              ) : null}
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex-wrap justify-end gap-2.5 py-3.5">
          <Button asChild variant="outline">
            <Link href="/requests">Cancel</Link>
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Submitting..." : "Submit Request"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
