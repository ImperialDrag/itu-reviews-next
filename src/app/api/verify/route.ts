import { NextResponse } from "next/server";
import { db } from "../../../lib/db";
import { api } from "../../../lib/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const d = await db();
  const rows = token ? await d.query("update users set is_verified = true, verify_token = null where verify_token = $1 returning id", [token]) : [];
  return NextResponse.redirect(new URL(rows.length ? "/#/login?verified=1" : "/#/login?verified=0", req.url), 302);
});
