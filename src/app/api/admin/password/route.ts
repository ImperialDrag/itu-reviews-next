import { checkPassword, hashPassword, requireAdmin } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, body, fail, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  const admin = await requireAdmin(req);
  const data = await body(req);
  if (!(await checkPassword(String(data.current ?? ""), admin.password_hash))) fail(403, "Current password is incorrect.");
  const next = String(data.new ?? "");
  if (next.length < 8) fail(400, "Use a new password of at least 8 characters.");
  const d = await db();
  await d.query("update users set password_hash = $1 where id = $2", [await hashPassword(next), admin.id]);
  return json({ ok: true });
});
