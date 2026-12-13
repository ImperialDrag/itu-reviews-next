import { requireAdmin } from "../../../../../../lib/auth";
import { db } from "../../../../../../lib/db";
import { api, body, fail, idParam, json } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, ctx) => {
  await requireAdmin(req);
  const id = await idParam(ctx);
  const data = await body(req);
  const status = data.status;
  if (!["visible", "hidden", "removed", "rejected"].includes(status)) fail(400, "Invalid status.");
  const note = status === "visible" ? null : String(data.note ?? "").trim().slice(0, 300) || null;
  const d = await db();
  const done = await d.query("update reviews set status = $1, moderator_note = $2 where id = $3 returning id", [status, note, id]);
  if (!done.length) fail(404, "Review not found.");
  return json({ ok: true });
});
