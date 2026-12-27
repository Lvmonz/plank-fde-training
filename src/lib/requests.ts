import { randomUUID } from "node:crypto";
import { io } from "next/cache";
import { z } from "zod";

export const TEAMS = [
  "operations",
  "finance",
  "support",
  "engineering",
] as const;

export const PRIORITIES = ["low", "medium", "high"] as const;

export const STATUSES = ["open", "in_progress", "done"] as const;

export type Team = (typeof TEAMS)[number];
export type Priority = (typeof PRIORITIES)[number];
export type RequestStatus = (typeof STATUSES)[number];

export const CreateRequestSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters")
    .max(120, "Title must be at most 120 characters"),
  details: z
    .string()
    .trim()
    .min(10, "Details must be at least 10 characters")
    .max(2000, "Details must be at most 2000 characters"),
  team: z.enum(TEAMS),
  priority: z.enum(PRIORITIES),
});

export const RequestStatusSchema = z.enum(STATUSES);

export const UpdateRequestSchema = z.object({
  status: RequestStatusSchema,
});

export const WorkRequestSchema = CreateRequestSchema.extend({
  id: z.uuid(),
  status: RequestStatusSchema,
  createdAt: z.date(),
});

export const RequestFiltersSchema = z.object({
  team: z.enum(TEAMS).optional().catch(undefined),
  status: z.enum(STATUSES).optional().catch(undefined),
});

export type CreateRequestInput = z.infer<typeof CreateRequestSchema>;
export type UpdateRequestInput = z.infer<typeof UpdateRequestSchema>;
export type WorkRequest = z.infer<typeof WorkRequestSchema>;
export type RequestListFilters = z.infer<typeof RequestFiltersSchema>;

export function parseRequestFilters(
  input?: Record<string, string | string[] | undefined>,
): RequestListFilters {
  return RequestFiltersSchema.parse(input ?? {});
}

const globalForRequests = globalThis as typeof globalThis & {
  __workbotRequests?: WorkRequest[];
};

function getRequestStore(): WorkRequest[] {
  return (globalForRequests.__workbotRequests ??= []);
}

function cloneRequest(request: WorkRequest): WorkRequest {
  return {
    ...request,
    createdAt: new Date(request.createdAt.getTime()),
  };
}

export function createRequest(input: CreateRequestInput): WorkRequest {
  const parsed = CreateRequestSchema.parse(input);
  const record = WorkRequestSchema.parse({
    ...parsed,
    id: randomUUID(),
    status: "open",
    createdAt: new Date(),
  });

  getRequestStore().push(record);

  return cloneRequest(record);
}

export async function listRequests(
  filters?: RequestListFilters,
): Promise<WorkRequest[]> {
  await io();

  const team = filters?.team;
  const status = filters?.status;

  return getRequestStore()
    .filter(
      (request) =>
        (team === undefined || request.team === team) &&
        (status === undefined || request.status === status),
    )
    .map(cloneRequest)
    .reverse()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function getRequest(id: string): Promise<WorkRequest | null> {
  await io();

  const found = getRequestStore().find((request) => request.id === id);

  return found ? cloneRequest(found) : null;
}

export async function updateRequest(
  id: string,
  input: UpdateRequestInput,
): Promise<WorkRequest | null> {
  await io();

  const parsed = UpdateRequestSchema.parse(input);
  const record = getRequestStore().find((item) => item.id === id);

  if (!record) {
    return null;
  }

  record.status = parsed.status;

  return cloneRequest(record);
}
