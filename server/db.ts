import { AsyncLocalStorage } from 'node:async_hooks'

export type Val = null | string | number | bigint | Uint8Array
export type Row = Record<string, any>
export type Stmt = [sql: string, ...args: Val[]]
export interface Db {
  all(sql: string, ...a: Val[]): Promise<Row[]>
  get(sql: string, ...a: Val[]): Promise<Row | undefined>
  run(sql: string, ...a: Val[]): Promise<number>
  /** Many writes in one trip. All of them happen, or none. */
  batch(list: Stmt[]): Promise<void>
  /** Everything inside happens together, or not at all. Other requests never see it half done. */
  tx<T>(f: () => Promise<T>): Promise<T>
  close(): void
}
/** What one open connection can do. The two kinds of database only have to provide this. */
export interface Conn { query(sql: string, a: Val[]): Promise<{ rows: Row[]; changes: number }>; batch(list: Stmt[]): Promise<void> }
export interface Driver extends Conn { begin<T>(f: (c: Conn) => Promise<T>): Promise<T>; close(): void }

/** Calls made inside tx() find their transaction by themselves, however deep they are. */
export function makeDb(d: Driver): Db {
  const inside = new AsyncLocalStorage<Conn>(), conn = () => inside.getStore() ?? d
  return {
    all: async (s, ...a) => (await conn().query(s, a)).rows,
    get: async (s, ...a) => (await conn().query(s, a)).rows[0],
    run: async (s, ...a) => (await conn().query(s, a)).changes,
    batch: async l => { if (l.length) await conn().batch(l) },
    tx: f => (inside.getStore() ? f() : d.begin(c => inside.run(c, f))),
    close: () => d.close(),
  }
}

const TABLES = `
CREATE TABLE IF NOT EXISTS restaurants(id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, tagline TEXT NOT NULL DEFAULT '', color TEXT NOT NULL, currency TEXT NOT NULL, logo TEXT, plan TEXT NOT NULL, status TEXT NOT NULL, trial_ends INTEGER NOT NULL, settings TEXT NOT NULL, floor TEXT NOT NULL, hall_photo TEXT, demo INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, rid TEXT REFERENCES restaurants(id) ON DELETE CASCADE, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass TEXT NOT NULL, role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tables(rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, id TEXT NOT NULL, label TEXT NOT NULL, seats INTEGER NOT NULL, qr TEXT UNIQUE NOT NULL, live INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(rid,id));
CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, name TEXT NOT NULL, sort INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dishes(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, cid TEXT NOT NULL REFERENCES categories(id), data TEXT NOT NULL, sold_out INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, tids TEXT NOT NULL, guests INTEGER NOT NULL DEFAULT 0, opened INTEGER NOT NULL, closed INTEGER, discount INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS v1 ON visits(rid,closed);
CREATE TABLE IF NOT EXISTS diners(id TEXT PRIMARY KEY, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, hash TEXT UNIQUE NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, phone TEXT, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS d1 ON diners(vid);
CREATE TABLE IF NOT EXISTS cart(id TEXT PRIMARY KEY, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, did TEXT NOT NULL, dish TEXT NOT NULL, size TEXT, deal INTEGER NOT NULL DEFAULT 0, qty INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS c1 ON cart(vid);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, rid TEXT NOT NULL, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, number INTEGER NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL, accepted INTEGER, due INTEGER);
CREATE INDEX IF NOT EXISTS o1 ON orders(vid);
CREATE INDEX IF NOT EXISTS o2 ON orders(rid,created);
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, oid TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, dish TEXT NOT NULL, name TEXT NOT NULL, size TEXT, price INTEGER NOT NULL, qty INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', station TEXT NOT NULL, status TEXT NOT NULL, did TEXT, ready INTEGER, reward INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS i1 ON items(oid);
CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, rid TEXT NOT NULL, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, tid TEXT NOT NULL, kind TEXT NOT NULL, created INTEGER NOT NULL, assigned TEXT, assigned_at INTEGER, done INTEGER);
CREATE INDEX IF NOT EXISTS ca1 ON calls(rid,done);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, rid TEXT NOT NULL, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, did TEXT, amount INTEGER NOT NULL, tip INTEGER NOT NULL, method TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS p1 ON payments(vid);
CREATE INDEX IF NOT EXISTS p2 ON payments(rid,created);
CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY, rid TEXT NOT NULL, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, did TEXT UNIQUE NOT NULL, stars INTEGER NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, code TEXT UNIQUE NOT NULL, tid TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, party INTEGER NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS b1 ON bookings(rid,starts);
CREATE TABLE IF NOT EXISTS queue(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, party INTEGER NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL, called INTEGER);
CREATE INDEX IF NOT EXISTS q1 ON queue(rid,status);
CREATE TABLE IF NOT EXISTS members(rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, phone TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(rid,phone));
CREATE TABLE IF NOT EXISTS takeaway(vid TEXT PRIMARY KEY REFERENCES visits(id) ON DELETE CASCADE, rid TEXT NOT NULL, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, pickup INTEGER NOT NULL, asap INTEGER NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS quiz(did TEXT NOT NULL REFERENCES diners(id) ON DELETE CASCADE, q INTEGER NOT NULL, ok INTEGER NOT NULL, PRIMARY KEY(did,q));
CREATE TABLE IF NOT EXISTS enquiries(id TEXT PRIMARY KEY, restaurant TEXT NOT NULL, name TEXT NOT NULL, contact TEXT NOT NULL, tables INTEGER, message TEXT NOT NULL, created INTEGER NOT NULL, done INTEGER);
CREATE TABLE IF NOT EXISTS files(name TEXT PRIMARY KEY, data BLOB NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS changes(topic TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(topic,kind));
CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
`
/** Columns added since the first version, for databases that already exist. */
const LATER: [table: string, col: string, type: string][] = [
  ['restaurants', 'site', 'TEXT'], ['categories', 'tr', 'TEXT'], ['items', 'served', 'INTEGER'],
  ['members', 'stamps', 'INTEGER NOT NULL DEFAULT 0'], ['members', 'visits', 'INTEGER NOT NULL DEFAULT 0'], ['members', 'spent', 'INTEGER NOT NULL DEFAULT 0'], ['members', 'last', 'INTEGER'], ['members', 'name', "TEXT NOT NULL DEFAULT ''"],
]
/** Creates whatever is missing. Safe to run on every start, and by several servers at once. */
export async function migrate(db: Db) {
  const columns = async () => new Set((await db.all("SELECT m.name||'.'||p.name k FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type='table'")).map(x => x.k as string))
  const missing = (have: Set<string>) => LATER.filter(([t, c]) => !have.has(`${t}.${c}`))
  let have = await columns()
  if (!missing(have).length && have.has('limits.key') && have.has('changes.n') && have.has('files.name')) return
  await db.batch(TABLES.split(';\n').map(s => s.trim()).filter(Boolean).map((s): Stmt => [s]))
  have = await columns()
  for (const [t, c, type] of missing(have)) await db.run(`ALTER TABLE ${t} ADD COLUMN ${c} ${type}`).catch(async e => { if (missing(await columns()).some(m => m[0] === t && m[1] === c)) throw e })
}
