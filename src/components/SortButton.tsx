"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

interface SortButtonProps {
  sortLabel: string;
  defaultOrder?: "asc" | "desc";
}

export default function SortButton({
  sortLabel,
  defaultOrder = "asc",
}: SortButtonProps) {
  const [sortOrder, setSortOrder] = useState(defaultOrder);
  const router = useRouter();

  useEffect(() => {
    const syncSortOrder = () => {
      const currentOrder = new URLSearchParams(window.location.search).get(
        "sortOrder"
      );
      setSortOrder(
        currentOrder === "asc" || currentOrder === "desc"
          ? currentOrder
          : defaultOrder
      );
    };

    syncSortOrder();
    window.addEventListener("popstate", syncSortOrder);
    return () => window.removeEventListener("popstate", syncSortOrder);
  }, [defaultOrder]);

  const toggleSortOrder = () => {
    const params = new URLSearchParams(window.location.search);
    const urlOrder = params.get("sortOrder");
    const currentOrder =
      urlOrder === "asc" || urlOrder === "desc" ? urlOrder : defaultOrder;
    const nextOrder = currentOrder === "asc" ? "desc" : "asc";
    params.set("sortOrder", nextOrder);
    params.set("page", "1");
    setSortOrder(nextOrder);
    router.push(`${window.location.pathname}?${params}`);
  };

  const nextOrder = sortOrder === "asc" ? "descending" : "ascending";

  return (
    <button
      type="button"
      aria-label={`Sort ${sortLabel} ${nextOrder}`}
      title={`Sort by ${sortLabel} ${nextOrder}`}
      onClick={toggleSortOrder}
      className="flex size-8 items-center justify-center rounded-full bg-aamYellow"
    >
      <Image
        src="/sort.png"
        alt=""
        width={14}
        height={14}
        className={`transition-transform ${
          sortOrder === "asc" ? "rotate-180" : ""
        }`}
      />
    </button>
  );
}
