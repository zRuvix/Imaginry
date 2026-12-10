import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import AdminUnlock from "@/components/admin/AdminUnlock";
import Dashboard, { ADMIN_VIEWS, type AdminView } from "@/components/admin/Dashboard";
import { adminEnabled, isAdmin } from "@/lib/server/admin";
import { adminDesigns, memberDetail, searchMembers } from "@/lib/server/admin-data";
import { loadMetrics } from "@/lib/server/metrics";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

async function Gate({ searchParams }: { searchParams: Search }) {
  // Request-time only: never prerendered, so the clock and cookie are live.
  await connection();
  const admin = await isAdmin();
  if (!adminEnabled()) notFound();
  if (!admin) return <AdminUnlock />;
  const params = await searchParams;
  const one = (k: string) => {
    const v = params[k];
    return (Array.isArray(v) ? v[0] : v)?.slice(0, 200) ?? "";
  };
  const view = ADMIN_VIEWS.find((v) => v === one("view")) ?? ("overview" as AdminView);
  const q = view === "people" || view === "designs" ? one("q").trim() : "";
  const memberId = one("member");

  const [metrics, search, member, designs] = await Promise.all([
    loadMetrics(),
    view === "people" && q ? searchMembers(q) : undefined,
    memberId ? memberDetail(memberId) : null,
    view === "designs" ? adminDesigns(q, one("before") || null) : undefined,
  ]);
  return (
    <Dashboard
      metrics={metrics}
      at={new Date().toISOString()}
      view={view}
      q={q}
      search={search}
      member={member}
      designs={designs}
    />
  );
}

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <main className="min-h-screen bg-ink text-bone">
      <Suspense fallback={null}>
        <Gate searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
