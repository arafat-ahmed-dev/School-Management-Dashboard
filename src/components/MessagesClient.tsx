"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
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
  MessageItem,
  MessagePage,
  MessageRecipient,
  MessageRole,
} from "@/lib/messages";

type MessageFolder = "inbox" | "sent";

const roleLabel = (role: MessageRole) =>
  role.charAt(0) + role.slice(1).toLowerCase();

function mergeMessagePages(
  loaded: MessagePage,
  refreshed: MessagePage,
  deletedIds: Set<string>
): MessagePage {
  const messagesById = new Map<string, MessageItem>();
  for (const message of loaded.messages) {
    if (!deletedIds.has(message.id)) messagesById.set(message.id, message);
  }
  for (const message of refreshed.messages) {
    if (!deletedIds.has(message.id)) messagesById.set(message.id, message);
  }

  const messages = Array.from(messagesById.values()).sort((a, b) => {
    const dateDifference =
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (dateDifference) return dateDifference;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
  const hasMore = loaded.hasMore || refreshed.hasMore;
  const oldestMessage = messages[messages.length - 1];

  return {
    messages,
    hasMore,
    nextCursor:
      hasMore && oldestMessage
        ? {
            id: oldestMessage.id,
            createdAt: new Date(oldestMessage.createdAt).toISOString(),
          }
        : null,
  };
}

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
  const pagesRef = useRef({ inbox, sent });
  const serverPagesRef = useRef({ inbox, sent });
  const deletedMessageIdsRef = useRef({
    inbox: new Set<string>(),
    sent: new Set<string>(),
  });
  const folderRef = useRef<MessageFolder>("inbox");
  const folderGenerationRef = useRef(0);
  const pendingScrollPositionRef = useRef<number | null>(null);
  const [recipientList, setRecipientList] = useState(recipients);
  const [recipientError, setRecipientError] = useState(initialRecipientError);
  const [isRetryingRecipients, setIsRetryingRecipients] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const currentPage = folder === "inbox" ? inboxPage : sentPage;
  const messages = currentPage.messages;

  const updateFolderPage = useCallback(
    (target: MessageFolder, page: MessagePage) => {
      pagesRef.current = { ...pagesRef.current, [target]: page };
      if (target === "inbox") setInboxPage(page);
      else setSentPage(page);
    },
    []
  );

  useLayoutEffect(() => {
    if (
      serverPagesRef.current.inbox === inbox &&
      serverPagesRef.current.sent === sent
    ) {
      return;
    }

    serverPagesRef.current = { inbox, sent };
    folderGenerationRef.current += 1;
    updateFolderPage(
      "inbox",
      mergeMessagePages(
        pagesRef.current.inbox,
        inbox,
        deletedMessageIdsRef.current.inbox
      )
    );
    updateFolderPage(
      "sent",
      mergeMessagePages(
        pagesRef.current.sent,
        sent,
        deletedMessageIdsRef.current.sent
      )
    );
    setIsLoadingOlder(false);
  }, [inbox, sent, updateFolderPage]);

  useLayoutEffect(() => {
    if (pendingScrollPositionRef.current === null) return;
    window.scrollTo(0, pendingScrollPositionRef.current);
    pendingScrollPositionRef.current = null;
  }, [inboxPage, sentPage]);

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
        pendingScrollPositionRef.current = window.scrollY;
        const page = pagesRef.current.inbox;
        updateFolderPage("inbox", {
          ...page,
          messages: page.messages.map((message) =>
            message.id === id ? { ...message, readAt: new Date() } : message
          ),
        });
        router.refresh();
      } catch {
        toast.error("Failed to mark the message as read.");
      }
    });
  };

  const handleDelete = (id: string) => {
    const targetFolder = folder;
    startTransition(async () => {
      try {
        const result = await deleteMessage(id, targetFolder);
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        toast.success("Message deleted from your view.");
        deletedMessageIdsRef.current[targetFolder].add(id);
        pendingScrollPositionRef.current = window.scrollY;
        const page = pagesRef.current[targetFolder];
        updateFolderPage(targetFolder, {
          ...page,
          messages: page.messages.filter((message) => message.id !== id),
        });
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
    const cursor = currentPage.nextCursor;
    if (!cursor) return;
    const requestedFolder = folder;
    const requestGeneration = folderGenerationRef.current;
    setIsLoadingOlder(true);
    try {
      const nextPage = requestedFolder === "inbox"
        ? await getInboxMessages(cursor)
        : await getSentMessages(cursor);
      if (
        requestGeneration !== folderGenerationRef.current ||
        folderRef.current !== requestedFolder
      ) {
        return;
      }

      const latestPage = pagesRef.current[requestedFolder];
      if (
        latestPage.nextCursor?.id !== cursor.id ||
        latestPage.nextCursor.createdAt !== cursor.createdAt
      ) {
        return;
      }
      const existingIds = new Set(latestPage.messages.map((message) => message.id));
      updateFolderPage(requestedFolder, {
        ...nextPage,
        messages: [
          ...latestPage.messages,
          ...nextPage.messages.filter((message) => !existingIds.has(message.id)),
        ],
      });
    } catch (error) {
      if (requestGeneration === folderGenerationRef.current) {
        console.error("Failed to load older messages:", error);
        toast.error("Could not load older messages. Please retry.");
      }
    } finally {
      if (requestGeneration === folderGenerationRef.current) {
        setIsLoadingOlder(false);
      }
    }
  };

  const selectFolder = (target: MessageFolder) => {
    if (folderRef.current === target) return;
    folderRef.current = target;
    folderGenerationRef.current += 1;
    setIsLoadingOlder(false);
    setFolder(target);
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
              onClick={() => selectFolder(item)}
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
