import { listRequests } from "@/lib/requests";

import { RequestsTable } from "./requests-table";

export async function RequestsList() {
  const requests = await listRequests();

  return <RequestsTable requests={requests} />;
}
