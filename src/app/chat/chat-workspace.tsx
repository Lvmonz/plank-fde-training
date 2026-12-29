import { io } from "next/cache";

import { Conversations } from "@/components/chat/conversations";

export async function ChatWorkspace() {
  await io();
  const initialId = crypto.randomUUID();

  return <Conversations initialId={initialId} />;
}
