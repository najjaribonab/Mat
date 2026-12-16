import { getSessionUser } from "@/lib/auth";
import { getMessagesPortalData } from "@/lib/message-queries";
import MessagesWorkbench from "@/components/messages-workbench";

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ peer?: string }>;
}) {
  const [params, me] = await Promise.all([searchParams, getSessionUser()]);
  if (!me) return null;

  const peerId = params.peer ? Number(params.peer) : null;
  const initialData = await getMessagesPortalData({
    me,
    peerId,
    markSelectedRead: true,
  });

  return (
    <MessagesWorkbench
      meId={me.id}
      isAdmin={me.role === "admin"}
      initialData={initialData}
    />
  );
}
