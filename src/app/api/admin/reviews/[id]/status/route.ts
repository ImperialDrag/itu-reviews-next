import { requireAdmin } from "../../../../../../lib/auth";
import { db } from "../../../../../../lib/db";
import { api, body, fail, idParam, json } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, ctx) => {
  await requireAdmin(req);
  const id = await idParam(ctx);
  const status = (await body(req)).status;
  if (!["visible", "hidden", "removed"].includes(status)) fail(400, "Invalid status.");
  const d = await db();
  const done = await d.query("update reviews set status = $1 where id = $2 returning id", [status, id]);
  if (!done.length) fail(404, "Review not found.");
  return json({ ok: true });
});
