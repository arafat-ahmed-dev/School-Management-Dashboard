import { getInboxMessages, getMessageRecipients, getSentMessages } from "@/app/actions/actions";
import MessagesClient from "@/components/MessagesClient";
import { requireServerRole } from "@/lib/access-control";
import { redirect } from "next/navigation";

const MessagesPage = async () => {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) redirect("/");

  const [inbox, sent, recipientResult] = await Promise.all([
    getInboxMessages(),
    getSentMessages(),
    getMessageRecipients()
      .then((recipients) => ({ recipients, error: null }))
      .catch((error) => {
        console.error("Failed to load message recipients:", error);
        return {
          recipients: [],
          error: "Could not load approved recipients. Retry to compose a message.",
        };
      }),
  ]);

  return (
    <MessagesClient
      inbox={inbox}
      sent={sent}
      recipients={recipientResult.recipients}
      recipientError={recipientResult.error}
      canCompose={auth.role === "admin" || auth.role === "teacher"}
    />
  );
};

export default MessagesPage;
