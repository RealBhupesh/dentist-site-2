// Pure scheduling rules. Dates are 'YYYY-MM-DD' and times are minutes after midnight, both in the practice's own timezone.
import { practice, team, personById, type Service } from './practice.ts';

export type Now = { date: string; minutes: number };
export type Block = { provider: string; start: number; minutes: number };
export type Opening = { time: number; providers: string[] };

const { stepMinutes: STEP, leadMinutes, horizonDays } = practice.booking;
export const toMinutes = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const addDays = (date: string, n: number) => new Date(Date.parse(date + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const weekday = (date: string) => new Date(date + 'T00:00Z').getUTCDay();
export const isDate = (s?: string | null): s is string => !!s && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00Z')) && addDays(s, 0) === s;
export const isTime = (s?: string | null): s is string => !!s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export function fmtTime(min: number) {
  const h = Math.floor(min / 60), m = min % 60;
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`;
}
export function fmtDay(date: string, style: 'long' | 'short' = 'long') {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: style, month: style, day: 'numeric' }).format(new Date(date + 'T00:00Z'));
}

function wallClock(at: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: practice.timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute };
}
export const now = (at = new Date()): Now => wallClock(at);

/** The real instant of a practice-local date and time, including daylight saving. */
export function toInstant(date: string, minutes: number) {
  const wanted = Date.parse(date + 'T00:00Z') + minutes * 6e4;
  let guess = wanted;
  for (let i = 0; i < 2; i++) { const w = wallClock(new Date(guess)); guess += wanted - (Date.parse(w.date + 'T00:00Z') + w.minutes * 6e4); }
  return new Date(guess);
}

export function hoursOn(date: string): [number, number] | null {
  if (practice.closures.includes(date)) return null;
  const h = (practice.hours as Record<string, string[]>)[weekday(date)];
  return h ? [toMinutes(h[0]), toMinutes(h[1])] : null;
}

/** Made-up appointments so the demo calendar looks like a working practice. Never used when "demo" is false. */
export function demoBlocks(date: string): Block[] {
  if (!practice.demo) return [];
  const hours = hoursOn(date); if (!hours) return [];
  return team.filter((p) => p.days.includes(weekday(date))).flatMap((p) => {
    let seed = 2166136261; for (const c of date + p.id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
    const out: Block[] = [];
    for (let t = hours[0] + Math.floor(rnd() * 3) * STEP; t < hours[1];) {
      const minutes = (1 + Math.floor(rnd() * 2)) * STEP;
      const lunch = toMinutes(p.lunch), clear = t + minutes <= lunch || t >= lunch + 30;
      if (clear && t + minutes <= hours[1]) out.push({ provider: p.id, start: t, minutes });
      t += minutes + (2 + Math.floor(rnd() * 5)) * STEP;
    }
    return out;
  });
}

/** Every start time that still has someone free for the whole visit. The least busy person comes first, and is who gets the booking. */
export function openings(date: string, service: Service, booked: Block[], at: Now, provider?: string): Opening[] {
  const hours = hoursOn(date);
  if (!hours || date < at.date || date > addDays(at.date, horizonDays)) return [];
  const earliest = toInstant(at.date, at.minutes).getTime() + leadMinutes * 6e4, length = service.visit.minutes;
  const blocks = [...booked, ...demoBlocks(date)];
  const who = service.visit.who.filter((id) => (!provider || id === provider) && personById(id)?.days.includes(weekday(date)));
  const load = (id: string) => blocks.filter((b) => b.provider === id).reduce((n, b) => n + b.minutes, 0);
  who.sort((a, b) => load(a) - load(b));
  const out: Opening[] = [];
  for (let t = hours[0]; t + length <= hours[1]; t += STEP) {
    if (toInstant(date, t).getTime() < earliest) continue;
    const free = who.filter((id) => {
      const lunch = toMinutes(personById(id)!.lunch);
      return [...blocks.filter((b) => b.provider === id), { start: lunch, minutes: 30 }].every((b) => t + length <= b.start || t >= b.start + b.minutes);
    });
    if (free.length) out.push({ time: t, providers: free });
  }
  return out;
}
