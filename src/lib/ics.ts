import { practice, serviceBySlug, personById } from './practice.ts';
import { toInstant } from './schedule.ts';
import type { Booking } from './store.ts';

const esc = (s: string) => s.replace(/([\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
// Lines over 75 bytes must be folded (RFC 5545). Counting bytes keeps multi-byte characters whole.
function fold(line: string) {
  let out = '', size = 0;
  for (const c of line) { const n = Buffer.byteLength(c); if (size + n > 74) { out += '\r\n '; size = 1; } out += c; size += n; }
  return out;
}
export function toICS(b: Booking, manageUrl: string) {
  const start = toInstant(b.date, b.start), stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d+/g, ''), a = practice.address;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dental-booking-site//EN', 'BEGIN:VEVENT', `UID:${b.ref}@${new URL(practice.siteUrl).hostname}`,
    `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + b.minutes * 6e4))}`,
    `SUMMARY:${esc(`Dentist: ${practice.name}`)}`, `LOCATION:${esc(`${a.street}, ${a.city}, ${a.region} ${a.postal}`)}`,
    `DESCRIPTION:${esc(`${serviceBySlug(b.service)!.visit.name} with ${personById(b.provider)!.name}.\nChange or cancel: ${manageUrl}\nCall: ${practice.phone.display}`)}`,
    `URL:${manageUrl}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Dentist tomorrow', 'TRIGGER:-P1D', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
