import { NextResponse } from "next/server";
import { checkPassword, startSession } from "../../../lib/auth";
import { db } from "../../../lib/db";
import { api, body, fail } from "../../../lib/http";
import { allow, clientIp } from "../../../lib/util";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  if (!(await allow(`login:${clientIp(req)}`, 10, 300))) fail(429, "Too many attempts. Try again in a few minutes.");
  const data = await body(req);
  const d = await db();
  const [user] = await d.query("select * from users where email = $1", [String(data.email ?? "").trim().toLowerCase()]);
  if (!user || !(await checkPassword(String(data.password ?? ""), user.password_hash))) fail(401, "Email or password is incorrect.");
  if (user.role === "admin") fail(403, "Admins sign in on the admin page (link in the page footer).");
  if (user.is_suspended) fail(403, "This account is suspended.");
  if (!user.is_verified) fail(403, "Verify your email first. Use the link we sent you.");
  const res = NextResponse.json({ user: { email: user.email, role: user.role } });
  await startSession(res, "student", user.id);
  return res;
});
