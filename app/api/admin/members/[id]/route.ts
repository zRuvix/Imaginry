import { isAdmin } from "@/lib/server/admin";
import { setManualPro } from "@/lib/server/admin-data";

/** PATCH { pro: boolean, cycle?: "monthly" | "yearly" } -> 204: comp Pro on or off. Admin cookie only. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/admin/members/[id]">) {
  if (!(await isAdmin())) return Response.json({ error: "Locked" }, { status: 401 });
  const { id } = await ctx.params;
  let body: { pro?: unknown; cycle?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected JSON" }, { status: 400 });
  }
  if (typeof body.pro !== "boolean") return Response.json({ error: "Expected pro: true or false" }, { status: 400 });
  const cycle = body.cycle === "monthly" ? "monthly" : "yearly";
  if (!(await setManualPro(id, body.pro, cycle))) return Response.json({ error: "Member not found" }, { status: 404 });
  return new Response(null, { status: 204 });
}
