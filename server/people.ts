import type { Hono } from 'hono'
import { z } from 'zod'
import type { Clocked, Hours, Person, Role, Shift } from '../shared/types.ts'
import { splitEven } from '../shared/money.ts'
import { addDays, dayIn, zonedToUtc } from '../shared/time.ts'
import { Fail, id, type Row } from './core.ts'
import { body, date, key, str, time, type C, type Env } from './input.ts'
import type { Stmt } from './db.ts'
import type { Tools } from './owner.ts'

const HOUR = 3600e3
/** Everybody who works at one restaurant. An owner with several belongs to all of them. Takes the restaurant twice. */
export const TEAM = "role!='platform' AND (rid=? OR id IN(SELECT uid FROM owners WHERE rid=?))"
const toClocked = (x: Row): Clocked => ({ id: x.id, uid: x.uid, name: x.name, from: x.started, to: x.ended })
/** The weekly rota, clocking in and out, and what each person worked and earned in tips. */
export function peopleRoutes(st: Hono<Env>, { ctx, boss, active }: Tools) {
  const { db } = ctx, isBoss = (c: C) => ['owner', 'manager'].includes(c.get('user').role as Role)
  const real = (d: string) => { if (!Number.isFinite(Date.parse(d + 'T12:00Z'))) throw new Fail(400, 'Choose a valid date.'); return d }
  const team = async (rid: string) => (await db.all(`SELECT id,name,role FROM users WHERE ${TEAM} ORDER BY seq`, rid, rid)) as Person[]

  st.get('/people', async c => c.json(await team(c.get('rid'))))
  st.get('/shifts', async c => {
    const from = real(date.catch(dayIn(Date.now(), c.get('r').settings.tz)).parse(c.req.query('from'))), rid = c.get('rid')
    const [people, shifts, on] = await Promise.all([team(rid), db.all('SELECT * FROM shifts WHERE rid=? AND day>=? AND day<=? ORDER BY day,starts', rid, from, addDays(from, 6)), db.all('SELECT * FROM clock WHERE rid=? AND ended IS NULL ORDER BY started', rid)])
    const me = c.get('user').id
    return c.json({ people, shifts: shifts.map((s): Shift => ({ id: s.id, uid: s.uid, day: s.day, from: s.starts, to: s.ends, note: s.note })), on: on.filter(x => isBoss(c) || x.uid === me).map(toClocked), mine: on.filter(x => x.uid === me).map(toClocked)[0] ?? null })
  })
  st.post('/shift', active, boss, async c => {
    const b = await body(c, z.object({ id: key.optional(), uid: key, day: date, from: time, to: time, note: str(60).default('') })), rid = c.get('rid'); real(b.day)
    if (b.from === b.to) throw new Fail(400, 'A shift cannot start and end at the same time.')
    if (!(await team(rid)).some(p => p.id === b.uid)) throw new Fail(404, 'That person is no longer on your team.')
    if (b.id) { if (!await db.run('UPDATE shifts SET uid=?,day=?,starts=?,ends=?,note=? WHERE id=? AND rid=?', b.uid, b.day, b.from, b.to, b.note, b.id, rid)) throw new Fail(404, 'That shift is gone.') }
    else await db.run('INSERT INTO shifts(id,rid,uid,day,starts,ends,note) VALUES(?,?,?,?,?,?,?)', id(), rid, b.uid, b.day, b.from, b.to, b.note)
    return c.json({ ok: true })
  })
  st.post('/shift/:id/delete', active, boss, async c => { await db.run('DELETE FROM shifts WHERE id=? AND rid=?', c.req.param('id')!, c.get('rid')); return c.json({ ok: true }) })
  /** Copies last week's rota into a week that is still empty. */
  st.post('/shifts/copy', active, boss, async c => {
    const b = await body(c, z.object({ from: date })), rid = c.get('rid'), from = real(b.from)
    const n = await db.tx(async () => {
      if (await db.get('SELECT 1 FROM shifts WHERE rid=? AND day>=? AND day<=?', rid, from, addDays(from, 6))) throw new Fail(409, 'This week already has shifts.')
      const old = await db.all('SELECT * FROM shifts WHERE rid=? AND day>=? AND day<?', rid, addDays(from, -7), from); if (!old.length) throw new Fail(409, 'The week before has no shifts to copy.')
      await db.batch(old.map((s): Stmt => ['INSERT INTO shifts(id,rid,uid,day,starts,ends,note) VALUES(?,?,?,?,?,?,?)', id(), rid, s.uid, addDays(s.day, 7), s.starts, s.ends, s.note]))
      return old.length
    })
    return c.json({ n })
  })
  st.post('/clock', active, async c => {
    const b = await body(c, z.object({ in: z.boolean() })), u = c.get('user'), rid = c.get('rid')
    if (b.in) { if (!await db.run('INSERT INTO clock(id,rid,uid,name,started) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING', id(), rid, u.id, u.name, Date.now())) throw new Fail(409, 'You are already clocked in.') }
    else if (!await db.run('UPDATE clock SET ended=? WHERE rid=? AND uid=? AND ended IS NULL', Date.now(), rid, u.id)) throw new Fail(409, 'You are not clocked in.')
    return c.json({ ok: true })
  })

  st.get('/hours', async c => {
    const r = c.get('r'), tz = r.settings.tz, today = dayIn(Date.now(), tz), day = date.catch(today), to = real(day.parse(c.req.query('to'))), from = real(day.parse(c.req.query('from')))
    if (from > to || Date.parse(to) - Date.parse(from) > 62 * 24 * HOUR) throw new Fail(400, 'Choose up to two months.')
    const a = zonedToUtc(from, '00:00', tz), b = zonedToUtc(addDays(to, 1), '00:00', tz), now = Date.now()
    // Tips just after midnight belong to people who came in the evening before, so look a little further back.
    const [near, tips, people] = await Promise.all([
      db.all('SELECT * FROM clock WHERE rid=? AND started>=? AND started<? ORDER BY started DESC', r.id, a - 24 * HOUR, b),
      db.all("SELECT tip,uid,created FROM payments WHERE rid=? AND status='confirmed' AND tip>0 AND created>=? AND created<?", r.id, a, b), team(r.id)])
    const all = near.map(toClocked), entries = all.filter(x => x.from >= a), sum = new Map<string, { uid: string; name: string; minutes: number; tips: number }>()
    const who = (uid: string) => { let p = sum.get(uid); if (!p) sum.set(uid, (p = { uid, name: people.find(x => x.id === uid)?.name ?? all.find(x => x.uid === uid)?.name ?? 'Somebody who left', minutes: 0, tips: 0 })); return p }
    for (const e of entries) who(e.uid).minutes += Math.round(((e.to ?? now) - e.from) / 60e3)
    let unshared = 0
    for (const t of tips) {
      const at = r.settings.tips === 'taker' ? (t.uid ? [t.uid as string] : []) : [...new Set(all.filter(e => e.from <= t.created && (e.to ?? now) >= t.created).map(e => e.uid))].sort()
      if (at.length) splitEven(t.tip, at.length).forEach((n, i) => { who(at[i]).tips += n }); else unshared += t.tip
    }
    const me = c.get('user').id, out: Hours = { people: [...sum.values()].sort((x, y) => y.minutes - x.minutes || x.name.localeCompare(y.name)), entries, unshared }
    return c.json(isBoss(c) ? out : { people: out.people.filter(p => p.uid === me), entries: entries.filter(e => e.uid === me), unshared: 0 })
  })
  /** Corrects a time somebody forgot, or adds one. An end before the start means the next morning. */
  st.post('/hours', active, boss, async c => {
    const b = await body(c, z.object({ id: key.optional(), uid: key, day: date, from: time, to: time.nullable() })), rid = c.get('rid'), tz = c.get('r').settings.tz; real(b.day)
    const a = zonedToUtc(b.day, b.from, tz), e = b.to && zonedToUtc(b.to <= b.from ? addDays(b.day, 1) : b.day, b.to, tz)
    if (a > Date.now() || (e && e > Date.now())) throw new Fail(400, 'These hours have not happened yet.')
    await db.tx(async () => {
      if (!e && await db.get('SELECT 1 FROM clock WHERE rid=? AND uid=? AND ended IS NULL AND id!=?', rid, b.uid, b.id ?? '')) throw new Fail(409, 'This person is already clocked in.')
      if (await db.get('SELECT 1 FROM clock WHERE rid=? AND uid=? AND id!=? AND started<? AND COALESCE(ended,?)>?', rid, b.uid, b.id ?? '', e || Date.now(), Date.now(), a)) throw new Fail(409, 'This overlaps other hours of the same person.')
      if (b.id) { if (!await db.run('UPDATE clock SET started=?,ended=? WHERE id=? AND rid=? AND uid=?', a, e, b.id, rid, b.uid)) throw new Fail(404, 'Those hours are gone.') }
      else { const p = (await team(rid)).find(x => x.id === b.uid); if (!p) throw new Fail(404, 'That person is no longer on your team.'); await db.run('INSERT INTO clock(id,rid,uid,name,started,ended) VALUES(?,?,?,?,?,?)', id(), rid, p.id, p.name, a, e) }
    })
    return c.json({ ok: true })
  })
  st.post('/hours/:id/delete', active, boss, async c => { await db.run('DELETE FROM clock WHERE id=? AND rid=?', c.req.param('id')!, c.get('rid')); return c.json({ ok: true }) })
}
