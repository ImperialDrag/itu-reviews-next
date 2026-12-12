/**
 * Sessions. After login the server sets a signed, HTTP-only cookie.
 * Students and admins use two different cookies ("sid" and "aid"), so the two logins never mix.
 */
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { NextRequest, NextResponse } from "next/server";
import { db, Row } from "./db";
import { fail, HttpError } from "./http";

export type Kind = "student" | "admin";
const COOKIE = { student: "sid", admin: "aid" } as const;
const WEEK = 60 * 60 * 24 * 7;

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s && process.env.NODE_ENV === "production") {
    throw new HttpError(500, "SESSION_SECRET is not set. Add it in Vercel > Settings > Environment Variables, then redeploy.");
  }
  return new TextEncoder().encode(s ?? "dev-only-secret-change-me");
}

const secureCookie = () => process.env.COOKIE_SECURE === "1" || (process.env.COOKIE_SECURE !== "0" && !!process.env.VERCEL);

export async function startSession(res: NextResponse, kind: Kind, userId: number) {
  const token = await new SignJWT({ uid: userId, kind }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(secret());
  res.cookies.set(COOKIE[kind], token, { httpOnly: true, sameSite: "lax", secure: secureCookie(), path: "/", maxAge: WEEK });
}

export function endSession(res: NextResponse, kind: Kind) {
  res.cookies.set(COOKIE[kind], "", { httpOnly: true, sameSite: "lax", secure: secureCookie(), path: "/", maxAge: 0 });
}

/** The user id stored in the session cookie, or null if missing or tampered with. */
export async function sessionUserId(req: NextRequest, kind: Kind): Promise<number | null> {
  const token = req.cookies.get(COOKIE[kind])?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.kind === kind && typeof payload.uid === "number" ? payload.uid : null;
  } catch {
    return null;
  }
}

async function load(req: NextRequest, kind: Kind): Promise<Row | null> {
  const id = await sessionUserId(req, kind);
  if (!id) return null;
  const d = await db();
  const [u] = await d.query("select * from users where id = $1", [id]);
  if (!u || u.is_suspended || u.role !== kind) return null;
  return u;
}

export const currentUser = (req: NextRequest) => load(req, "student");
export const currentAdmin = (req: NextRequest) => load(req, "admin");

export async function requireUser(req: NextRequest): Promise<Row> {
  return (await currentUser(req)) ?? fail(401, "Log in to continue.");
}
export async function requireAdmin(req: NextRequest): Promise<Row> {
  return (await currentAdmin(req)) ?? fail(401, "Admin login required.");
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export async function checkPassword(p: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(p, hash);
  } catch {
    return false;
  }
}
