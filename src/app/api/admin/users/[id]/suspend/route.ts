import { requireAdmin } from "../../../../../../lib/auth";
import { db } from "../../../../../../lib/db";
import { api, body, fail, idParam, json } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, ctx) => {
  await requireAdmin(req);
  const id = await idParam(ctx);
  const d = await db();
  const [user] = await d.query("select * from users where id = $1", [id]);
  if (!user) fail(404, "User not found.");
  if (user.role === "admin") fail(403, "Admin accounts cannot be suspended.");
  const suspended = (await body(req)).suspended !== false;
  await d.query("update users set is_suspended = $1 where id = $2", [suspended, id]);
  return json({ ok: true, suspended });
});
