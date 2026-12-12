import { NextResponse } from "next/server";
import { checkPassword, startSession } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, body, fail } from "../../../../lib/http";
import { allow, clientIp } from "../../../../lib/util";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  if (!(await allow(`alogin:${clientIp(req)}`, 8, 300))) fail(429, "Too many attempts. Try again in a few minutes.");
  const data = await body(req);
  const d = await db();
  const [user] = await d.query("select * from users where email = $1 and role = 'admin'", [String(data.email ?? "").trim().toLowerCase()]);
  if (!user || !(await checkPassword(String(data.password ?? ""), user.password_hash))) fail(401, "Admin email or password is incorrect.");
  const res = NextResponse.json({ admin: { email: user.email } });
  await startSession(res, "admin", user.id);
  return res;
});
