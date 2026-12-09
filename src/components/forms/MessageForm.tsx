
"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { sendMessage } from "@/app/actions/actions";
import type { MessageRecipient } from "@/lib/messages";

function createSubmissionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const MessageForm = ({
  recipients,
  recipientError,
  isRetryingRecipients,
  onRetryRecipients,
  onSent,
}: {
  recipients: MessageRecipient[];
  recipientError: string | null;
  isRetryingRecipients: boolean;
  onRetryRecipients: () => void;
  onSent: () => void;
}) => {
  const [isPending, startTransition] = useTransition();
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState("");
  const [submissionId, setSubmissionId] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const [recipientRole, recipientId] = recipient.split(":");
    if (!recipientRole || !recipientId) {
      toast.error("Choose an approved recipient.");
      return;
    }

    const requestId = submissionId ?? createSubmissionId();
    setSubmissionId(requestId);
    startTransition(async () => {
      try {
        const result = await sendMessage({
          id: requestId,
          recipientId,
          recipientRole,
          subject,
          content,
        });
        if (!result.success) {
          toast.error(result.error);
          return;
        }

        toast.success("Message sent.");
        setRecipient("");
        setSubject("");
        setContent("");
        setSubmissionId(null);
        onSent();
      } catch {
        toast.error("Failed to send message. Please try again.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 rounded-lg bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">Compose message</h2>
      {recipientError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-600">
          <span>{recipientError}</span>
          <button
            type="button"
            disabled={isRetryingRecipients}
            onClick={onRetryRecipients}
            className="rounded border border-red-300 px-3 py-1 disabled:opacity-60"
          >
            {isRetryingRecipients ? "Retrying..." : "Retry"}
          </button>
        </div>
      ) : recipients.length === 0 ? (
        <p className="text-sm text-gray-500">There are no approved accounts to message.</p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Recipient
            <select
              required
              disabled={isPending}
              value={recipient}
              onChange={(event) => {
                setRecipient(event.target.value);
                setSubmissionId(null);
              }}
              className="rounded-md border border-gray-300 p-2 font-normal"
            >
              <option value="">Select an approved account</option>
              {recipients.map((item) => (
                <option key={`${item.role}:${item.id}`} value={`${item.role}:${item.id}`}>
                  {item.name} ({item.role}){item.email ? ` — ${item.email}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Subject
            <input
              required
              maxLength={120}
              disabled={isPending}
              value={subject}
              onChange={(event) => {
                setSubject(event.target.value);
                setSubmissionId(null);
              }}
              className="rounded-md border border-gray-300 p-2 font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Message
            <textarea
              required
              maxLength={5000}
              rows={5}
              disabled={isPending}
              value={content}
              onChange={(event) => {
                setContent(event.target.value);
                setSubmissionId(null);
              }}
              className="rounded-md border border-gray-300 p-2 font-normal"
            />
          </label>
          <button
            type="submit"
            disabled={isPending}
            className="w-max rounded-md bg-blue-500 px-4 py-2 text-white disabled:opacity-60"
          >
            {isPending ? "Sending..." : "Send message"}
          </button>
        </>
      )}
    </form>
  );
};

export default MessageForm;
