/** Automated tests. Run with:  npm test
 *  They call the API route handlers directly against an in-memory PostgreSQL (PGlite). */
process.env.PGLITE_DIR = "memory";
process.env.AUTO_SEED = "0";
process.env.RATELIMIT_DISABLED = "1";
delete process.env.DATABASE_URL;

import assert from "node:assert/strict";
import { before, beforeEach, describe, test } from "node:test";
import { NextRequest } from "next/server";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const load = async (path: string) => import(`../src/app/api/${path}/route`) as Promise<Record<string, Handler>>;

let routes: Record<string, Record<string, Handler>>;
let lib: { db: typeof import("../src/lib/db").db; resetDb: typeof import("../src/lib/db").resetDb; hashPassword: typeof import("../src/lib/auth").hashPassword };

/** A tiny browser: remembers cookies between calls. */
class Client {
  cookies = new Map<string, string>();
  async call(route: string, method: string, path: string, data?: unknown, params: Record<string, string> = {}) {
    const headers = new Headers({ "content-type": "application/json" });
    if (this.cookies.size) headers.set("cookie", [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    const req = new NextRequest(`http://localhost:3000${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
    const res = await routes[route][method](req, { params: Promise.resolve(params) });
    for (const sc of res.headers.getSetCookie()) {
      const [pair] = sc.split(";");
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq), value = pair.slice(eq + 1);
      if (value === "") this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    let json: any = null;
    try { json = await res.clone().json(); } catch { /* redirects have no body */ }
    return { status: res.status, json, res };
  }
  post = (route: string, path: string, data?: unknown, params?: Record<string, string>) => this.call(route, "POST", path, data ?? {}, params);
  get = (route: string, path: string, params?: Record<string, string>) => this.call(route, "GET", path, undefined, params);
}

const REVIEW = { course_id: 1, professor_id: 1, semester: "Fall 2025", workload: 4, grading: 3, clarity: 5, lab_support: 2, comment: "Clear lectures, heavy workload." };

async function signup(c: Client, email = "student@itu.edu.pk", verify = true) {
  const r = await c.post("register", "/api/register", { email, password: "password123" });
  if (verify && r.status === 201) await c.get("verify", new URL(r.json.verify_link).pathname + new URL(r.json.verify_link).search);
  return r;
}
const login = (c: Client, email = "student@itu.edu.pk", password = "password123") => c.post("login", "/api/login", { email, password });
const adminLogin = (c: Client) => c.post("admin/login", "/api/admin/login", { email: "admin@itu.edu.pk", password: "adminpass1" });

/** Admin approves a pending review. */
async function approve(reviewId: number) {
  const a = new Client();
  await adminLogin(a);
  return a.post("admin/reviews/[id]/status", `/api/admin/reviews/${reviewId}/status`, { status: "visible" }, { id: String(reviewId) });
}

before(async () => {
  routes = {};
  for (const name of ["register", "verify", "login", "logout", "courses", "courses/[id]", "reviews", "reviews/[id]", "reviews/[id]/report", "summary", "my-reviews",
    "admin/pending", "admin/reviews/[id]/status",
    "admin/login", "admin/logout", "admin/me", "admin/catalog", "admin/reports", "admin/reports/[id]/resolve", "admin/users", "admin/users/[id]/suspend",
    "admin/courses", "admin/courses/[id]", "admin/courses/bulk", "admin/professors", "admin/professors/bulk", "admin/clear-sample"]) {
    routes[name] = await load(name);
  }
  lib = { ...(await import("../src/lib/db")), hashPassword: (await import("../src/lib/auth")).hashPassword };
});

beforeEach(async () => {
  await lib.resetDb();
  const d = await lib.db();
  await d.query("insert into courses (code, title) values ('EE111', 'Circuits')");
  await d.query("insert into professors (name) values ('Prof Test')");
  await d.query("insert into teaching (course_id, professor_id) values (1, 1)");
  await d.query("insert into users (email, password_hash, role, is_verified) values ('admin@itu.edu.pk', $1, 'admin', true)", [await lib.hashPassword("adminpass1")]);
});

describe("students", () => {
  test("rejects non-ITU email", async () => {
    const r = await new Client().post("register", "/api/register", { email: "someone@gmail.com", password: "password123" });
    assert.equal(r.status, 400);
  });

  test("register, verify, login", async () => {
    const c = new Client();
    await signup(c, "student@itu.edu.pk", false);
    assert.equal((await login(c)).status, 403); // not verified yet
    await signup(c, "x@itu.edu.pk");
    assert.equal((await login(c, "x@itu.edu.pk")).status, 200);
  });

  test("review requires login", async () => {
    assert.equal((await new Client().post("reviews", "/api/reviews", REVIEW)).status, 401);
  });

  test("review flow and anonymity", async () => {
    const c = new Client();
    await signup(c); await login(c);
    const posted = await c.post("reviews", "/api/reviews", REVIEW);
    assert.equal(posted.status, 201);
    assert.equal(posted.json.status, "pending");
    assert.equal((await c.post("reviews", "/api/reviews", REVIEW)).status, 409); // duplicate
    await approve(posted.json.id);
    await c.post("logout", "/api/logout");
    const detail = (await c.get("courses/[id]", "/api/courses/1", { id: "1" })).json;
    assert.equal(detail.stats.count, 1);
    const text = JSON.stringify(detail);
    assert.ok(!text.includes("student@itu.edu.pk") && !text.includes("user_id"));
  });

  test("invalid review rejected", async () => {
    const c = new Client();
    await signup(c); await login(c);
    assert.equal((await c.post("reviews", "/api/reviews", { ...REVIEW, grading: 9 })).status, 400);
    assert.equal((await c.post("reviews", "/api/reviews", { ...REVIEW, professor_id: 99 })).status, 400);
  });

  test("edit and delete own review", async () => {
    const c = new Client();
    await signup(c); await login(c);
    const { id } = (await c.post("reviews", "/api/reviews", REVIEW)).json;
    await approve(id);
    assert.equal((await c.get("courses/[id]", "/api/courses/1", { id: "1" })).json.stats.count, 1);
    const edited = (await c.call("reviews/[id]", "PUT", `/api/reviews/${id}`, { ...REVIEW, clarity: 1 }, { id: String(id) })).json;
    assert.equal(edited.clarity, 1);
    assert.equal(edited.status, "pending"); // an edit needs approval again
    assert.equal((await c.get("courses/[id]", "/api/courses/1", { id: "1" })).json.stats.count, 0);
    assert.equal((await c.call("reviews/[id]", "DELETE", `/api/reviews/${id}`, undefined, { id: String(id) })).status, 200);
    assert.equal((await c.get("courses/[id]", "/api/courses/1", { id: "1" })).json.stats.count, 0);
  });

  test("course categories and summary", async () => {
    const c = new Client();
    const course = (await c.get("courses", "/api/courses")).json[0];
    assert.equal(course.level, 1);
    assert.equal(course.kind, "Theory");
    assert.deepEqual((await c.get("summary", "/api/summary")).json, { courses: 1, professors: 1, reviews: 0 });
  });
});

describe("approval", () => {
  test("a new review is private until an admin approves it", async () => {
    const s = new Client();
    await signup(s); await login(s);
    const { id } = (await s.post("reviews", "/api/reviews", REVIEW)).json;
    const publicCourse = () => new Client().get("courses/[id]", "/api/courses/1", { id: "1" });
    assert.equal((await publicCourse()).json.reviews.length, 0);               // not public yet
    assert.equal((await s.get("my-reviews", "/api/my-reviews")).json[0].status, "pending"); // author sees it
    assert.equal((await new Client().get("summary", "/api/summary")).json.reviews, 0);
    const a = new Client();
    assert.equal((await a.get("admin/pending", "/api/admin/pending")).status, 401);          // students and visitors cannot see the queue
    await adminLogin(a);
    const queue = (await a.get("admin/pending", "/api/admin/pending")).json;
    assert.equal(queue.length, 1);
    assert.equal(queue[0].author.email, "student@itu.edu.pk");
    assert.equal((await a.post("admin/reviews/[id]/status", `/api/admin/reviews/${id}/status`, { status: "visible" }, { id: String(id) })).status, 200);
    assert.equal((await publicCourse()).json.reviews.length, 1);
    assert.equal((await a.get("admin/pending", "/api/admin/pending")).json.length, 0);
  });

  test("a rejected review shows the note to its author and can be resubmitted", async () => {
    const s = new Client();
    await signup(s); await login(s);
    const { id } = (await s.post("reviews", "/api/reviews", REVIEW)).json;
    const a = new Client();
    await adminLogin(a);
    await a.post("admin/reviews/[id]/status", `/api/admin/reviews/${id}/status`, { status: "rejected", note: "Please keep it about teaching." }, { id: String(id) });
    const mine = (await s.get("my-reviews", "/api/my-reviews")).json[0];
    assert.equal(mine.status, "rejected");
    assert.equal(mine.note, "Please keep it about teaching.");
    const publicText = JSON.stringify((await new Client().get("courses/[id]", "/api/courses/1", { id: "1" })).json);
    assert.ok(!publicText.includes("Please keep it about teaching"));          // note is private to the author
    const resubmitted = (await s.call("reviews/[id]", "PUT", `/api/reviews/${id}`, { ...REVIEW, comment: "Rewritten to focus on the course content." }, { id: String(id) })).json;
    assert.equal(resubmitted.status, "pending");
    assert.equal(resubmitted.note, null);
    assert.equal((await a.get("admin/pending", "/api/admin/pending")).json.length, 1);
  });
});

describe("admin", () => {
  test("students have no admin access", async () => {
    const c = new Client();
    await signup(c); await login(c);
    assert.equal((await c.get("admin/reports", "/api/admin/reports")).status, 401);
  });

  test("admin login is separate from student login", async () => {
    const c = new Client();
    assert.equal((await login(c, "admin@itu.edu.pk", "adminpass1")).status, 403);
    await signup(c);
    assert.equal((await c.post("admin/login", "/api/admin/login", { email: "student@itu.edu.pk", password: "password123" })).status, 401);
    assert.equal((await c.post("admin/login", "/api/admin/login", { email: "admin@itu.edu.pk", password: "wrong" })).status, 401);
    assert.equal((await adminLogin(c)).status, 200);
    assert.equal((await c.get("admin/me", "/api/admin/me")).json.admin.email, "admin@itu.edu.pk");
    await c.post("admin/logout", "/api/admin/logout");
    assert.equal((await c.get("admin/me", "/api/admin/me")).json.admin, null);
    assert.equal((await c.get("admin/catalog", "/api/admin/catalog")).status, 401);
  });

  test("report, hide, suspend", async () => {
    const author = new Client();
    await signup(author, "author@itu.edu.pk"); await login(author, "author@itu.edu.pk");
    const { id } = (await author.post("reviews", "/api/reviews", REVIEW)).json;
    await approve(id);
    const reporter = new Client();
    await signup(reporter, "reporter@itu.edu.pk"); await login(reporter, "reporter@itu.edu.pk");
    assert.equal((await reporter.post("reviews/[id]/report", `/api/reviews/${id}/report`, { reason: "harassment" }, { id: String(id) })).status, 201);
    assert.equal((await reporter.post("reviews/[id]/report", `/api/reviews/${id}/report`, { reason: "toString" }, { id: String(id) })).status, 400); // not a real reason
    assert.equal((await reporter.post("reviews/[id]/report", `/api/reviews/${id}/report`, { reason: "harassment" }, { id: String(id) })).status, 409); // already reported
    const admin = new Client();
    await adminLogin(admin);
    const reports = (await admin.get("admin/reports", "/api/admin/reports")).json;
    assert.equal(reports.length, 1);
    assert.equal(reports[0].author.email, "author@itu.edu.pk");
    assert.equal((await admin.post("admin/reports/[id]/resolve", "/api/admin/reports/1/resolve", { action: "hide" }, { id: String(reports[0].id) })).status, 200);
    assert.equal((await admin.get("courses/[id]", "/api/courses/1", { id: "1" })).json.stats.count, 0); // hidden from the public
    assert.equal((await admin.post("admin/users/[id]/suspend", "/api/admin/users/x/suspend", { suspended: true }, { id: String(reports[0].author.id) })).status, 200);
    assert.equal((await login(new Client(), "author@itu.edu.pk")).status, 403);
  });

  test("manage courses and professors", async () => {
    const a = new Client();
    await adminLogin(a);
    const pid = (await a.post("admin/professors", "/api/admin/professors", { name: "Dr New" })).json.id;
    assert.equal((await a.post("admin/professors", "/api/admin/professors", { name: "dr new" })).status, 400); // duplicate name
    const cid = (await a.post("admin/courses", "/api/admin/courses", { code: "ee201", title: "Electronics", professor_ids: [pid] })).json.id;
    assert.equal((await a.post("admin/courses", "/api/admin/courses", { code: "EE201", title: "Again" })).status, 400);
    const catalog = (await a.get("admin/catalog", "/api/admin/catalog")).json;
    const created = catalog.courses.find((c: any) => c.id === cid);
    assert.equal(created.code, "EE201");
    assert.deepEqual(created.professor_ids, [pid]);
    assert.equal((await a.call("admin/courses/[id]", "PUT", `/api/admin/courses/${cid}`, { code: "EE201", title: "Electronics I", professor_ids: [pid] }, { id: String(cid) })).status, 200);
    assert.equal((await a.get("courses/[id]", `/api/courses/${cid}`, { id: String(cid) })).json.course.title, "Electronics I");
    const bulkP = (await a.post("admin/professors/bulk", "/api/admin/professors/bulk", { text: "Dr A\nDr B\nDr New" })).json;
    assert.equal(bulkP.added, 2);
    assert.equal(bulkP.problems.length, 1);
    const bulkC = (await a.post("admin/courses/bulk", "/api/admin/courses/bulk", { text: "EE301 | Signals | Dr A\nEE302 | Nope | Ghost\nbad line" })).json;
    assert.equal(bulkC.added, 1);
    assert.equal(bulkC.problems.length, 2);
    assert.equal((await a.call("admin/courses/[id]", "DELETE", `/api/admin/courses/${cid}`, undefined, { id: String(cid) })).status, 200);
    assert.equal((await a.get("courses/[id]", `/api/courses/${cid}`, { id: String(cid) })).status, 404);
  });

  test("cannot drop a professor who has reviews; clear-sample leaves real data", async () => {
    const s = new Client();
    await signup(s); await login(s);
    await s.post("reviews", "/api/reviews", REVIEW);
    const a = new Client();
    await adminLogin(a);
    const r = await a.call("admin/courses/[id]", "PUT", "/api/admin/courses/1", { code: "EE111", title: "Circuits", professor_ids: [] }, { id: "1" });
    assert.equal(r.status, 409);
    assert.deepEqual((await a.post("admin/clear-sample", "/api/admin/clear-sample")).json, { reviews: 0, courses: 0, professors: 0 });
    assert.equal((await a.get("admin/users", "/api/admin/users")).json[0].email, "student@itu.edu.pk");
  });
});
