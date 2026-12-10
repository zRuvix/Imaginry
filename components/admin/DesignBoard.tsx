"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useDesignImages } from "@/components/explore/DesignGrid";
import { Trash } from "@/components/icons";
import type { SharedDesign } from "@/lib/profile";
import type { AdminDesign } from "@/lib/server/admin-data";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Published designs with live thumbnails and a two-step take-down. */
export default function DesignBoard({ designs, compact = false }: { designs: AdminDesign[]; compact?: boolean }) {
  const router = useRouter();
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  const [arming, setArming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shown = designs.filter((d) => !gone.has(d.id));
  // useDesignImages takes the Explore shape; only id and data are read.
  const asShared = useMemo<SharedDesign[]>(
    () => shown.map((d) => ({ id: d.id, title: d.title, data: d.data, createdAt: d.createdAt, username: d.username ?? "", image: null })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown.map((d) => d.id).join("|")],
  );
  const urls = useDesignImages(asShared);

  const remove = async (d: AdminDesign) => {
    setBusy(d.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/designs/${encodeURIComponent(d.id)}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn’t delete");
      setGone((s) => new Set(s).add(d.id));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t delete");
    } finally {
      setBusy(null);
      setArming(null);
    }
  };

  if (!shown.length) return <p className="px-1 py-6 text-[13px] text-bone/45">No designs here.</p>;

  return (
    <>
      {error && <p className="mb-3 rounded-[12px] bg-ember/10 px-3 py-2 text-[12.5px] text-ember">{error}</p>}
      <ul className={`grid gap-3 ${compact ? "grid-cols-2" : "grid-cols-2 md:grid-cols-3 xl:grid-cols-4"}`}>
        {shown.map((d) => {
          const armed = arming === d.id;
          return (
            <li key={d.id} className="group overflow-hidden rounded-[18px] bg-white/[0.035]">
              <div className="relative aspect-[4/3] overflow-hidden bg-surface">
                {urls[d.id] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={urls[d.id]}
                    alt={d.title}
                    className="size-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="skeleton size-full" />
                )}
                {!d.isPublic && (
                  <span className="absolute left-2 top-2 rounded-full bg-ink/75 px-2 py-0.5 text-[11px] text-bone/80 backdrop-blur-md">
                    Private profile
                  </span>
                )}
                <button
                  type="button"
                  disabled={busy === d.id}
                  onClick={() => (armed ? remove(d) : setArming(d.id))}
                  onBlur={() => armed && busy !== d.id && setArming(null)}
                  aria-label={armed ? `Confirm deleting ${d.title}` : `Delete ${d.title}`}
                  className={`press absolute right-2 top-2 flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium backdrop-blur-md transition-[opacity,background-color] disabled:opacity-60 ${
                    armed
                      ? "bg-[#e5484d] text-white opacity-100"
                      : "bg-ink/70 text-bone/85 opacity-100 hover:bg-ink/90 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                  }`}
                >
                  <Trash size={12} />
                  {busy === d.id ? "Deleting…" : armed ? "Delete for good?" : compact ? null : "Delete"}
                </button>
              </div>
              <div className="flex items-center gap-2.5 p-3">
                {d.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={d.picture} alt="" referrerPolicy="no-referrer" className="size-7 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ember/20 text-[11.5px] text-ember">
                    {(d.name || d.email).slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px]">{d.title}</p>
                  <p className="truncate text-[11.5px] text-bone/45">
                    {compact ? (
                      day(d.createdAt)
                    ) : (
                      <>
                        <Link href={`/admin?view=people&member=${d.userId}`} className="hover:text-ember">
                          {d.username ? `@${d.username}` : d.name}
                        </Link>
                        {" · "}
                        {day(d.createdAt)}
                      </>
                    )}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
