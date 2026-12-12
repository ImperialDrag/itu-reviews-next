import { requireAdmin } from "../../../../lib/auth";
import { parseProfessor } from "../../../../lib/catalog";
import { db } from "../../../../lib/db";
import { api, body, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  await requireAdmin(req);
  const d = await db();
  const f = await parseProfessor(d, await body(req));
  const [row] = await d.query("insert into professors (name, department) values ($1, $2) returning id", [f.name, f.department]);
  return json({ id: row.id }, 201);
});
