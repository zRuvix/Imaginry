import { isAdmin } from "@/lib/server/admin";
import { removeDesignAsAdmin } from "@/lib/server/profiles";

/** DELETE -> 204: take a published design down. Admin cookie only. */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/admin/designs/[id]">) {
  if (!(await isAdmin())) return Response.json({ error: "Locked" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await removeDesignAsAdmin(id))) return Response.json({ error: "Design not found" }, { status: 404 });
  return new Response(null, { status: 204 });
}
