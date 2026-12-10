"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Lock } from "@/components/icons";

/** Ends the admin session on this browser. */
export default function LockButton({ wide = false }: { wide?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/admin", { method: "DELETE" }).catch(() => {});
        router.refresh();
      }}
      className={`press flex h-9 cursor-pointer items-center justify-center gap-1.5 ${wide ? "w-full" : ""} rounded-full bg-bone px-4 text-[13px] font-medium text-ink hover:bg-white disabled:cursor-not-allowed disabled:opacity-50`}
    >
      <Lock size={13} />
      {wide ? "Lock admin" : "Lock"}
    </button>
  );
}
