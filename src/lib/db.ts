/**
 * Database access. All SQL in this project uses parameters ($1, $2, ...), never string
 * concatenation of user input, which is what prevents SQL injection.
 *
 * - On Vercel (or anywhere DATABASE_URL is set) it connects to PostgreSQL with `pg`.
 * - Locally, with no DATABASE_URL, it uses PGlite: a real PostgreSQL that runs inside Node
 *   and stores its files in .data/ . Nothing to install.
 */
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { HttpError } from "./http";

export type Row = Record<string, any>;
export interface Q {
  query(text: string, params?: unknown[]): Promise<Row[]>;
}
export interface Db extends Q {
  exec(sql: string): Promise<void>;
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
}

const SCHEMA = [
  `create table if not exists users (
    id serial primary key, email text unique not null, password_hash text not null,
    role text not null default 'student', is_verified boolean not null default false,
    is_suspended boolean not null default false, verify_token text unique,
    created_at timestamptz not null default now())`,
  `create table if not exists professors (
    id serial primary key, name text not null, department text not null default 'Electrical Engineering',
    is_sample boolean not null default false)`,
  `create table if not exists courses (
    id serial primary key, code text unique not null, title text not null,
    department text not null default 'Electrical Engineering', is_sample boolean not null default false)`,
  `create table if not exists teaching (
    course_id int not null references courses(id) on delete cascade,
    professor_id int not null references professors(id) on delete cascade,
    primary key (course_id, professor_id))`,
  `create table if not exists reviews (
    id serial primary key, user_id int not null references users(id),
    course_id int not null references courses(id) on delete cascade,
    professor_id int not null references professors(id) on delete cascade,
    semester text not null,
    workload int not null check (workload between 1 and 5), grading int not null check (grading between 1 and 5),
    clarity int not null check (clarity between 1 and 5), lab_support int not null check (lab_support between 1 and 5),
    comment text not null, status text not null default 'visible', is_sample boolean not null default false,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
    unique (user_id, course_id, professor_id, semester))`,
  `alter table reviews add column if not exists moderator_note text`,
  `create index if not exists reviews_course_idx on reviews(course_id)`,
  `create index if not exists reviews_professor_idx on reviews(professor_id)`,
  `create table if not exists reports (
    id serial primary key, review_id int not null references reviews(id) on delete cascade,
    reporter_id int not null references users(id), reason text not null, details text,
    status text not null default 'open', decision text, created_at timestamptz not null default now(),
    unique (review_id, reporter_id))`,
  // Rate limiting lives in the database because serverless instances do not share memory.
  `create table if not exists rate_hits (key text not null, at timestamptz not null default now())`,
  `create index if not exists rate_hits_idx on rate_hits(key, at)`,
  `create table if not exists meta (key text primary key, value text not null)`,
];

const g = globalThis as unknown as { __ituDb?: Promise<Db> };

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const mod: any = await import("pg");
    const Pool = mod.Pool ?? mod.default.Pool;
    const pool = new Pool({ connectionString: url, max: Number(process.env.PG_POOL_MAX ?? 3) });
    return {
      async query(text, params) {
        return (await pool.query(text, params)).rows;
      },
      async exec(sql) {
        await pool.query(sql);
      },
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query("begin");
          const result = await fn({ query: async (t, p) => (await client.query(t, p)).rows });
          await client.query("commit");
          return result;
        } catch (e) {
          await client.query("rollback").catch(() => {});
          throw e;
        } finally {
          client.release();
        }
      },
    };
  }
  if (process.env.VERCEL) {
    throw new HttpError(500, "DATABASE_URL is not set. Add your PostgreSQL connection string in Vercel > Settings > Environment Variables, then redeploy.");
  }
  const { PGlite } = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ "@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? ".data/pglite";
  if (dir !== "memory") mkdirSync(dirname(dir), { recursive: true });
  const pg = dir === "memory" ? new PGlite() : new PGlite(dir);
  await pg.waitReady;
  return {
    async query(text, params) {
      return (await pg.query(text, params as any[])).rows as Row[];
    },
    async exec(sql) {
      await pg.exec(sql);
    },
    async tx(fn) {
      return pg.transaction(async (t) => fn({ query: async (text, p) => (await t.query(text, p as any[])).rows as Row[] }));
    },
  };
}

async function prepare(d: Db) {
  const autoSeed = process.env.AUTO_SEED !== "0";
  await d.tx(async (q) => {
    await q.query("select pg_advisory_xact_lock(727301)"); // only one instance sets up at a time
    for (const stmt of SCHEMA) await q.query(stmt);
    if (autoSeed) {
      const done = await q.query("select 1 from meta where key = 'seeded'");
      if (!done.length) {
        const { seedInto } = await import("./seed");
        await seedInto(q);
        await q.query("insert into meta(key, value) values ('seeded', '1')");
      }
    }
  });
}

/** The shared database connection. Creates the tables (and loads placeholder data) on first use. */
export function db(): Promise<Db> {
  g.__ituDb ??= connect()
    .then(async (d) => {
      await prepare(d);
      return d;
    })
    .catch((e) => {
      g.__ituDb = undefined; // allow a retry on the next request
      throw e;
    });
  return g.__ituDb;
}

/** For automated tests only: wipe everything and rebuild empty tables. */
export async function resetDb() {
  if (process.env.NODE_ENV === "production") throw new Error("resetDb is for tests only");
  const d = await db();
  await d.exec("drop schema public cascade; create schema public");
  await prepare(d);
}
