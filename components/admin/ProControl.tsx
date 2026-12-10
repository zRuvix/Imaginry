"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Plan } from "@/lib/server/admin-data";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** The member's plan, with comp Pro on and off. Paid plans are read-only. */
export default function ProControl({ userId, plan }: { userId: string; plan: Plan }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (body: { pro: boolean; cycle?: "monthly" | "yearly" }) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/members/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn’t save");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t save");
    } finally {
      setBusy(false);
      setArmed(false);
    }
  };

  const paid = plan.pro && !plan.manual;
  const btn =
    "press h-9 cursor-pointer rounded-full px-4 text-[12.5px] font-medium disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="rounded-[18px] bg-white/[0.04] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12px] text-bone/50">Plan</p>
          <p className="mt-1 font-display text-[22px] leading-none">
            {plan.pro ? "Pro" : "Free"}
            {plan.pro && plan.cycle && <span className="ml-2 font-sans text-[13px] text-bone/55">{plan.cycle}</span>}
          </p>
        </div>
        {plan.pro && (
          <span
            className={`rounded-full px-2.5 py-1 text-[11.5px] ${paid ? "bg-[#4ade80]/15 text-[#86efac]" : "bg-ember/15 text-ember"}`}
          >
            {paid ? "Paid" : "Comp"}
          </span>
        )}
      </div>
      <p className="mt-2 text-[12px] text-bone/45">
        {plan.pro && plan.renewsAt
          ? `${paid ? "Renews" : "Shown as renewing"} ${day(plan.renewsAt)}`
          : plan.status
            ? `Last subscription: ${plan.status}`
            : "Never subscribed"}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {paid ? (
          <p className="text-[12px] text-bone/45">Paid through Dodo. Manage it in the Dodo dashboard.</p>
        ) : plan.pro ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => (armed ? send({ pro: false }) : setArmed(true))}
            onBlur={() => !busy && setArmed(false)}
            className={`${btn} ${armed ? "bg-[#e5484d] text-white" : "bg-white/[0.08] text-bone hover:bg-white/[0.14]"}`}
          >
            {busy ? "Saving…" : armed ? "Revoke Pro now?" : "Revoke comp Pro"}
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => send({ pro: true, cycle: "yearly" })} className={`${btn} bg-ember text-ink hover:bg-[#ff7247]`}>
              {busy ? "Saving…" : "Give Pro for a year"}
            </button>
            <button type="button" disabled={busy} onClick={() => send({ pro: true, cycle: "monthly" })} className={`${btn} bg-white/[0.08] text-bone hover:bg-white/[0.14]`}>
              A month
            </button>
          </>
        )}
      </div>
      {error && <p className="mt-2 text-[12px] text-ember">{error}</p>}
    </div>
  );
}
