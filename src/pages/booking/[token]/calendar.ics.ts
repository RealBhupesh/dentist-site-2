import type { APIRoute } from 'astro';
import { store } from '../../../lib/store.ts'; import { toICS } from '../../../lib/ics.ts';

export const prerender = false;
export const GET: APIRoute = ({ params, url }) => {
  const b = store().get(params.token!);
  if (!b || b.status !== 'booked') return new Response('Booking not found', { status: 404 });
  return new Response(toICS(b, `${url.origin}/booking/${b.token}`), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="dentist-visit.ics"' } });
};
