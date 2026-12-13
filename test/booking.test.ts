import test from 'node:test'; import assert from 'node:assert/strict';
import { practice, serviceBySlug, team } from '../src/lib/practice.ts';
import { openings, demoBlocks, addDays, weekday, toInstant, now, fmtTime, isDate, isTime, hoursOn } from '../src/lib/schedule.ts';
import { openStore, type Contact } from '../src/lib/store.ts';
import { readContact } from '../src/lib/contact.ts';
import { toICS } from '../src/lib/ics.ts';

const at = { date: '2026-12-14', minutes: 7 * 60 }; // a Monday, before opening
const cleaning = serviceBySlug('cleanings')!, crown = serviceBySlug('crowns')!;
const who = (phone = '9735550100'): Contact => ({ name: 'Test Person', phone, email: '', patient: 'new' });
const quiet = <T>(fn: () => T): T => { practice.demo = false; try { return fn(); } finally { practice.demo = true; } };

test('a quiet day offers every start that fits before closing', () => quiet(() => {
  const t = openings('2026-12-15', cleaning, [], at).map((o) => o.time);
  assert.equal(t[0], 480); assert.equal(t.at(-1), 930); assert.equal(t.length, 16); // sixteen teeth
  assert.equal(openings('2026-12-15', crown, [], at).at(-1)!.time, 900);
}));
test('closed days, past days and days beyond the horizon are empty', () => {
  for (const d of ['2026-12-20', '2026-12-25', '2026-12-13', addDays(at.date, 61)]) assert.deepEqual(openings(d, cleaning, [], at), [], d);
});
test('lead time hides starts that are too soon', () => quiet(() => {
  assert.equal(openings(at.date, cleaning, [], { ...at, minutes: 9 * 60 + 10 })[0].time, 10 * 60 + 30);
}));
test('lead time reaches past midnight', () => quiet(() => {
  assert.equal(openings('2026-12-15', cleaning, [], { date: at.date, minutes: 23 * 60 + 59 })[0].time, 480);
}));
test('visits never overlap bookings, lunch, or days off', () => {
  for (let i = 0; i < 30; i++) { const d = addDays(at.date, i);
    for (const s of practice.services) for (const o of openings(d, s as any, [], at)) for (const id of o.providers) {
      const p = team.find((x) => x.id === id)!; assert.ok(p.days.includes(weekday(d)));
      for (const b of demoBlocks(d).filter((b) => b.provider === id)) assert.ok(o.time + s.visit.minutes <= b.start || o.time >= b.start + b.minutes);
      assert.ok(o.time + s.visit.minutes <= hoursOn(d)![1]);
    } }
});
test('one time can be booked once per person, then it is gone', () => quiet(() => {
  const s = openStore(':memory:'); const c = { service: 'implants', date: '2026-12-16', time: 600 };
  assert.equal(s.create(c, who(), at).ok, true);
  assert.deepEqual(s.create(c, who('9735550101'), at), { ok: false, reason: 'taken' });
  assert.equal(s.create({ ...c, time: 630 }, who('9735550101'), at).ok, true); // back to back is fine
}));
test('two hygienists means two bookings at the same time', () => quiet(() => {
  const s = openStore(':memory:'); const c = { service: 'cleanings', date: '2026-12-15', time: 540 };
  const r = [1, 2, 3].map((i) => s.create(c, who('973555010' + i), at)); assert.deepEqual(r.map((x) => x.ok), [true, true, false]);
  assert.notEqual((r[0] as any).booking.provider, (r[1] as any).booking.provider);
}));
test('a chosen provider is respected', () => quiet(() => {
  const s = openStore(':memory:'); const r = s.create({ service: 'cleanings', date: '2026-12-15', time: 540, provider: 'lena-novak' }, who(), at);
  assert.equal(r.ok && r.booking.provider, 'lena-novak');
  assert.equal(s.create({ service: 'cleanings', date: '2026-12-14', time: 540, provider: 'lena-novak' }, who(), at).ok, false); // not in on Mondays
}));
test('the person shown on the page is the person who gets the booking', () => {
  for (let i = 1; i < 20; i++) { const s = openStore(':memory:'), date = addDays(at.date, i);
    for (const o of openings(date, cleaning, [], at).slice(0, 3)) { const shown = openings(date, cleaning, s.blocks(date), at).find((x) => x.time === o.time); if (!shown) continue;
      const r = s.create({ service: 'cleanings', date, time: o.time }, who('97355501' + String(o.time).slice(0, 2)), at); assert.ok(r.ok); assert.equal(r.booking.provider, shown.providers[0]); } }
});
test('off-grid or made-up choices are refused', () => quiet(() => {
  const s = openStore(':memory:');
  assert.equal(s.create({ service: 'cleanings', date: '2026-12-15', time: 545 }, who(), at).ok, false);
  assert.equal(s.create({ service: 'nope', date: '2026-12-15', time: 540 }, who(), at).ok, false);
}));
test('moving frees the old time, and can overlap itself', () => quiet(() => {
  const s = openStore(':memory:'); const c = { service: 'implants', date: '2026-12-16', time: 600 };
  const a = s.create(c, who(), at); assert.ok(a.ok);
  assert.equal(s.move(a.booking.token, { date: c.date, time: 600 }, at).ok, true);
  const m = s.move(a.booking.token, { date: '2026-12-17', time: 660 }, at); assert.ok(m.ok && m.booking.ref === a.booking.ref);
  assert.equal(s.create(c, who('9735550102'), at).ok, true);
  assert.deepEqual(s.move('wrong', { date: c.date, time: 660 }, at), { ok: false, reason: 'missing' });
}));
test('cancelling frees the time and cannot be repeated or moved', () => quiet(() => {
  const s = openStore(':memory:'); const c = { service: 'implants', date: '2026-12-16', time: 600 };
  const a = s.create(c, who(), at); assert.ok(a.ok);
  assert.equal(s.cancel(a.booking.token, at), true); assert.equal(s.cancel(a.booking.token, at), false);
  assert.equal(s.move(a.booking.token, { date: c.date, time: 660 }, at).ok, false); assert.equal(s.create(c, who(), at).ok, true);
}));
test('a visit that has started cannot be cancelled', () => quiet(() => {
  const s = openStore(':memory:'); const a = s.create({ service: 'implants', date: '2026-12-16', time: 600 }, who(), at); assert.ok(a.ok);
  assert.equal(s.cancel(a.booking.token, { date: '2026-12-16', minutes: 600 }), false);
}));
test('one phone number is limited to three upcoming visits', () => quiet(() => {
  const s = openStore(':memory:'); const r = [540, 600, 660, 840].map((time) => s.create({ service: 'implants', date: '2026-12-16', time }, who(), at));
  assert.deepEqual(r.map((x) => (x.ok ? 'ok' : x.reason)), ['ok', 'ok', 'ok', 'limit']);
}));
test('old bookings are deleted', () => quiet(() => {
  const s = openStore(':memory:'); const a = s.create({ service: 'implants', date: '2026-12-16', time: 600 }, who(), at); assert.ok(a.ok);
  s.create({ service: 'implants', date: '2027-01-20', time: 600 }, who(), { date: '2027-01-18', minutes: 480 }); assert.equal(s.get(a.booking.token), undefined);
}));
test('times are correct on both sides of daylight saving', () => {
  assert.equal(toInstant('2026-12-15', 540).toISOString(), '2026-12-15T14:00:00.000Z');
  assert.equal(toInstant('2027-03-13', 540).toISOString(), '2027-03-13T14:00:00.000Z');
  assert.equal(toInstant('2027-03-15', 540).toISOString(), '2027-03-15T13:00:00.000Z');
  assert.deepEqual(now(new Date('2026-12-15T04:30:00Z')), { date: '2026-12-14', minutes: 23 * 60 + 30 });
});
test('contact details', () => {
  const read = (o: Record<string, string>) => { const f = new FormData(); for (const k in o) f.set(k, o[k]); return readContact(f); };
  assert.deepEqual(Object.keys(read({}).errors), ['name', 'phone', 'patient']);
  assert.equal(read({ name: ' Ada  L ', phone: '+1 (973) 555-0142', patient: 'new' }).contact!.phone, '9735550142');
  assert.equal(read({ name: 'Ada L', phone: '973 555', patient: 'new' }).errors.phone?.includes('10-digit'), true);
  assert.ok(read({ name: 'A', phone: '9735550142', patient: 'new', email: 'nope' }).errors.email);
});
test('calendar file', () => quiet(() => {
  const s = openStore(':memory:'); const a = s.create({ service: 'cleanings', date: '2026-12-15', time: 540 }, who(), at); assert.ok(a.ok);
  const f = toICS(a.booking, 'https://x.test/booking/' + a.booking.token);
  assert.match(f, /DTSTART:20261215T140000Z\r\nDTEND:20261215T150000Z/); assert.ok(f.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(!f.includes('Test Person'));
}));
test('formatting and guards', () => {
  assert.equal(fmtTime(480), '8 am'); assert.equal(fmtTime(750), '12:30 pm');
  assert.equal(isDate('2026-02-30'), false); assert.equal(isDate('2026-12-15'), true); assert.equal(isTime('25:00'), false);
});
