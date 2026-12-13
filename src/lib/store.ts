// Bookings live in one SQLite file. Every write that claims a time re-checks it inside the same transaction.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { practice, serviceBySlug } from './practice.ts';
import { openings, now, addDays, type Block, type Now } from './schedule.ts';

export type Contact = { name: string; phone: string; email: string; patient: 'new' | 'existing' };
export type Booking = Contact & { token: string; ref: string; service: string; provider: string; date: string; start: number; minutes: number; status: 'booked' | 'cancelled'; created: string };
export type Choice = { service: string; date: string; time: number; provider?: string };
export type Result = { ok: true; booking: Booking } | { ok: false; reason: 'taken' | 'limit' | 'missing' };

export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  if (path !== ':memory:') chmodSync(path, 0o600);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 4000;
    CREATE TABLE IF NOT EXISTS bookings (token TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL, service TEXT NOT NULL, provider TEXT NOT NULL, date TEXT NOT NULL,
      start INTEGER NOT NULL, minutes INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL, patient TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'booked', created TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS by_date ON bookings (date, status);`);

  const get = (token: string) => db.prepare('SELECT * FROM bookings WHERE token = ?').get(token) as Booking | undefined;
  const onDay = (date: string) => db.prepare("SELECT * FROM bookings WHERE date = ? AND status = 'booked' ORDER BY start").all(date) as Booking[];
  const blocks = (date: string, except?: string): Block[] => onDay(date).filter((b) => b.token !== except);
  const atomically = <T>(fn: () => T): T => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  function pickProvider(c: Choice, at: Now, except?: string) {
    const service = serviceBySlug(c.service); if (!service) return;
    return openings(c.date, service, blocks(c.date, except), at, c.provider).find((o) => o.time === c.time)?.providers[0];
  }

  return {
    get, onDay, blocks, close: () => db.close(),

    create: (choice: Choice, who: Contact, at: Now = now()): Result => atomically(() => {
      db.prepare('DELETE FROM bookings WHERE date < ?').run(addDays(at.date, -practice.booking.keepDaysAfterVisit));
      const { n } = db.prepare("SELECT count(*) n FROM bookings WHERE phone = ? AND status = 'booked' AND date >= ?").get(who.phone, at.date) as { n: number };
      if (n >= practice.booking.maxUpcomingPerPhone) return { ok: false, reason: 'limit' };
      const provider = pickProvider(choice, at);
      if (!provider) return { ok: false, reason: 'taken' };
      const token = randomBytes(18).toString('base64url');
      const ref = Array.from({ length: 6 }, () => '23456789ABCDEFGHJKMNPQRSTVWXYZ'[randomInt(30)]).join('');
      db.prepare('INSERT INTO bookings (token, ref, service, provider, date, start, minutes, name, phone, email, patient, created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(token, ref, choice.service, provider, choice.date, choice.time, serviceBySlug(choice.service)!.visit.minutes, who.name, who.phone, who.email, who.patient, new Date().toISOString());
      return { ok: true, booking: get(token)! };
    }),

    move: (token: string, choice: Omit<Choice, 'service'>, at: Now = now()): Result => atomically(() => {
      const b = get(token);
      if (!b || !changeable(b, at)) return { ok: false, reason: 'missing' };
      const provider = pickProvider({ ...choice, service: b.service }, at, token);
      if (!provider) return { ok: false, reason: 'taken' };
      db.prepare('UPDATE bookings SET provider = ?, date = ?, start = ? WHERE token = ?').run(provider, choice.date, choice.time, token);
      return { ok: true, booking: get(token)! };
    }),

    cancel: (token: string, at: Now = now()) => atomically(() => {
      const b = get(token);
      if (!b || !changeable(b, at)) return false;
      db.prepare("UPDATE bookings SET status = 'cancelled' WHERE token = ?").run(token);
      return true;
    }),
  };
}

/** A booking can be moved or cancelled until it starts. */
export const changeable = (b: Booking, at: Now = now()) => b.status === 'booked' && (b.date > at.date || (b.date === at.date && b.start > at.minutes));

let shared: ReturnType<typeof openStore> | undefined;
export const store = () => (shared ??= openStore(process.env.BOOKINGS_DB ?? './data/bookings.db'));
