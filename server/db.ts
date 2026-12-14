import { AsyncLocalStorage } from 'node:async_hooks'

export type Val = null | string | number | Uint8Array
export type Row = Record<string, any>
export type Stmt = [sql: string, ...args: Val[]]
export interface Db {
  all(sql: string, ...a: Val[]): Promise<Row[]>
  get(sql: string, ...a: Val[]): Promise<Row | undefined>
  run(sql: string, ...a: Val[]): Promise<number>
  /** Many writes in one trip. All of them happen, or none. */
  batch(list: Stmt[]): Promise<void>
  /** Everything inside happens together, or not at all. Transactions take turns, so what one has checked stays true until it ends. */
  tx<T>(f: () => Promise<T>): Promise<T>
  close(): Promise<void>
}
/** What one open connection can do. Supabase and the built-in database only have to provide this. */
export interface Conn { query(sql: string, a: Val[]): Promise<{ rows: Row[]; changes: number }>; script(sql: string): Promise<void> }
export interface Driver extends Conn { begin<T>(f: (c: Conn) => Promise<T>): Promise<T>; close(): Promise<void> }

// Every number column holds whole numbers, and Postgres text cannot hold a zero byte.
const plain = (v: Val) => (typeof v === 'number' ? String(Math.round(v)) : typeof v === 'string' ? v.replaceAll('\0', '') : v)
/** Turns each ? into what f gives, leaving quoted text alone. */
const marks = (sql: string, f: (i: number) => string) => { let i = 0; return sql.replace(/'[^']*'|\?/g, m => (m === '?' ? f(i++) : m)) }
export const literal = (v: Val) => {
  const p = plain(v)
  if (p === null) return 'NULL'
  if (typeof p !== 'string') return `'\\x${Buffer.from(p).toString('hex')}'::bytea`
  return p.includes('\\') ? ` E'${p.replaceAll('\\', '\\\\').replaceAll("'", "''")}'` : `'${p.replaceAll("'", "''")}'`
}
const texts = new Map<string, string>()
const numbered = (s: string) => { let t = texts.get(s); if (!t) texts.set(s, (t = marks(s, i => `$${i + 1}`))); return t }

const TURN = 'SELECT pg_advisory_xact_lock(7305011)'
/** Calls made inside tx() find their transaction by themselves, however deep they are. */
export function makeDb(d: Driver): Db {
  const inside = new AsyncLocalStorage<Conn>(), conn = () => inside.getStore() ?? d, ask = (s: string, a: Val[]) => conn().query(numbered(s), a.map(plain))
  return {
    all: async (s, ...a) => (await ask(s, a)).rows,
    get: async (s, ...a) => (await ask(s, a)).rows[0],
    run: async (s, ...a) => (await ask(s, a)).changes,
    // Statements sent together are one transaction to Postgres.
    batch: async l => { if (l.length) await conn().script(l.map(([s, ...a]) => marks(s, i => literal(a[i]))).join(';\n')) },
    tx: f => (inside.getStore() ? f() : d.begin(async c => { await c.query(TURN, []); return inside.run(c, f) })),
    close: () => d.close(),
  }
}

/** The tables of the first version. Step 2 uses this list, so it never changes. */
const FIRST = 'restaurants users sessions tables categories dishes visits diners cart orders items calls payments reviews bookings queue members takeaway quiz enquiries files changes limits'.split(' ')
export const TABLES = [...FIRST, 'resets', 'mails', 'owners', 'stock', 'recipes', 'moves', 'shifts', 'clock', 'cards', 'invoices', 'options', 'pushes']
/** Each step runs once per database. Never change a step that is already online: add a new one. */
export const STEPS = [`
CREATE TABLE restaurants(id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, tagline TEXT NOT NULL DEFAULT '', color TEXT NOT NULL, currency TEXT NOT NULL, logo TEXT, status TEXT NOT NULL, trial_ends BIGINT NOT NULL, settings TEXT NOT NULL, floor TEXT NOT NULL, hall_photo TEXT, demo BIGINT NOT NULL DEFAULT 0, created BIGINT NOT NULL, site TEXT);
CREATE TABLE users(seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, rid TEXT REFERENCES restaurants(id) ON DELETE CASCADE, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass TEXT NOT NULL, role TEXT NOT NULL);
CREATE TABLE sessions(hash TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires BIGINT NOT NULL);
CREATE TABLE tables(rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, id TEXT NOT NULL, label TEXT NOT NULL, seats BIGINT NOT NULL, qr TEXT UNIQUE NOT NULL, live BIGINT NOT NULL DEFAULT 1, PRIMARY KEY(rid,id));
CREATE TABLE categories(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, name TEXT NOT NULL, sort BIGINT NOT NULL, tr TEXT);
CREATE TABLE dishes(seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, cid TEXT NOT NULL REFERENCES categories(id), data TEXT NOT NULL, sold_out BIGINT NOT NULL DEFAULT 0, sort BIGINT NOT NULL DEFAULT 0);
CREATE TABLE visits(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, tids TEXT NOT NULL, guests BIGINT NOT NULL DEFAULT 0, opened BIGINT NOT NULL, closed BIGINT, discount BIGINT NOT NULL DEFAULT 0);
CREATE INDEX v1 ON visits(rid,closed);
CREATE TABLE diners(seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, hash TEXT UNIQUE NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, phone TEXT, created BIGINT NOT NULL);
CREATE INDEX d1 ON diners(vid);
CREATE TABLE cart(seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, did TEXT NOT NULL, dish TEXT NOT NULL, size TEXT, deal BIGINT NOT NULL DEFAULT 0, qty BIGINT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE INDEX c1 ON cart(vid);
CREATE TABLE orders(id TEXT PRIMARY KEY, rid TEXT NOT NULL, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, number BIGINT NOT NULL, status TEXT NOT NULL, created BIGINT NOT NULL, accepted BIGINT, due BIGINT);
CREATE INDEX o1 ON orders(vid);
CREATE INDEX o2 ON orders(rid,created);
CREATE TABLE items(seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, oid TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, dish TEXT NOT NULL, name TEXT NOT NULL, size TEXT, price BIGINT NOT NULL, qty BIGINT NOT NULL, note TEXT NOT NULL DEFAULT '', station TEXT NOT NULL, status TEXT NOT NULL, did TEXT, ready BIGINT, served BIGINT, reward BIGINT NOT NULL DEFAULT 0);
CREATE INDEX i1 ON items(oid);
CREATE TABLE calls(id TEXT PRIMARY KEY, rid TEXT NOT NULL, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, tid TEXT NOT NULL, kind TEXT NOT NULL, created BIGINT NOT NULL, assigned TEXT, assigned_at BIGINT, done BIGINT);
CREATE INDEX ca1 ON calls(rid,done);
CREATE TABLE payments(id TEXT PRIMARY KEY, rid TEXT NOT NULL, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, did TEXT, amount BIGINT NOT NULL, tip BIGINT NOT NULL, method TEXT NOT NULL, status TEXT NOT NULL, created BIGINT NOT NULL);
CREATE INDEX p1 ON payments(vid);
CREATE INDEX p2 ON payments(rid,created);
CREATE TABLE reviews(id TEXT PRIMARY KEY, rid TEXT NOT NULL, vid TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE, did TEXT UNIQUE NOT NULL, stars BIGINT NOT NULL, text TEXT NOT NULL, created BIGINT NOT NULL);
CREATE TABLE bookings(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, code TEXT UNIQUE NOT NULL, tid TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, party BIGINT NOT NULL, starts BIGINT NOT NULL, ends BIGINT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE INDEX b1 ON bookings(rid,starts);
CREATE TABLE queue(seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, party BIGINT NOT NULL, status TEXT NOT NULL, created BIGINT NOT NULL, called BIGINT);
CREATE INDEX q1 ON queue(rid,status);
CREATE TABLE members(seq BIGINT GENERATED ALWAYS AS IDENTITY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, phone TEXT NOT NULL, points BIGINT NOT NULL DEFAULT 0, stamps BIGINT NOT NULL DEFAULT 0, visits BIGINT NOT NULL DEFAULT 0, spent BIGINT NOT NULL DEFAULT 0, last BIGINT, name TEXT NOT NULL DEFAULT '', PRIMARY KEY(rid,phone));
CREATE TABLE takeaway(vid TEXT PRIMARY KEY REFERENCES visits(id) ON DELETE CASCADE, rid TEXT NOT NULL, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, pickup BIGINT NOT NULL, asap BIGINT NOT NULL, cancelled BIGINT NOT NULL DEFAULT 0);
CREATE TABLE quiz(did TEXT NOT NULL REFERENCES diners(id) ON DELETE CASCADE, q BIGINT NOT NULL, ok BIGINT NOT NULL, PRIMARY KEY(did,q));
CREATE TABLE enquiries(id TEXT PRIMARY KEY, restaurant TEXT NOT NULL, name TEXT NOT NULL, contact TEXT NOT NULL, tables BIGINT, message TEXT NOT NULL, created BIGINT NOT NULL, done BIGINT);
CREATE TABLE files(name TEXT PRIMARY KEY, data BYTEA NOT NULL, created BIGINT NOT NULL);
CREATE TABLE changes(topic TEXT NOT NULL, kind TEXT NOT NULL, n BIGINT NOT NULL, at BIGINT NOT NULL, PRIMARY KEY(topic,kind));
CREATE TABLE limits(key TEXT PRIMARY KEY, n BIGINT NOT NULL, until BIGINT NOT NULL);
CREATE INDEX u1 ON users(rid);
CREATE INDEX s1 ON sessions(uid);
CREATE INDEX cat1 ON categories(rid);
CREATE INDEX di1 ON dishes(rid);
CREATE INDEX di2 ON dishes(cid);
CREATE INDEX ca2 ON calls(vid);
CREATE INDEX r1 ON reviews(rid);
CREATE INDEX r2 ON reviews(vid);
CREATE INDEX t1 ON takeaway(rid)
`,
// Supabase also offers the tables over a public web address. Row level security without any rule keeps that door shut; only this server gets in.
FIRST.map(t => `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`).join('\n'),
// Emails: where to reach a guest, links for choosing a password, and everything waiting to be sent.
`
ALTER TABLE bookings ADD COLUMN email TEXT;
ALTER TABLE takeaway ADD COLUMN email TEXT;
ALTER TABLE queue ADD COLUMN email TEXT;
CREATE TABLE resets(hash TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires BIGINT NOT NULL);
CREATE INDEX re1 ON resets(uid);
CREATE TABLE mails(id TEXT PRIMARY KEY, key TEXT UNIQUE, rid TEXT REFERENCES restaurants(id) ON DELETE CASCADE, sender TEXT NOT NULL, reply TEXT, recipient TEXT NOT NULL, subject TEXT NOT NULL, html TEXT NOT NULL, text TEXT NOT NULL, created BIGINT NOT NULL, next BIGINT NOT NULL, until BIGINT NOT NULL, tries BIGINT NOT NULL DEFAULT 0, sent BIGINT, error TEXT);
CREATE INDEX m1 ON mails(created);
CREATE INDEX m2 ON mails(rid);
ALTER TABLE resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE mails ENABLE ROW LEVEL SECURITY
`,
// Stock and profit, staff hours, branches, web addresses, delivery, gift cards, birthdays and monthly invoices.
// Amounts of stock are kept in thousandths of a unit, so grams and millilitres are whole numbers.
`
ALTER TABLE restaurants ADD COLUMN domain TEXT UNIQUE;
ALTER TABLE restaurants ADD COLUMN domain_seen BIGINT;
ALTER TABLE restaurants ADD COLUMN setup TEXT;
ALTER TABLE restaurants ADD COLUMN price BIGINT NOT NULL DEFAULT 0;
ALTER TABLE restaurants ADD COLUMN price_cur TEXT;
ALTER TABLE restaurants ADD COLUMN bill_next BIGINT;
ALTER TABLE sessions ADD COLUMN rid TEXT REFERENCES restaurants(id) ON DELETE SET NULL;
CREATE TABLE owners(uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, PRIMARY KEY(uid,rid));
CREATE INDEX ow1 ON owners(rid);
CREATE INDEX s2 ON sessions(rid);
ALTER TABLE dishes ADD COLUMN auto_out BIGINT NOT NULL DEFAULT 0;
ALTER TABLE dishes ADD COLUMN costs TEXT;
CREATE TABLE stock(seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, name TEXT NOT NULL, unit TEXT NOT NULL, have BIGINT NOT NULL DEFAULT 0, low BIGINT NOT NULL DEFAULT 0, cost BIGINT NOT NULL DEFAULT 0, warned BIGINT);
CREATE INDEX st1 ON stock(rid);
CREATE TABLE recipes(rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, dish TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE, size TEXT NOT NULL DEFAULT '', sid TEXT NOT NULL REFERENCES stock(id) ON DELETE CASCADE, qty BIGINT NOT NULL, PRIMARY KEY(dish,size,sid));
CREATE INDEX rc1 ON recipes(rid);
CREATE INDEX rc2 ON recipes(sid);
CREATE TABLE moves(seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, sid TEXT NOT NULL REFERENCES stock(id) ON DELETE CASCADE, kind TEXT NOT NULL, qty BIGINT NOT NULL, item TEXT, who TEXT, at BIGINT NOT NULL);
CREATE INDEX mo1 ON moves(sid,at);
CREATE INDEX mo2 ON moves(item);
CREATE INDEX mo3 ON moves(rid);
CREATE TABLE shifts(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE INDEX sh1 ON shifts(rid,day);
CREATE INDEX sh2 ON shifts(uid);
CREATE TABLE clock(id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, uid TEXT NOT NULL, name TEXT NOT NULL, started BIGINT NOT NULL, ended BIGINT);
CREATE INDEX cl1 ON clock(rid,started);
CREATE UNIQUE INDEX cl2 ON clock(rid,uid) WHERE ended IS NULL;
ALTER TABLE payments ADD COLUMN uid TEXT;
ALTER TABLE payments ADD COLUMN card TEXT;
CREATE TABLE cards(seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, code TEXT UNIQUE NOT NULL, amount BIGINT NOT NULL, rest BIGINT NOT NULL, name TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '', method TEXT NOT NULL, created BIGINT NOT NULL, expires BIGINT, stopped BIGINT);
CREATE INDEX gc1 ON cards(rid);
ALTER TABLE members ADD COLUMN email TEXT;
ALTER TABLE members ADD COLUMN birthday TEXT;
ALTER TABLE members ADD COLUMN treated BIGINT;
ALTER TABLE members ADD COLUMN stop TEXT UNIQUE;
ALTER TABLE takeaway ADD COLUMN delivery BIGINT NOT NULL DEFAULT 0;
ALTER TABLE takeaway ADD COLUMN address TEXT;
ALTER TABLE takeaway ADD COLUMN area TEXT;
ALTER TABLE takeaway ADD COLUMN fee BIGINT NOT NULL DEFAULT 0;
ALTER TABLE takeaway ADD COLUMN driver TEXT;
ALTER TABLE takeaway ADD COLUMN gone BIGINT;
CREATE TABLE invoices(seq BIGINT GENERATED ALWAYS AS IDENTITY, id TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, number BIGINT UNIQUE NOT NULL, amount BIGINT NOT NULL, currency TEXT NOT NULL, starts BIGINT NOT NULL, ends BIGINT NOT NULL, due BIGINT NOT NULL, created BIGINT NOT NULL, said BIGINT, ref TEXT NOT NULL DEFAULT '', paid BIGINT);
CREATE INDEX in1 ON invoices(rid);
CREATE TABLE options(key TEXT PRIMARY KEY, value TEXT NOT NULL);
${['owners', 'stock', 'recipes', 'moves', 'shifts', 'clock', 'cards', 'invoices', 'options'].map(t => `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`).join(';\n')}
`,
// Loyalty cards on the guest's phone, offers for guests who stayed away, alerts on staff phones, and orders taken without internet.
// "card" is the secret in a card's address. "news" says that the guest agreed to get offers by email, "missed" when the last one went out.
`
ALTER TABLE members ADD COLUMN card TEXT UNIQUE;
ALTER TABLE members ADD COLUMN stamped BIGINT;
ALTER TABLE members ADD COLUMN news BIGINT NOT NULL DEFAULT 0;
ALTER TABLE members ADD COLUMN missed BIGINT;
ALTER TABLE members ADD COLUMN welcome BIGINT;
ALTER TABLE orders ADD COLUMN ref TEXT;
CREATE UNIQUE INDEX or9 ON orders(rid,ref);
CREATE TABLE pushes(endpoint TEXT PRIMARY KEY, rid TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created BIGINT NOT NULL);
CREATE INDEX pu1 ON pushes(rid);
CREATE INDEX pu2 ON pushes(uid);
ALTER TABLE pushes ENABLE ROW LEVEL SECURITY
`,
]
/** Creates whatever is missing. Safe to run on every start, and by several servers at once. */
export async function migrate(db: Db) {
  const at = async () => ((await db.get("SELECT to_regclass('public.schema_steps') IS NOT NULL ok"))!.ok ? Number((await db.get('SELECT COALESCE(MAX(n),0) n FROM schema_steps'))!.n) : -1)
  if (await at() >= STEPS.length) return
  await db.tx(async () => {
    const done = await at()
    if (done < 0) await db.batch([['CREATE TABLE schema_steps(n BIGINT PRIMARY KEY)'], ['ALTER TABLE schema_steps ENABLE ROW LEVEL SECURITY']])
    for (let i = Math.max(0, done); i < STEPS.length; i++) await db.batch([[STEPS[i]], ['INSERT INTO schema_steps(n) VALUES(?)', i + 1]])
  })
}
