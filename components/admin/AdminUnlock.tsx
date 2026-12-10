"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Lock } from "@/components/icons";
import { Logo } from "@/components/Logo";

/** Key prompt in front of the admin dashboard. */
export default function AdminUnlock() {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!key) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
      });
      if (!res.ok) {
        setError((await res.json().catch(() => null))?.error ?? "Couldn’t unlock");
        setBusy(false);
        return;
      }
      setKey("");
      router.refresh();
    } catch {
      setError("Couldn’t reach the server");
      setBusy(false);
    }
  };

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden p-4">
      <div className="admin-backdrop -z-10" aria-hidden>
        <div className="admin-grain" />
      </div>
      <form onSubmit={unlock} className="anim-pop glass-panel w-[400px] max-w-full rounded-[28px] p-6">
        <div className="mb-8 flex items-center justify-between">
          <Logo size={22} textClass="text-[16px]" />
          <span className="grid size-9 place-items-center rounded-full bg-white/[0.07] text-bone/70">
            <Lock size={15} />
          </span>
        </div>
        <h1 className="font-display text-[30px] leading-none">Admin</h1>
        <p className="mt-2 text-[13px] text-bone/50">Numbers, people and what they make.</p>
        <label className="mt-7 block">
          <span className="mb-2 flex items-baseline justify-between text-[12.5px]">
            <span className="text-bone/60">Secret key</span>
            {error && <span className="text-ember">{error}</span>}
          </span>
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!error}
            className="h-11 w-full rounded-[14px] bg-white/[0.06] px-3.5 text-[14px] text-bone outline-none ring-1 ring-transparent transition-[background-color,box-shadow] placeholder:text-bone/25 focus:bg-white/[0.09] focus:ring-ember/60 aria-[invalid=true]:ring-ember/60"
          />
        </label>
        <button
          type="submit"
          disabled={busy || !key}
          className="press mt-4 h-11 w-full cursor-pointer rounded-full bg-ember text-[13.5px] font-semibold text-ink hover:bg-[#ff7247] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Unlocking…" : "Unlock"}
        </button>
      </form>
    </div>
  );
}
