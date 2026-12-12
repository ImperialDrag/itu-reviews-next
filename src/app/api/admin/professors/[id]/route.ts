import { requireAdmin } from "../../../../../lib/auth";
import { parseProfessor } from "../../../../../lib/catalog";
import { db } from "../../../../../lib/db";
import { api, body, fail, idParam, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

export const PUT = api(async (req, ctx) => {
  await requireAdmin(req);
  const id = await idParam(ctx);
  const d = await db();
  if (!(await d.query("select 1 from professors where id = $1", [id])).length) fail(404, "Professor not found.");
  const f = await parseProfessor(d, await body(req), id);
  await d.query("update professors set name = $1, department = $2, is_sample = false where id = $3", [f.name, f.department, id]);
  return json({ ok: true });
});

export const DELETE = api(async (req, ctx) => {
  await requireAdmin(req);
  const id = await idParam(ctx);
  const d = await db();
  const gone = await d.query("delete from professors where id = $1 returning id", [id]);
  if (!gone.length) fail(404, "Professor not found.");
  return json({ ok: true });
});
