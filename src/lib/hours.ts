import { practice, DAYS } from './practice.ts';
import { fmtTime, toMinutes } from './schedule.ts';

/** Hours in calendar order from Monday, with equal neighbours merged: "Monday to Friday". */
export function hoursRows() {
  const rows: { from: number; to: number; text: string }[] = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const h = (practice.hours as Record<string, string[]>)[d], text = h ? `${fmtTime(toMinutes(h[0]))} to ${fmtTime(toMinutes(h[1]))}` : 'Closed', last = rows.at(-1);
    if (last && last.text === text) last.to = d; else rows.push({ from: d, to: d, text });
  }
  return rows.map((r) => ({ days: r.from === r.to ? DAYS[r.from] : `${DAYS[r.from]} to ${DAYS[r.to]}`, text: r.text }));
}
export const schemaHours = Object.entries(practice.hours).map(([d, [opens, closes]]) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAYS[+d], opens, closes }));
