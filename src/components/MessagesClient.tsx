"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteMessage, markMessageAsRead } from "@/app/actions/actions";
import MessageForm from "@/components/forms/MessageForm";
import type { MessageItem, MessageRecipient, MessageRole } from "@/lib/messages";

type MessageFolder = "inbox" | "sent";

const roleLabel = (role: MessageRole) =>
  role.charAt(0) + role.slice(1).toLowerCase();

const MessagesClient = ({
  inbox,
  sent,
  recipients,
  canCompose,
}: {
  inbox: MessageItem[];
  sent: MessageItem[];
  recipients: MessageRecipient[];
  canCompose: boolean;
}) => {
  const router = useRouter();
  const [folder, setFolder] = useState<MessageFolder>("inbox");
  const [isPending, startTransition] = useTransition();
  const messages = folder === "inbox" ? inbox : sent;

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
        const result = await deleteMessage(id);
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

  return (
    <main className="flex flex-col gap-6 p-4 md:p-6">
      <header>
        <h1 className="text-2xl font-semibold">Messages</h1>
        <p className="mt-1 text-sm text-gray-500">Private messages for your account.</p>
      </header>

      {canCompose && (
        <MessageForm recipients={recipients} onSent={() => router.refresh()} />
      )}

      <section className="rounded-lg bg-white p-4 shadow-sm md:p-5">
        <div className="mb-4 flex gap-2 border-b">
          {(["inbox", "sent"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFolder(item)}
              className={`border-b-2 px-3 py-2 text-sm font-medium capitalize ${
                folder === item
                  ? "border-blue-500 text-blue-600"
                  : "border-transparent text-gray-500"
              }`}
            >
              {item === "inbox" ? `Inbox (${inbox.length})` : `Sent (${sent.length})`}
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
      </section>
    </main>
  );
};

export default MessagesClient;
