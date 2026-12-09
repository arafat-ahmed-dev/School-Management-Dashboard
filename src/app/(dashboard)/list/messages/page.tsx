import { getInboxMessages, getMessageRecipients, getSentMessages } from "@/app/actions/actions";
import MessagesClient from "@/components/MessagesClient";
import { requireServerRole } from "@/lib/access-control";
import { redirect } from "next/navigation";

const MessagesPage = async () => {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) redirect("/");

  const [inbox, sent, recipients] = await Promise.all([
    getInboxMessages(),
    getSentMessages(),
    getMessageRecipients(),
  ]);

  return (
    <MessagesClient
      inbox={inbox}
      sent={sent}
      recipients={recipients}
      canCompose={auth.role === "admin" || auth.role === "teacher"}
    />
  );
};

export default MessagesPage;
