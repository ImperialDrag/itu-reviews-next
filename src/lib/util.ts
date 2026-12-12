import { NextRequest } from "next/server";
import { db } from "./db";

export const SEMESTERS = ["Fall 2024", "Spring 2025", "Fall 2025", "Spring 2026", "Fall 2026"];
export const REPORT_REASONS: Record<string, string> = {
  personal_attack: "Personal attack",
  harassment: "Harassment",
  inaccurate: "Inaccurate information",
  other: "Other",
};
export const CRITERIA = ["workload", "grading", "clarity", "lab_support"] as const;
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const allowedDomain = () => (process.env.ALLOWED_EMAIL_DOMAIN ?? "itu.edu.pk").toLowerCase();

export function emailAllowed(email: string): boolean {
  const host = email.slice(email.lastIndexOf("@") + 1);
  const domain = allowedDomain();
  return host === domain || host.endsWith("." + domain);
}

export function semesterKey(s: string): number {
  const [term, year] = s.split(" ");
  return Number(year) * 10 + (term === "Spring" ? 1 : 2);
}

export type Stats = { count: number; workload: number | null; grading: number | null; clarity: number | null; lab_support: number | null; overall: number | null };

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Turn counts and averages into the stats object the frontend shows. */
export function pack(n: number, w: number, g: number, c: number, l: number): Stats {
  if (!n) return { count: 0, workload: null, grading: null, clarity: null, lab_support: null, overall: null };
  const out = { count: n, workload: r2(w), grading: r2(g), clarity: r2(c), lab_support: r2(l) };
  // "overall" leaves out workload, because a heavy workload is not simply good or bad
  return { ...out, overall: r2((out.grading + out.clarity + out.lab_support) / 3) };
}

export const emptyStats = (): Stats => pack(0, 0, 0, 0, 0);

export function statsOf(rows: Record<string, any>[]): Stats {
  const n = rows.length;
  if (!n) return emptyStats();
  const avg = (k: "workload" | "grading" | "clarity" | "lab_support") => rows.reduce((s, r) => s + r[k], 0) / n;
  return pack(n, avg("workload"), avg("grading"), avg("clarity"), avg("lab_support"));
}

/** Averages of visible reviews, grouped by course or professor. */
export async function statsBy(col: "course_id" | "professor_id"): Promise<Map<number, Stats>> {
  const d = await db();
  const rows = await d.query(
    `select ${col} as id, count(*)::int as n, avg(workload)::float8 as w, avg(grading)::float8 as g,
            avg(clarity)::float8 as c, avg(lab_support)::float8 as l
     from reviews where status = 'visible' group by ${col}`,
  );
  return new Map(rows.map((r) => [r.id as number, pack(r.n, r.w, r.g, r.c, r.l)]));
}

/** Browsing categories, derived from the course code and title. */
export function categorise(code: string, title: string) {
  const digit = /\d/.exec(code);
  const n = digit ? Number(digit[0]) : 0;
  const t = title.toLowerCase();
  return { level: n >= 1 && n <= 4 ? n : null, kind: t.includes("lab") ? "Lab" : t.includes("project") ? "Project" : "Theory" };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (d: Date | string) => {
  const x = new Date(d);
  return `${String(x.getUTCDate()).padStart(2, "0")} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
};

export function clientIp(req: NextRequest): string {
  return (req.headers.get("x-forwarded-for") ?? "?").split(",")[0].trim();
}

/** Returns false if `key` already made `limit` requests in the last `windowSec` seconds. */
export async function allow(key: string, limit: number, windowSec: number): Promise<boolean> {
  if (process.env.RATELIMIT_DISABLED === "1") return true;
  const d = await db();
  const [{ n }] = await d.query("select count(*)::int as n from rate_hits where key = $1 and at > now() - make_interval(secs => $2)", [key, windowSec]);
  if (n >= limit) return false;
  await d.query("insert into rate_hits(key) values ($1)", [key]);
  if (Math.random() < 0.02) await d.query("delete from rate_hits where at < now() - interval '1 day'");
  return true;
}

/** Sends a plain-text email through SMTP if configured. Returns false if not sent. */
export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const host = process.env.SMTP_HOST;
  if (!host) return false;
  try {
    const nodemailer = (await import("nodemailer")).default;
    const transport = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT ?? 587),
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? "" } : undefined,
    });
    await transport.sendMail({ from: process.env.SMTP_FROM ?? process.env.SMTP_USER ?? "noreply@example.com", to, subject, text });
    return true;
  } catch (e) {
    console.warn("Email sending failed:", (e as Error).message);
    return false;
  }
}
