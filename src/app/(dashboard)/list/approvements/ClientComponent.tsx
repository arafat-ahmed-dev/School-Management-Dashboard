"use client";

import Image from "next/image";
import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";

interface ClientComponentProps {
  item: {
    id: number;
    name: string;
    class?: { name: string };
    subjects?: { subjectId: string }[];
    students?: { name: string }[];
    createdAt?: string;
    approved: string;
  };
  role: "student" | "teacher" | "parent" | "admin";
}

const ClientComponent = ({ item, role }: ClientComponentProps) => {
  const [approved, setApproved] = useState(item.approved);
  const [deleted, setDeleted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleAction = async (id: number, action: "ACCEPTED" | "CANCEL") => {
    setLoading(true);
    try {
      const response = await axios.post("/api/auth/approval", {
        id,
        action,
        role,
      });
      
      if (response.status === 200) {
        if (action === "ACCEPTED") {
          setApproved("ACCEPTED");
          toast.success("User approved successfully");
        } else {
          setDeleted(true);
          toast.success("User cancelled successfully");
        }
      } else {
        toast.error(
          `Failed to ${action === "ACCEPTED" ? "approve" : "cancel"} user`
        );
      }
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  if (deleted) {
    return null;
  }

  return (
    <tr
      key={item.id}
      className="border-b border-gray-200 text-sm even:bg-slate-50 hover:bg-aamPurpleLight"
    >
      <td className="flex items-center gap-4 p-2 text-xs md:p-4 md:px-2 md:text-sm">
        {item.name}
      </td>
      {role !== "admin" && (
        <td className="text-xs capitalize md:text-sm">
          {item.class?.name ||
            item.subjects?.map((subject) => subject.subjectId).join(", ") ||
            item.students?.map((student) => student.name).join(", ")}
        </td>
      )}
      <td className="hidden p-2 text-xs md:table-cell">
        {new Intl.DateTimeFormat("en-US").format(
          new Date(item.createdAt || Date.now())
        )}
      </td>
      <td className="hidden p-2 text-xs md:table-cell">{approved}</td>
      <td>
        <div className="flex flex-col items-center justify-center gap-2 md:flex-row">
          {approved === "PENDING" && (
            <>
              <button
                className="w-[60px] rounded bg-green-500 px-2 py-1 text-[11px] text-white md:w-[75px] md:text-sm"
                onClick={() => handleAction(item.id, "ACCEPTED")}
                disabled={loading}
              >
                {loading ? "Loading..." : "Approve"}
              </button>
              <button
                className="w-[60px] rounded bg-red-500 px-2 py-1 text-[11px] text-white md:w-[75px] md:text-sm"
                onClick={() => handleAction(item.id, "CANCEL")}
                disabled={loading}
              >
                {loading ? "Loading..." : "Cancel"}
              </button>
            </>
          )}
          {approved === "ACCEPTED" && (
            <Image
              src="/approvement2.png"
              width={20}
              height={20}
              alt="checkmark"
            />
          )}
        </div>
      </td>
    </tr>
  );
};

export default ClientComponent;
