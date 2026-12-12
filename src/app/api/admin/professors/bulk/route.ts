import { requireAdmin } from "../../../../../lib/auth";
import { parseProfessor } from "../../../../../lib/catalog";
import { db } from "../../../../../lib/db";
import { api, body, fail, HttpError, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

/** One professor name per line. */
export const POST = api(async (req) => {
  await requireAdmin(req);
  const lines = String((await body(req)).text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length || lines.length > 200) fail(400, "Paste between 1 and 200 names, one per line.");
  const d = await db();
  const result = await d.tx(async (q) => {
    let added = 0;
    const problems: string[] = [];
    for (const [i, name] of lines.entries()) {
      try {
        const f = await parseProfessor(q, { name });
        await q.query("insert into professors (name, department) values ($1, $2)", [f.name, f.department]);
        added++;
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        problems.push(`Line ${i + 1}: ${e.message}`);
      }
    }
    return { added, problems };
  });
  return json(result);
});
