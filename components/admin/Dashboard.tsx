import Link from "next/link";
import type { ComponentType } from "react";
import { Activity, ArrowUpRight, Category, Image as ImageIcon, People } from "@/components/icons";
import { Logo } from "@/components/Logo";
import { EVENT_KINDS, type EventKind } from "@/lib/events";
import type { AdminDesign, MemberDetail, MemberRow } from "@/lib/server/admin-data";
import type { Day, Metrics, Person } from "@/lib/server/metrics";
import DesignBoard from "./DesignBoard";
import LockButton from "./LockButton";
import ProControl from "./ProControl";

export const ADMIN_VIEWS = ["overview", "activity", "people", "designs"] as const;
export type AdminView = (typeof ADMIN_VIEWS)[number];

const n = (v: number) => v.toLocaleString("en-US");

function ago(iso: string | null, now: number) {
  if (!iso) return "—";
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const weekday = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

/* ------------------------------------------------------------------ sidebar */

type NavItem = { view: AdminView; label: string; Icon: ComponentType<{ size?: number }>; count?: number };

function Sidebar({ m, view, time }: { m: Metrics; view: AdminView; time: string }) {
  const items: NavItem[] = [
    { view: "overview", label: "Overview", Icon: Category },
    { view: "activity", label: "Activity", Icon: Activity },
    { view: "people", label: "People", Icon: People, count: m.users.total },
    { view: "designs", label: "Designs", Icon: ImageIcon, count: m.designs.total },
  ];
  const today = m.days[m.days.length - 1];
  return (
    <aside className="sticky top-0 hidden h-screen w-[256px] shrink-0 flex-col bg-[#100e0c] p-4 lg:flex">
      <div className="flex items-center justify-between px-2 pt-1">
        <Link href="/" className="group press">
          <Logo size={22} textClass="text-[16px]" />
        </Link>
        <span className="rounded-full bg-white/[0.07] px-2.5 py-1 text-[11.5px] text-bone/65">Admin</span>
      </div>

      {/* A small render of the masthead light, carrying today's pulse */}
      <div className="relative isolate mt-6 overflow-hidden rounded-[20px] p-4">
        <div className="admin-backdrop -z-10" aria-hidden>
          <div className="admin-grain" />
        </div>
        <p className="text-[12px] text-bone/60">Visitors today</p>
        <p className="mt-1 font-display text-[34px] leading-none tabular-nums">{n(m.activity.visitorsToday)}</p>
        <p className="mt-3 text-[12px] text-bone/60">
          <span className="text-ember">+{n(today.signups)}</span> sign-ups · {n(today.exports)} exports
        </p>
      </div>

      <nav className="mt-6 space-y-1" aria-label="Admin">
        <p className="px-3 pb-1.5 text-[12px] text-bone/35">Dashboard</p>
        {items.map(({ view: v, label, Icon, count }) => {
          const active = v === view;
          return (
            <Link
              key={v}
              href={v === "overview" ? "/admin" : `/admin?view=${v}`}
              aria-current={active ? "page" : undefined}
              className={`press group relative flex h-10 items-center gap-3 rounded-[12px] px-3 text-[13.5px] transition-colors ${
                active ? "bg-white/[0.07] text-bone" : "text-bone/55 hover:bg-white/[0.04] hover:text-bone"
              }`}
            >
              {active && <span className="absolute -left-4 top-2 bottom-2 w-[3px] rounded-r-full bg-ember" />}
              <span className={active ? "text-ember" : "text-bone/45 group-hover:text-bone/80"}>
                <Icon size={16} />
              </span>
              <span className="flex-1">{label}</span>
              {count !== undefined && <span className="text-[11.5px] tabular-nums text-bone/35">{n(count)}</span>}
            </Link>
          );
        })}

        <p className="px-3 pb-1.5 pt-5 text-[12px] text-bone/35">Go to</p>
        {[
          ["/studio", "Studio"],
          ["/explore", "Explore"],
        ].map(([href, label]) => (
          <Link
            key={href}
            href={href}
            className="press group flex h-10 items-center gap-3 rounded-[12px] px-3 text-[13.5px] text-bone/55 transition-colors hover:bg-white/[0.04] hover:text-bone"
          >
            <span className="flex-1">{label}</span>
            <span className="text-bone/30 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-bone/70">
              <ArrowUpRight size={13} />
            </span>
          </Link>
        ))}
      </nav>

      <div className="mt-auto space-y-3">
        <p className="flex items-center gap-2 px-3 text-[12px] text-bone/45">
          <span className="admin-live size-1.5 rounded-full bg-[#4ade80]" />
          Updated {time} · UTC days
        </p>
        <LockButton wide />
      </div>
    </aside>
  );
}

/** Below lg the sidebar folds into a top bar and a row of tabs. */
function MobileNav({ view }: { view: AdminView }) {
  const tabs: [AdminView, string][] = [
    ["overview", "Overview"],
    ["activity", "Activity"],
    ["people", "People"],
    ["designs", "Designs"],
  ];
  return (
    <div className="sticky top-0 z-20 bg-ink/85 px-4 pb-3 pt-4 backdrop-blur-xl lg:hidden">
      <div className="flex items-center justify-between">
        <Link href="/" className="group press">
          <Logo size={20} textClass="text-[15px]" />
        </Link>
        <LockButton />
      </div>
      <nav className="no-scrollbar mt-3 flex gap-1 overflow-x-auto" aria-label="Admin">
        {tabs.map(([v, label]) => (
          <Link
            key={v}
            href={v === "overview" ? "/admin" : `/admin?view=${v}`}
            aria-current={v === view ? "page" : undefined}
            className={`press shrink-0 rounded-full px-4 py-2 text-[13px] ${
              v === view ? "bg-bone text-ink" : "bg-white/[0.05] text-bone/65 hover:text-bone"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/* ------------------------------------------------------------------ shared pieces */

function PageHead({ title, sub, time }: { title: string; sub: string; time: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pb-2">
      <div>
        <h1 className="font-display text-[clamp(28px,3.4vw,38px)] leading-none">{title}</h1>
        <p className="mt-2 text-[13.5px] text-bone/50">{sub}</p>
      </div>
      <p className="hidden text-[12px] text-bone/40 sm:block lg:hidden">Updated {time}</p>
    </div>
  );
}

function Panel({ title, aside, children, className = "" }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-[22px] bg-white/[0.035] p-5 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[17px]">{title}</h2>
        {aside && <div className="text-[12px] tabular-nums text-bone/40">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ overview */

function Readout({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-[13px] text-bone/75">{label}</p>
        <p className="mt-0.5 truncate text-[12px] text-bone/45">{sub}</p>
      </div>
      <p className="font-display text-[26px] leading-none tabular-nums">{n(value)}</p>
    </div>
  );
}

function Hero({ m }: { m: Metrics }) {
  const today = m.days[m.days.length - 1];
  return (
    <section className="relative isolate overflow-hidden rounded-[26px]">
      <div className="admin-backdrop -z-10" aria-hidden>
        <div className="admin-grain" />
      </div>
      <div className="grid gap-8 p-5 pt-10 md:grid-cols-[1fr_330px] md:items-end md:p-7 md:pt-16">
        <div className="anim-rise">
          <p className="text-[14px] text-bone/60">People on Imaginry</p>
          <p className="mt-2 font-display text-[clamp(60px,9vw,124px)] leading-[0.88] tracking-[-0.02em] tabular-nums">
            {n(m.users.total)}
          </p>
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-bone/60">
            <span>
              <span className="text-ember">+{n(m.users.d7)}</span> this week
            </span>
            <span>
              <span className="text-bone">+{n(m.users.d30)}</span> in 30 days
            </span>
            <span>
              <span className="text-bone">{n(m.users.publicProfiles)}</span> public profiles
            </span>
          </p>
        </div>
        <div className="anim-rise glass-panel rounded-[20px] p-4 [animation-delay:90ms]">
          <div className="divide-y divide-white/[0.07]">
            <Readout label="Sign-ups today" value={today.signups} sub={`${n(m.users.d1)} in the last 24 hours`} />
            <Readout label="Visitors today" value={m.activity.visitorsToday} sub={`${n(m.activity.visits7)} studio visits this week`} />
            <Readout label="Active members" value={m.activity.activeUsers7} sub="signed in, last 7 days" />
          </div>
        </div>
      </div>
    </section>
  );
}

function Ledger({ m }: { m: Metrics }) {
  const today = m.days[m.days.length - 1];
  const perVisitor = today.visitors ? today.exports / today.visitors : 0;
  const cells = [
    { label: "Exports this week", value: n(m.activity.exports7), sub: `${n(m.activity.exportsAll)} all time` },
    { label: "Published designs", value: n(m.designs.total), sub: `+${n(m.designs.d7)} this week` },
    { label: "Exports today", value: n(today.exports), sub: `${perVisitor.toFixed(2)} per visitor` },
    {
      label: "Profiles public",
      value: m.users.total ? `${Math.round((m.users.publicProfiles / m.users.total) * 100)}%` : "0%",
      sub: `${n(m.users.publicProfiles)} of ${n(m.users.total)}`,
    },
  ];
  return (
    <section className="grid grid-cols-2 rounded-[22px] bg-white/[0.035] md:grid-cols-4">
      {cells.map((c, i) => (
        <div
          key={c.label}
          className={`border-white/[0.06] px-5 py-4 ${i % 2 ? "border-l" : ""} ${i > 1 ? "border-t md:border-t-0" : ""} ${i === 2 ? "md:border-l" : ""}`}
        >
          <p className="text-[12.5px] text-bone/55">{c.label}</p>
          <p className="mt-1.5 font-display text-[24px] leading-none tabular-nums">{c.value}</p>
          <p className="mt-2 text-[12px] text-bone/40">{c.sub}</p>
        </div>
      ))}
    </section>
  );
}

/* ------------------------------------------------------------------ 30-day dot readout */

const ROWS = 8;

/** One series as a halftone strip: a column of dots per day, lit to its height. */
function DotStrip({ title, days, pick }: { title: string; days: Day[]; pick: (d: Day) => number }) {
  const values = days.map(pick);
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <div className="grid gap-3 py-5 first:pt-1 last:pb-1 md:grid-cols-[150px_1fr] md:items-end md:gap-6">
      <div className="flex items-baseline justify-between md:block">
        <p className="text-[13.5px]">{title}</p>
        <p className="mt-1 text-[12px] tabular-nums text-bone/45">
          <span className="font-display text-[20px] text-bone">{n(total)}</span>
          <span className="ml-2 md:ml-0 md:mt-1 md:block">peak {n(Math.max(0, ...values))}</span>
        </p>
      </div>
      <div className="flex items-end gap-[3px]" role="img" aria-label={`${title}: ${n(total)} in 30 days`}>
        {days.map((d, i) => {
          const v = values[i];
          const lit = v ? Math.max(1, Math.round((v / max) * ROWS)) : 0;
          return (
            <div
              key={d.day}
              tabIndex={0}
              aria-label={`${shortDay(d.day)}: ${n(v)}`}
              className={`admin-col group relative flex flex-1 flex-col-reverse items-center gap-[3px] rounded-[6px] py-1 ${
                i === days.length - 1 ? "bg-white/[0.05]" : ""
              }`}
            >
              {Array.from({ length: ROWS }, (_, r) => (
                <span key={r} className="admin-dot" data-on={r < lit ? "" : undefined} />
              ))}
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-[10px] bg-raised px-2.5 py-1.5 text-[12px] shadow-lg group-hover:block group-focus-visible:block">
                <span className="text-bone/55">{shortDay(d.day)}</span> <span className="tabular-nums text-bone">{n(v)}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Readout30({ days }: { days: Day[] }) {
  return (
    <Panel title="Last 30 days" aside={<span className="hidden sm:inline">Each column is a day, scaled to its own peak</span>}>
      <div className="mt-3 divide-y divide-white/[0.06]">
        <DotStrip title="Visitors" days={days} pick={(d) => d.visitors} />
        <DotStrip title="Sign-ups" days={days} pick={(d) => d.signups} />
        <DotStrip title="Exports" days={days} pick={(d) => d.exports} />
      </div>
      <div className="mt-1 grid text-[11px] text-bone/35 md:grid-cols-[150px_1fr] md:gap-6">
        <span className="hidden md:block" />
        <div className="flex justify-between">
          <span>{shortDay(days[0].day)}</span>
          <span>{shortDay(days[Math.floor(days.length / 2)].day)}</span>
          <span className="text-bone/60">Today</span>
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ actions */

const KIND_TONES = ["#ff5a2c", "#ff8152", "#ffa57e", "#ffc9ad", "#ede7dc", "#8f887d"];

function Kinds({ byKind }: { byKind: Partial<Record<EventKind, number>> }) {
  const rows = (Object.keys(EVENT_KINDS) as EventKind[]).map((k, i) => ({ k, v: byKind[k] ?? 0, tone: KIND_TONES[i] }));
  const total = rows.reduce((a, r) => a + r.v, 0);
  return (
    <Panel title="Actions" aside={`${n(total)} in 30 days`}>
      <div className="mt-5 flex h-3 gap-[3px] overflow-hidden rounded-full bg-white/[0.05]">
        {total > 0 &&
          rows
            .filter((r) => r.v > 0)
            .map((r) => (
              <span
                key={r.k}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(r.v / total) * 100}%`, background: r.tone }}
                title={`${EVENT_KINDS[r.k]}: ${n(r.v)}`}
              />
            ))}
      </div>
      <ul className="mt-5 space-y-1">
        {rows.map(({ k, v, tone }) => (
          <li key={k} className="flex items-center gap-3 rounded-[10px] px-2 py-1.5 text-[13px] hover:bg-white/[0.03]">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: tone }} />
            <span className="flex-1 text-bone/70">{EVENT_KINDS[k]}</span>
            <span className="tabular-nums">{n(v)}</span>
            <span className="w-11 text-right text-[12px] tabular-nums text-bone/40">
              {total ? `${Math.round((v / total) * 100)}%` : "—"}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The last two weeks as a ledger, newest first. */
function DailyLog({ days }: { days: Day[] }) {
  const recent = days.slice(-14).reverse();
  const top = Math.max(1, ...recent.map((d) => d.visitors));
  const th = "px-3 py-2.5 text-right font-normal text-bone/40";
  const td = "px-3 py-2.5 text-right tabular-nums";
  return (
    <Panel title="Day by day" aside="Last 14 days">
      <div className="-mx-2 mt-3 overflow-x-auto">
        <table className="w-full min-w-[480px] text-[12.5px]">
          <thead>
            <tr>
              <th className="px-3 py-2.5 text-left font-normal text-bone/40">Day</th>
              <th className="w-[38%] px-3 py-2.5 text-left font-normal text-bone/40">Visitors</th>
              <th className={th}>Sign-ups</th>
              <th className={th}>Exports</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((d, i) => (
              <tr key={d.day} className="border-t border-white/[0.05] transition-colors hover:bg-white/[0.03]">
                <td className="px-3 py-2.5">
                  <span className={i === 0 ? "text-ember" : ""}>{i === 0 ? "Today" : shortDay(d.day)}</span>
                  <span className="ml-2 text-bone/35">{weekday(d.day)}</span>
                </td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-3">
                    <span className="h-1.5 flex-1 rounded-full bg-white/[0.05]">
                      <span className="block h-full rounded-full bg-ember/85" style={{ width: `${(d.visitors / top) * 100}%` }} />
                    </span>
                    <span className="w-10 text-right tabular-nums">{n(d.visitors)}</span>
                  </span>
                </td>
                <td className={td}>{n(d.signups)}</td>
                <td className={td}>{n(d.exports)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ people */

function Who({ p }: { p: Pick<Person, "id" | "name" | "email" | "username" | "picture"> }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {p.picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.picture} alt="" referrerPolicy="no-referrer" className="size-8 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ember/20 text-[12.5px] text-ember">
          {(p.name || p.email).slice(0, 1).toUpperCase()}
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-[13px]">
          <Link href={`/admin?view=people&member=${p.id}`} className="transition-colors hover:text-ember">
            {p.name || "Unnamed"}
          </Link>
          {p.username && (
            <Link href={`/profile/${p.username}`} className="ml-1.5 text-bone/40 transition-colors hover:text-ember">
              @{p.username}
            </Link>
          )}
        </p>
        <p className="truncate text-[12px] text-bone/40">{p.email}</p>
      </div>
    </div>
  );
}

function PeopleTable({
  title,
  people,
  now,
  ranked,
  showJoined,
  compact,
  empty,
  more,
}: {
  title: string;
  people: Person[];
  now: number;
  ranked?: boolean;
  showJoined?: boolean;
  /** Only the person, activity and last seen: for the overview. */
  compact?: boolean;
  empty: string;
  more?: string;
}) {
  const th = "px-3 py-2.5 text-right font-normal text-bone/40";
  const td = "px-3 py-3 text-right tabular-nums";
  const most = Math.max(1, ...people.map((p) => p.events));
  return (
    <section className="rounded-[22px] bg-white/[0.035] p-2">
      <div className="flex items-baseline justify-between px-3 pb-1 pt-3">
        <h2 className="font-display text-[17px]">{title}</h2>
        {more ? (
          <Link href={more} className="text-[12.5px] text-bone/50 transition-colors hover:text-ember">
            See all
          </Link>
        ) : (
          <p className="text-[12px] tabular-nums text-bone/40">{people.length ? `${people.length} shown` : ""}</p>
        )}
      </div>
      {people.length === 0 ? (
        <p className="px-3 pb-4 pt-2 text-[13px] text-bone/45">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={`w-full text-[12.5px] ${compact ? "min-w-[440px]" : "min-w-[760px]"}`}>
            <thead>
              <tr>
                {ranked && <th className="w-10 px-3 py-2.5 text-left font-normal text-bone/40">#</th>}
                <th className="px-3 py-2.5 text-left font-normal text-bone/40">Person</th>
                {ranked && <th className="w-[130px] px-3 py-2.5 text-left font-normal text-bone/40">Activity</th>}
                {showJoined && <th className={th}>Joined</th>}
                {!compact && (
                  <>
                    <th className={th}>Visits</th>
                    <th className={th}>Exports</th>
                    <th className={th}>Shares</th>
                    <th className={th}>Published</th>
                  </>
                )}
                <th className={th}>Last seen</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p, i) => (
                <tr key={p.id} className="border-t border-white/[0.05] transition-colors hover:bg-white/[0.03]">
                  {ranked && (
                    <td className={`px-3 py-3 font-display text-[15px] tabular-nums ${i < 3 ? "text-ember" : "text-bone/35"}`}>
                      {i + 1}
                    </td>
                  )}
                  <td className="max-w-[320px] px-3 py-3">
                    <Who p={p} />
                  </td>
                  {ranked && (
                    <td className="px-3 py-3">
                      <span className="block h-1.5 rounded-full bg-white/[0.05]">
                        <span
                          className="block h-full rounded-full bg-ember/85"
                          style={{ width: `${Math.max(4, (p.events / most) * 100)}%` }}
                        />
                      </span>
                    </td>
                  )}
                  {showJoined && <td className={`${td} text-bone/60`}>{ago(p.joined, now)}</td>}
                  {!compact && (
                    <>
                      <td className={td}>{n(p.visits)}</td>
                      <td className={td}>{n(p.exports)}</td>
                      <td className={td}>{n(p.shares)}</td>
                      <td className={td}>{n(p.publishes)}</td>
                    </>
                  )}
                  <td className={`${td} text-bone/55`}>{ago(p.lastSeen, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ search */

function SearchBar({ view, q, placeholder }: { view: AdminView; q: string; placeholder: string }) {
  return (
    <form action="/admin" method="get" role="search" className="flex gap-2">
      <input type="hidden" name="view" value={view} />
      <label className="relative flex-1">
        <span className="sr-only">{placeholder}</span>
        <svg viewBox="0 0 20 20" aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-bone/40">
          <circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m14 14 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          className="h-12 w-full rounded-full bg-white/[0.05] pl-11 pr-4 text-[14px] text-bone outline-none ring-1 ring-transparent transition-[background-color,box-shadow] placeholder:text-bone/35 focus:bg-white/[0.08] focus:ring-ember/50"
        />
      </label>
      <button type="submit" className="press h-12 cursor-pointer rounded-full bg-bone px-5 text-[13.5px] font-medium text-ink hover:bg-white">
        Search
      </button>
      {q && (
        <Link
          href={`/admin?view=${view}`}
          className="press hidden h-12 items-center rounded-full bg-white/[0.05] px-5 text-[13.5px] text-bone/70 hover:text-bone sm:flex"
        >
          Clear
        </Link>
      )}
    </form>
  );
}

function SearchResults({ q, results, now }: { q: string; results: MemberRow[]; now: number }) {
  const th = "px-3 py-2.5 text-right font-normal text-bone/40";
  const td = "px-3 py-3 text-right tabular-nums";
  return (
    <section className="rounded-[22px] bg-white/[0.035] p-2">
      <div className="flex items-baseline justify-between px-3 pb-1 pt-3">
        <h2 className="font-display text-[17px]">
          Results for <span className="text-ember">“{q}”</span>
        </h2>
        <p className="text-[12px] tabular-nums text-bone/40">
          {results.length === 40 ? "First 40" : `${results.length} found`}
        </p>
      </div>
      {results.length === 0 ? (
        <p className="px-3 pb-4 pt-2 text-[13px] text-bone/45">Nobody matches. Try part of a name, an email or a username.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[12.5px]">
            <thead>
              <tr>
                <th className="px-3 py-2.5 text-left font-normal text-bone/40">Person</th>
                <th className="px-3 py-2.5 text-left font-normal text-bone/40">Plan</th>
                <th className={th}>Joined</th>
                <th className={th}>Designs</th>
                <th className={th}>Events</th>
                <th className={th}>Last seen</th>
              </tr>
            </thead>
            <tbody>
              {results.map((p) => (
                <tr key={p.id} className="border-t border-white/[0.05] transition-colors hover:bg-white/[0.03]">
                  <td className="max-w-[320px] px-3 py-3">
                    <Who p={p} />
                  </td>
                  <td className="px-3 py-3">
                    <PlanChip pro={p.pro} />
                  </td>
                  <td className={`${td} text-bone/60`}>{ago(p.joined, now)}</td>
                  <td className={td}>{n(p.designs)}</td>
                  <td className={td}>{n(p.events)}</td>
                  <td className={`${td} text-bone/55`}>{ago(p.lastSeen, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const PlanChip = ({ pro }: { pro: boolean }) => (
  <span className={`rounded-full px-2 py-0.5 text-[11.5px] ${pro ? "bg-ember/15 text-ember" : "bg-white/[0.06] text-bone/50"}`}>
    {pro ? "Pro" : "Free"}
  </span>
);

/* ------------------------------------------------------------------ member panel */

function MemberPanel({ member: u, now, closeHref }: { member: MemberDetail; now: number; closeHref: string }) {
  const kinds = (Object.keys(EVENT_KINDS) as EventKind[]).map((k, i) => ({ k, v: u.byKind30[k] ?? 0, tone: KIND_TONES[i] }));
  const total30 = kinds.reduce((a, r) => a + r.v, 0);
  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={`${u.name}, member details`}>
      <Link href={closeHref} scroll={false} aria-label="Close" className="frost-scrim admin-fade absolute inset-0 block" />
      <aside className="admin-drawer absolute inset-y-0 right-0 flex w-full max-w-[480px] flex-col overflow-y-auto bg-[#141210] shadow-[0_0_80px_rgba(0,0,0,0.6)]">
        {/* Header on the ember light, like the overview */}
        <div className="relative isolate shrink-0 overflow-hidden p-5 pb-6">
          <div className="admin-backdrop -z-10" aria-hidden>
            <div className="admin-grain" />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-bone/55">Member</span>
            <Link
              href={closeHref}
              scroll={false}
              className="press grid size-9 place-items-center rounded-full bg-white/[0.08] text-bone/80 hover:bg-white/[0.14] hover:text-bone"
              aria-label="Close"
            >
              <svg viewBox="0 0 20 20" className="size-4" aria-hidden>
                <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </Link>
          </div>
          <div className="mt-8 flex items-center gap-4">
            {u.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={u.picture} alt="" referrerPolicy="no-referrer" className="size-16 rounded-full object-cover ring-2 ring-white/10" />
            ) : (
              <span className="grid size-16 place-items-center rounded-full bg-ember/25 font-display text-[24px] text-ember">
                {(u.name || u.email).slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate font-display text-[24px] leading-tight">{u.name || "Unnamed"}</p>
              <p className="truncate text-[13px] text-bone/60">{u.email}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-[12px] text-bone/45">
                {u.username ? (
                  <Link href={`/profile/${u.username}`} className="hover:text-ember">
                    @{u.username}
                  </Link>
                ) : (
                  <span>No profile</span>
                )}
                {u.username && <span>{u.isPublic ? "Public" : "Private"}</span>}
                <span>{u.emailVerified ? "Email verified" : "Email not verified"}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="shrink-0 space-y-3 p-4">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[18px] bg-white/[0.06]">
            {[
              ["Joined", ago(u.joined, now)],
              ["Last seen", ago(u.lastSeen, now)],
            ].map(([k, v]) => (
              <div key={k} className="bg-[#1a1815] px-4 py-3">
                <p className="text-[11.5px] text-bone/45">{k}</p>
                <p className="mt-1 text-[14px]">{v}</p>
              </div>
            ))}
          </div>

          <ProControl userId={u.id} plan={u.plan} />

          <div className="grid grid-cols-5 gap-px overflow-hidden rounded-[18px] bg-white/[0.06]">
            {(
              [
                ["Visits", u.totals.visits],
                ["Exports", u.totals.exports],
                ["Shares", u.totals.shares],
                ["Published", u.totals.publishes],
                ["Designs", u.totals.designs],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="bg-[#1a1815] px-2 py-3 text-center">
                <p className="font-display text-[18px] leading-none tabular-nums">{n(v)}</p>
                <p className="mt-1.5 text-[11px] text-bone/45">{k}</p>
              </div>
            ))}
          </div>

          <div className="rounded-[18px] bg-white/[0.04] p-4">
            <div className="flex items-baseline justify-between">
              <p className="text-[13px]">Last 30 days</p>
              <p className="text-[12px] tabular-nums text-bone/40">{n(total30)} actions</p>
            </div>
            <div className="mt-3 flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-white/[0.05]">
              {total30 > 0 &&
                kinds
                  .filter((r) => r.v)
                  .map((r) => <span key={r.k} style={{ width: `${(r.v / total30) * 100}%`, background: r.tone }} />)}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
              {kinds.map(({ k, v, tone }) => (
                <li key={k} className="flex items-center gap-2">
                  <span className="size-2 rounded-[2px]" style={{ background: tone }} />
                  <span className="flex-1 text-bone/60">{EVENT_KINDS[k]}</span>
                  <span className="tabular-nums">{n(v)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[18px] bg-white/[0.04] p-4">
            <p className="text-[13px]">Recent activity</p>
            {u.recent.length === 0 ? (
              <p className="mt-2 text-[12.5px] text-bone/45">Nothing recorded yet.</p>
            ) : (
              <ol className="relative mt-3 space-y-2.5 before:absolute before:bottom-1 before:left-[3px] before:top-1 before:w-px before:bg-white/[0.08]">
                {u.recent.map((e, i) => (
                  <li key={i} className="relative flex items-center gap-3 pl-4 text-[12.5px]">
                    <span className={`absolute left-0 size-[7px] rounded-full ${i === 0 ? "bg-ember" : "bg-bone/30"}`} />
                    <span className="flex-1 text-bone/75">{EVENT_KINDS[e.kind as EventKind] ?? e.kind}</span>
                    <span className="tabular-nums text-bone/40">{ago(e.at, now)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="rounded-[18px] bg-white/[0.04] p-4">
            <div className="mb-3 flex items-baseline justify-between">
              <p className="text-[13px]">Designs</p>
              {u.totals.designs > u.designs.length && (
                <Link href={`/admin?view=designs&q=${encodeURIComponent(u.username ?? u.email)}`} className="text-[12px] text-bone/50 hover:text-ember">
                  All {n(u.totals.designs)}
                </Link>
              )}
            </div>
            <DesignBoard designs={u.designs} compact />
          </div>
        </div>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ designs view */

function DesignsView({ data, q }: { data: DesignsData; q: string }) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-center">
        <SearchBar view="designs" q={q} placeholder="Search titles, usernames, names or emails" />
        <p className="px-2 text-[12.5px] text-bone/45">
          <span className="font-display text-[18px] text-bone">{n(data.total)}</span> published ·{" "}
          <span className="text-ember">+{n(data.week)}</span> this week
        </p>
      </div>
      <section className="rounded-[22px] bg-white/[0.035] p-3 md:p-4">
        {q && (
          <p className="px-1 pb-3 text-[13px] text-bone/55">
            {data.designs.length ? "Matching" : "No designs match"} <span className="text-ember">“{q}”</span>
          </p>
        )}
        <DesignBoard designs={data.designs} />
        {data.older && (
          <div className="mt-4 flex justify-center">
            <Link
              href={`/admin?view=designs${q ? `&q=${encodeURIComponent(q)}` : ""}&before=${encodeURIComponent(data.older)}`}
              className="press rounded-full bg-white/[0.06] px-5 py-2.5 text-[13px] text-bone/75 hover:bg-white/[0.1] hover:text-bone"
            >
              Older designs
            </Link>
          </div>
        )}
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ views */

export type DesignsData = { designs: AdminDesign[]; total: number; week: number; older: string | null };


const HEADS: Record<AdminView, [string, string]> = {
  overview: ["Overview", "How Imaginry is doing today and this month."],
  activity: ["Activity", "Visits, sign-ups, exports and what people do in the studio."],
  people: ["People", "Find anyone, see what they do, and manage their plan."],
  designs: ["Designs", "Everything published to Explore, newest first."],
};

export default function Dashboard({
  metrics: m,
  at,
  view = "overview",
  q = "",
  search = [],
  member = null,
  designs,
}: {
  metrics: Metrics;
  at: string;
  view?: AdminView;
  /** The search typed on the People or Designs view. */
  q?: string;
  search?: MemberRow[];
  /** Opens the member panel over the current view. */
  member?: MemberDetail | null;
  designs?: DesignsData;
}) {
  const now = new Date(at).getTime();
  const time = new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const [title, sub] = HEADS[view];

  return (
    <div className="flex min-h-screen">
      <Sidebar m={m} view={view} time={time} />

      <div className="min-w-0 flex-1">
        <MobileNav view={view} />
        <div key={view} className="anim-rise mx-auto max-w-[1160px] space-y-3 px-3 pb-10 pt-2 md:px-6 lg:px-8 lg:pt-8">
          <PageHead title={title} sub={sub} time={time} />

          {!m.eventsReady && (
            <p className="rounded-[18px] bg-ember/10 px-5 py-3.5 text-[13px] text-bone/80">
              The database is behind. Run <code className="text-bone">pnpm db:migrate</code> to create the event table and
              missing columns; user numbers already work.
            </p>
          )}

          {view === "overview" && (
            <>
              <Hero m={m} />
              <Ledger m={m} />
              <Readout30 days={m.days} />
              <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <Kinds byKind={m.activity.byKind} />
                <PeopleTable
                  title="Most active"
                  people={m.topUsers.slice(0, 6)}
                  now={now}
                  ranked
                  compact
                  more="/admin?view=people"
                  empty="No signed-in activity yet."
                />
              </div>
            </>
          )}

          {view === "activity" && (
            <>
              <Readout30 days={m.days} />
              <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <Kinds byKind={m.activity.byKind} />
                <DailyLog days={m.days} />
              </div>
            </>
          )}

          {view === "people" && (
            <>
              <SearchBar view="people" q={q} placeholder="Search members by name, email or username" />
              {q && <SearchResults q={q} results={search} now={now} />}
              <PeopleTable title="Most active, last 30 days" people={m.topUsers} now={now} ranked empty="No signed-in activity yet." />
              <PeopleTable title="Newest members" people={m.recentUsers} now={now} showJoined empty="No users yet." />
            </>
          )}

          {view === "designs" && designs && <DesignsView data={designs} q={q} />}
        </div>
      </div>

      {member && (
        <MemberPanel
          key={member.id}
          member={member}
          now={now}
          closeHref={`/admin?view=${view}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
        />
      )}
    </div>
  );
}
