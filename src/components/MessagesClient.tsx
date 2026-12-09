"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  deleteMessage,
  getInboxMessages,
  getMessageRecipients,
  getSentMessages,
  markMessageAsRead,
} from "@/app/actions/actions";
import MessageForm from "@/components/forms/MessageForm";
import type {
  MessagePage,
  MessageRecipient,
  MessageRole,
} from "@/lib/messages";

type MessageFolder = "inbox" | "sent";

const roleLabel = (role: MessageRole) =>
  role.charAt(0) + role.slice(1).toLowerCase();

const MessagesClient = ({
  inbox,
  sent,
  recipients,
  recipientError: initialRecipientError,
  canCompose,
}: {
  inbox: MessagePage;
  sent: MessagePage;
  recipients: MessageRecipient[];
  recipientError: string | null;
  canCompose: boolean;
}) => {
  const router = useRouter();
  const [folder, setFolder] = useState<MessageFolder>("inbox");
  const [isPending, startTransition] = useTransition();
  const [inboxPage, setInboxPage] = useState(inbox);
  const [sentPage, setSentPage] = useState(sent);
  const [recipientList, setRecipientList] = useState(recipients);
  const [recipientError, setRecipientError] = useState(initialRecipientError);
  const [isRetryingRecipients, setIsRetryingRecipients] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const currentPage = folder === "inbox" ? inboxPage : sentPage;
  const messages = currentPage.messages;

  useEffect(() => {
    setInboxPage(inbox);
    setSentPage(sent);
  }, [inbox, sent]);

  useEffect(() => {
    setRecipientList(recipients);
    setRecipientError(initialRecipientError);
  }, [initialRecipientError, recipients]);

  const handleRead = (id: string) => {
    startTransition(async () => {
      try {
        const result = await markMessageAsRead(id);
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        router.refresh();
      } catch {
        toast.error("Failed to mark the message as read.");
      }
    });
  };

  const handleDelete = (id: string) => {
    startTransition(async () => {
      try {
        const result = await deleteMessage(id, folder);
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        toast.success("Message deleted from your view.");
        router.refresh();
      } catch {
        toast.error("Failed to delete the message.");
      }
    });
  };

  const handleRetryRecipients = async () => {
    setIsRetryingRecipients(true);
    try {
      setRecipientList(await getMessageRecipients());
      setRecipientError(null);
    } catch (error) {
      console.error("Failed to retry message recipients:", error);
      setRecipientError("Could not load approved recipients. Retry to compose a message.");
    } finally {
      setIsRetryingRecipients(false);
    }
  };

  const handleLoadOlder = async () => {
    if (!currentPage.nextCursor) return;
    setIsLoadingOlder(true);
    try {
      const nextPage = folder === "inbox"
        ? await getInboxMessages(currentPage.nextCursor)
        : await getSentMessages(currentPage.nextCursor);
      const appendPage = (page: MessagePage): MessagePage => ({
        ...page,
        messages: [...currentPage.messages, ...page.messages],
      });

      if (folder === "inbox") {
        setInboxPage(appendPage(nextPage));
      } else {
        setSentPage(appendPage(nextPage));
      }
    } catch (error) {
      console.error("Failed to load older messages:", error);
      toast.error("Could not load older messages. Please retry.");
    } finally {
      setIsLoadingOlder(false);
    }
  };

  return (
    <main className="flex flex-col gap-6 p-4 md:p-6">
      <header>
        <h1 className="text-2xl font-semibold">Messages</h1>
        <p className="mt-1 text-sm text-gray-500">Private messages for your account.</p>
      </header>

      {canCompose && (
        <MessageForm
          recipients={recipientList}
          recipientError={recipientError}
          isRetryingRecipients={isRetryingRecipients}
          onRetryRecipients={handleRetryRecipients}
          onSent={() => router.refresh()}
        />
      )}

      <section className="rounded-lg bg-white p-4 shadow-sm md:p-5">
        <div className="mb-4 flex gap-2 border-b">
          {(["inbox", "sent"] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={folder === item}
              onClick={() => setFolder(item)}
              className={`border-b-2 px-3 py-2 text-sm font-medium capitalize ${
                folder === item
                  ? "border-blue-500 text-blue-600"
                  : "border-transparent text-gray-500"
              }`}
            >
              {item === "inbox"
                ? `Inbox (${inboxPage.messages.length})`
                : `Sent (${sentPage.messages.length})`}
            </button>
          ))}
        </div>

        {messages.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500">
            No {folder === "inbox" ? "received" : "sent"} messages.
          </p>
        ) : (
          <div className="space-y-3">
            {messages.map((message) => {
              const isUnread = folder === "inbox" && message.readAt === null;
              return (
                <article
                  key={message.id}
                  className={`rounded-md border p-4 ${
                    isUnread ? "border-blue-200 bg-blue-50/50" : "border-gray-200"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-semibold">{message.subject}</h2>
                      <p className="mt-1 text-sm text-gray-500">
                        {folder === "inbox" ? "From" : "To"}:{" "}
                        {folder === "inbox" ? message.senderName : message.recipientName}
                        {" · "}
                        {roleLabel(folder === "inbox" ? message.senderRole : message.recipientRole)}
                      </p>
                      <time className="mt-1 block text-xs text-gray-400">
                        {new Intl.DateTimeFormat("en", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "UTC",
                        }).format(new Date(message.createdAt))}
                      </time>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {isUnread && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleRead(message.id)}
                          className="rounded border border-blue-500 px-3 py-1 text-sm text-blue-600 disabled:opacity-60"
                        >
                          Mark read
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDelete(message.id)}
                        className="rounded border border-red-300 px-3 py-1 text-sm text-red-600 disabled:opacity-60"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap break-words text-sm text-gray-700">
                    {message.content}
                  </p>
                </article>
              );
            })}
          </div>
        )}
        {currentPage.hasMore && (
          <button
            type="button"
            disabled={isLoadingOlder}
            onClick={handleLoadOlder}
            className="mt-4 rounded border border-gray-300 px-4 py-2 text-sm disabled:opacity-60"
          >
            {isLoadingOlder ? "Loading..." : "Load older messages"}
          </button>
        )}
      </section>
    </main>
  );
};

export default MessagesClient;
