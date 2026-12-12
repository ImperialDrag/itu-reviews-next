import { db } from "../../../lib/db";
import { api, json } from "../../../lib/http";
import { emptyStats, statsBy } from "../../../lib/util";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  const d = await db();
  const rows = q ? await d.query("select * from professors where name ilike $1 order by name", [`%${q}%`]) : await d.query("select * from professors order by name");
  const stats = await statsBy("professor_id");
  return json(rows.map((p) => ({ id: p.id, name: p.name, department: p.department, sample: p.is_sample, stats: stats.get(p.id) ?? emptyStats() })));
});
