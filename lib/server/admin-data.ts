import "server-only";
import { avatarUrl } from "@/lib/avatar";
import { EXPORT_KINDS, type EventKind } from "@/lib/events";
import { pool } from "./auth-options";

/** Reads and writes behind the admin dashboard's Designs and People views. */

const PRO_STATUSES = ["active", "past_due"];
const picture = (seed: string | null, image: string | null) => (seed ? avatarUrl(seed) : image);
const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
/** ILIKE pattern for a typed search, with its wildcards escaped. */
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/* ------------------------------------------------------------------ designs */

export type AdminDesign = {
  id: string;
  title: string;
  data: string;
  createdAt: string;
  userId: string;
  name: string;
  email: string;
  username: string | null;
  picture: string | null;
  isPublic: boolean;
};

export const DESIGNS_PAGE = 36;

type DesignRow = {
  id: string;
  title: string;
  data: string;
  created_at: Date;
  user_id: string;
  name: string;
  email: string;
  username: string | null;
  avatar_seed: string | null;
  image: string | null;
  is_public: boolean | null;
};

const toDesign = (r: DesignRow): AdminDesign => ({
  id: r.id,
  title: r.title,
  data: r.data,
  createdAt: new Date(r.created_at).toISOString(),
  userId: r.user_id,
  name: r.name,
  email: r.email,
  username: r.username,
  picture: picture(r.avatar_seed, r.image),
  isPublic: r.is_public ?? false,
});

const DESIGN_SELECT = `
  select d.id, d.title, d.data, d.created_at, d.user_id, u.name, u.email, p.username, p.avatar_seed, u.image, p.is_public
  from design d join "user" u on u.id = d.user_id left join profile p on p.user_id = d.user_id`;

/** Every published design, newest first, private profiles included. */
export async function adminDesigns(q: string, before: string | null) {
  const cursor = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  const term = q.trim();
  const [list, total] = await Promise.all([
    pool().query<DesignRow>(
      `${DESIGN_SELECT}
       where ($1::timestamptz is null or d.created_at < $1)
         and ($2 = '' or d.title ilike $3 or p.username ilike $3 or u.name ilike $3 or u.email ilike $3)
       order by d.created_at desc limit ${DESIGNS_PAGE + 1}`,
      [cursor, term, like(term)],
    ),
    pool().query<{ n: number; d7: number }>(
      `select count(*)::int as n, count(*) filter (where created_at >= now() - interval '7 days')::int as d7 from design`,
    ),
  ]);
  const rows = list.rows.map(toDesign);
  const more = rows.length > DESIGNS_PAGE;
  const designs = rows.slice(0, DESIGNS_PAGE);
  return {
    designs,
    total: total.rows[0].n,
    week: total.rows[0].d7,
    older: more ? designs[designs.length - 1].createdAt : null,
  };
}

export async function designsOf(userId: string, limit = 12) {
  const r = await pool().query<DesignRow>(`${DESIGN_SELECT} where d.user_id = $1 order by d.created_at desc limit $2`, [
    userId,
    limit,
  ]);
  return r.rows.map(toDesign);
}

/* ------------------------------------------------------------------ members */

export type Plan = {
  pro: boolean;
  cycle: "monthly" | "yearly" | null;
  status: string | null;
  renewsAt: string | null;
  /** Granted from the dashboard (or scripts/grant-pro.ts), not paid through Dodo. */
  manual: boolean;
};

export type MemberRow = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  picture: string | null;
  joined: string;
  lastSeen: string | null;
  events: number;
  designs: number;
  pro: boolean;
};

/** Members whose name, email or username contains the search. */
export async function searchMembers(q: string): Promise<MemberRow[]> {
  const term = q.trim();
  if (!term) return [];
  const r = await pool().query<{
    id: string;
    name: string;
    email: string;
    username: string | null;
    avatar_seed: string | null;
    image: string | null;
    joined: Date;
    last_seen: Date | null;
    events: number;
    designs: number;
    pro: boolean;
  }>(
    `select u.id, u.name, u.email, p.username, p.avatar_seed, u.image, u."createdAt" as joined,
            (select max(at) from event e where e.user_id = u.id) as last_seen,
            (select count(*)::int from event e where e.user_id = u.id) as events,
            (select count(*)::int from design d where d.user_id = u.id) as designs,
            exists (select 1 from subscription s where s.user_id = u.id and s.status = any($2)) as pro
     from "user" u left join profile p on p.user_id = u.id
     where u.name ilike $1 or u.email ilike $1 or p.username ilike $1 or u.id = $3
     order by u."createdAt" desc
     limit 40`,
    [like(term), PRO_STATUSES, term],
  );
  return r.rows.map((m) => ({
    id: m.id,
    name: m.name,
    email: m.email,
    username: m.username,
    picture: picture(m.avatar_seed, m.image),
    joined: new Date(m.joined).toISOString(),
    lastSeen: iso(m.last_seen),
    events: m.events,
    designs: m.designs,
    pro: m.pro,
  }));
}

export type MemberDetail = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  username: string | null;
  isPublic: boolean | null;
  picture: string | null;
  joined: string;
  lastSeen: string | null;
  plan: Plan;
  totals: { visits: number; exports: number; shares: number; publishes: number; designs: number };
  byKind30: Partial<Record<EventKind, number>>;
  recent: { kind: string; at: string }[];
  designs: AdminDesign[];
};

/** Everything the member panel shows; null when the id matches nobody. */
export async function memberDetail(id: string): Promise<MemberDetail | null> {
  const db = pool();
  const u = await db.query<{
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    image: string | null;
    createdAt: Date;
    username: string | null;
    is_public: boolean | null;
    avatar_seed: string | null;
  }>(
    `select u.id, u.name, u.email, u."emailVerified", u.image, u."createdAt", p.username, p.is_public, p.avatar_seed
     from "user" u left join profile p on p.user_id = u.id where u.id = $1`,
    [id],
  );
  const user = u.rows[0];
  if (!user) return null;

  const [sub, totals, kinds, recent, designs] = await Promise.all([
    db.query<{ subscription_id: string; cycle: Plan["cycle"]; status: string; next_billing_date: Date | null }>(
      `select subscription_id, cycle, status, next_billing_date from subscription
       where user_id = $1 order by (status = any($2)) desc, updated_at desc limit 1`,
      [id, PRO_STATUSES],
    ),
    db
      .query<{ visits: number; exports: number; shares: number; publishes: number; last_seen: Date | null }>(
        `select count(*) filter (where kind = 'visit')::int as visits,
                count(*) filter (where kind = any($2))::int as exports,
                count(*) filter (where kind = 'share')::int as shares,
                count(*) filter (where kind = 'publish')::int as publishes,
                max(at) as last_seen
         from event where user_id = $1`,
        [id, EXPORT_KINDS],
      )
      .catch(() => null),
    db
      .query<{ kind: EventKind; n: number }>(
        `select kind, count(*)::int as n from event where user_id = $1 and at >= now() - interval '30 days' group by kind`,
        [id],
      )
      .catch(() => null),
    db
      .query<{ kind: string; at: Date }>(`select kind, at from event where user_id = $1 order by at desc limit 12`, [id])
      .catch(() => null),
    designsOf(id, 12),
  ]);

  const s = sub.rows[0];
  const t = totals?.rows[0];
  const designCount = await db.query<{ n: number }>(`select count(*)::int as n from design where user_id = $1`, [id]);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    username: user.username,
    isPublic: user.is_public,
    picture: picture(user.avatar_seed, user.image),
    joined: new Date(user.createdAt).toISOString(),
    lastSeen: iso(t?.last_seen ?? null),
    plan: {
      pro: !!s && PRO_STATUSES.includes(s.status),
      cycle: s?.cycle ?? null,
      status: s?.status ?? null,
      renewsAt: iso(s?.next_billing_date ?? null),
      manual: !!s && s.subscription_id.startsWith("manual_"),
    },
    totals: {
      visits: t?.visits ?? 0,
      exports: t?.exports ?? 0,
      shares: t?.shares ?? 0,
      publishes: t?.publishes ?? 0,
      designs: designCount.rows[0].n,
    },
    byKind30: Object.fromEntries((kinds?.rows ?? []).map((r) => [r.kind, r.n])),
    recent: (recent?.rows ?? []).map((r) => ({ kind: r.kind, at: new Date(r.at).toISOString() })),
    designs,
  };
}

/**
 * Turns a complimentary Pro plan on or off, the same row scripts/grant-pro.ts
 * writes. Paid Dodo subscriptions are never touched: their webhooks own them.
 */
export async function setManualPro(userId: string, on: boolean, cycle: "monthly" | "yearly" = "yearly") {
  const db = pool();
  const exists = await db.query(`select 1 from "user" where id = $1`, [userId]);
  if (!exists.rowCount) return false;
  if (!on) {
    await db.query(
      `update subscription set status = 'cancelled', cancel_at_period_end = false, updated_at = now()
       where subscription_id = $1`,
      [`manual_${userId}`],
    );
    return true;
  }
  const productId =
    (cycle === "yearly" ? process.env.DODO_PRO_YEARLY_PRODUCT_ID : process.env.DODO_PRO_MONTHLY_PRODUCT_ID) ?? "manual";
  await db.query(
    `insert into subscription
       (subscription_id, user_id, customer_id, product_id, cycle, status, next_billing_date, cancel_at_period_end, updated_at)
     values ($1, $2, 'manual', $3, $4, 'active', now() + $5::interval, false, now())
     on conflict (subscription_id) do update set
       product_id = excluded.product_id, cycle = excluded.cycle, status = 'active',
       next_billing_date = excluded.next_billing_date, cancel_at_period_end = false, updated_at = now()`,
    [`manual_${userId}`, userId, productId, cycle, cycle === "yearly" ? "1 year" : "1 month"],
  );
  return true;
}
