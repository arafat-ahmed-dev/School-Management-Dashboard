import type { UserRole } from "@/lib/access-control";

export type MessageRole = "ADMIN" | "TEACHER" | "STUDENT" | "PARENT";

export interface MessageRecipient {
  id: string;
  name: string;
  email: string | null;
  role: UserRole;
}

export interface MessageItem {
  id: string;
  senderId: string;
  senderRole: MessageRole;
  senderName: string;
  recipientId: string;
  recipientRole: MessageRole;
  recipientName: string;
  subject: string;
  content: string;
  createdAt: Date;
  readAt: Date | null;
}
