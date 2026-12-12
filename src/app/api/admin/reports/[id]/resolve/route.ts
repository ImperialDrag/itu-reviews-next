import { requireAdmin } from "../../../../../../lib/auth";
import { db } from "../../../../../../lib/db";
import { api, body, fail, idParam, json } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req, ctx) => {
  await requireAdmin(req);
  const id = await idParam(ctx);
  const action = (await body(req)).action;
  const d = await db();
  const [report] = await d.query("select * from reports where id = $1", [id]);
  if (!report) fail(404, "Report not found.");
  if (!["dismiss", "hide", "remove"].includes(action)) fail(400, "Choose dismiss, hide or remove.");
  await d.tx(async (q) => {
    if (action === "hide") await q.query("update reviews set status = 'hidden' where id = $1", [report.review_id]);
    if (action === "remove") await q.query("update reviews set status = 'removed' where id = $1", [report.review_id]);
    // one decision settles every open report on this review
    await q.query("update reports set status = 'resolved', decision = $1 where review_id = $2 and status = 'open'", [action, report.review_id]);
  });
  return json({ ok: true });
});
